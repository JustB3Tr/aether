#!/usr/bin/env bash
# Shared helpers for the Aether Oracle Cloud deployment.
# Every script runs as root on the server; the public web container gets no
# Docker socket and no host privileges.

set -Eeuo pipefail

AETHER_BASE="${AETHER_BASE:-/opt/aether}"
AETHER_DATA_DIR="${AETHER_DATA_DIR:-$AETHER_BASE/userdata}"
AETHER_BACKUP_DIR="${AETHER_BACKUP_DIR:-/var/backups/aether}"
AETHER_CONTAINER="${AETHER_CONTAINER:-aether}"
AETHER_COMPOSE_FILE="${AETHER_COMPOSE_FILE:-$AETHER_BASE/docker-compose.yml}"
AETHER_KEEP_BACKUPS="${AETHER_KEEP_BACKUPS:-5}"

log() { printf '%s %s\n' "$(date -u '+%Y-%m-%dT%H:%M:%SZ')" "$*"; }
warn() { log "WARN: $*" >&2; }
die() { log "ERROR: $*" >&2; exit 1; }

require_root() {
  [[ ${EUID} -eq 0 ]] || die "Run this with sudo."
}

compose() {
  docker compose --project-directory "$AETHER_BASE" -f "$AETHER_COMPOSE_FILE" "$@"
}

compose_with_image() {
  local image="$1"
  shift
  AETHER_IMAGE="$image" docker compose --project-directory "$AETHER_BASE" -f "$AETHER_COMPOSE_FILE" "$@"
}

load_deploy_env() {
  [[ -r "$AETHER_BASE/.env" ]] || die "Missing $AETHER_BASE/.env"
  set -a
  # shellcheck disable=SC1091
  . "$AETHER_BASE/.env"
  set +a
  : "${AETHER_IMAGE:?AETHER_IMAGE is not set in $AETHER_BASE/.env}"
}

check_required_env() {
  bash "$AETHER_BASE/check-env.sh"
}

ghcr_login() {
  [[ -s "$AETHER_BASE/ghcr.env" ]] || return 0
  set -a
  # shellcheck disable=SC1091
  . "$AETHER_BASE/ghcr.env"
  set +a
  [[ -n "${GHCR_USERNAME:-}" && -n "${GHCR_TOKEN:-}" ]] || return 0
  [[ "$GHCR_TOKEN" != *replace_me* ]] || return 0
  printf '%s' "$GHCR_TOKEN" | docker login ghcr.io --username "$GHCR_USERNAME" --password-stdin >/dev/null
  log "Authenticated to ghcr.io as $GHCR_USERNAME."
}

container_health() {
  docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' \
    "$AETHER_CONTAINER" 2>/dev/null || true
}

wait_for_health() {
  local attempts="${1:-60}" i status
  for ((i = 1; i <= attempts; i++)); do
    status="$(container_health)"
    # The compose healthcheck already probes /health from inside the container.
    # A host-side request to 127.0.0.1:3000 is rejected by the origin gate and
    # would report a healthy app as broken.
    if [[ "$status" == "healthy" ]]; then
      log "Aether is healthy."
      return 0
    fi
    sleep 2
  done
  warn "Aether did not become healthy (last status: ${status:-missing})."
  return 1
}

prune_backups() {
  local -a files
  local file
  # Names are fixed-width UTC timestamps, so reverse lexical order is newest first.
  mapfile -t files < <(
    find "$AETHER_BACKUP_DIR" -maxdepth 1 -type f -name 'userdata-*.tar.gz' -print | sort -r
  )
  ((${#files[@]} > AETHER_KEEP_BACKUPS)) || return 0
  for file in "${files[@]:AETHER_KEEP_BACKUPS}"; do
    rm -f -- "$file" "$file.sha256" "${file%.tar.gz}.meta"
  done
}

create_backup() {
  local stamp out meta
  stamp="$(date -u '+%Y%m%dT%H%M%SZ')"
  out="$AETHER_BACKUP_DIR/userdata-$stamp.tar.gz"
  meta="$AETHER_BACKUP_DIR/userdata-$stamp.meta"

  install -d -m 700 "$AETHER_BACKUP_DIR"
  [[ -d "$AETHER_DATA_DIR" ]] || die "User data directory $AETHER_DATA_DIR does not exist."

  tar --numeric-owner -C "$AETHER_DATA_DIR" -czf "$out" .
  (
    cd "$AETHER_BACKUP_DIR"
    sha256sum "$(basename "$out")" >"$(basename "$out").sha256"
  )
  chmod 600 "$out" "$out.sha256"

  {
    printf 'created=%s\n' "$stamp"
    printf 'source=%s\n' "$AETHER_DATA_DIR"
    printf 'image=%s\n' "$(docker inspect --format '{{.Image}}' "$AETHER_CONTAINER" 2>/dev/null || true)"
    printf 'version=%s\n' "$(docker inspect --format '{{index .Config.Labels "org.opencontainers.image.version"}}' "$AETHER_CONTAINER" 2>/dev/null || true)"
  } >"$meta"
  chmod 600 "$meta"
  ln -sfn "$(basename "$out")" "$AETHER_BACKUP_DIR/latest.tar.gz"
  prune_backups
  log "Backup written: $out" >&2
  printf '%s\n' "$out"
}

latest_backup() {
  [[ -e "$AETHER_BACKUP_DIR/latest.tar.gz" ]] || die "No latest backup in $AETHER_BACKUP_DIR"
  readlink -f "$AETHER_BACKUP_DIR/latest.tar.gz"
}

extract_backup() {
  local archive="$1" target="$2"
  [[ -f "$archive" ]] || die "Backup not found: $archive"

  if [[ -f "$archive.sha256" ]]; then
    (
      cd "$(dirname "$archive")"
      sha256sum -c "$(basename "$archive").sha256" >/dev/null
    ) || die "Backup checksum failed: $archive"
  else
    warn "No .sha256 beside $archive; restoring without a checksum."
  fi

  # No -q: grep must consume the whole stream so tar cannot die of SIGPIPE
  # under pipefail and look like a corrupt archive.
  if tar -tzf "$archive" | grep -E '(^/|(^|/)\.\.(/|$))' >/dev/null; then
    die "Backup contains absolute or parent-relative paths: $archive"
  fi

  install -d -m 700 "$target"
  tar --numeric-owner -xzf "$archive" -C "$target"
  chown -R 1000:1000 "$target"
}

# Replaces the live userdata directory with a verified backup.
# The app is stopped first. Prints the path of the displaced directory.
restore_userdata() {
  local archive="$1" stage old stamp
  stamp="$(date -u '+%Y%m%dT%H%M%SZ')"
  stage="$(mktemp -d "$AETHER_BASE/.restore.XXXXXX")"

  if ! extract_backup "$archive" "$stage"; then
    rm -rf -- "$stage"
    die "Could not extract $archive"
  fi

  compose stop aether >/dev/null 2>&1 || true
  old="$AETHER_DATA_DIR.pre-restore-$stamp"
  mv "$AETHER_DATA_DIR" "$old"
  install -d -o 1000 -g 1000 -m 700 "$AETHER_DATA_DIR"

  if ! cp -a "$stage/." "$AETHER_DATA_DIR/" || ! chown -R 1000:1000 "$AETHER_DATA_DIR"; then
    rm -rf -- "$AETHER_DATA_DIR"
    mv "$old" "$AETHER_DATA_DIR"
    rm -rf -- "$stage"
    die "Restore failed; the previous user data was put back."
  fi

  rm -rf -- "$stage"
  printf '%s\n' "$old"
  log "User data restored from $archive" >&2
}

#!/usr/bin/env bash
# Pulls the newest Aether image, backs up user data, restarts, health-checks,
# and rolls back both the image and the data if the new version fails.
#
# Usage: sudo /opt/aether/update.sh [--force]
# Normally run by aether-update.timer.

set -Eeuo pipefail
SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source-path=SCRIPTDIR
# shellcheck source=lib.sh
. "$SCRIPT_DIR/lib.sh"

require_root
FORCE=0
[[ ${1:-} == "--force" ]] && FORCE=1

exec 9>/run/lock/aether-update.lock
flock -n 9 || { log "Another update is already running; skipping."; exit 0; }

load_deploy_env
check_required_env
ghcr_login
cd "$AETHER_BASE"

free_mb="$(df -Pk "$AETHER_BASE" | awk 'NR==2 {print int($4/1024)}')"
((free_mb >= 4096)) || die "Only ${free_mb} MB free on $AETHER_BASE; need at least 4096 MB."

# Never update on top of an unhealthy stack.
if ! docker inspect "$AETHER_CONTAINER" >/dev/null 2>&1; then
  log "Aether container is missing; starting the stack."
  compose up -d
fi
if ! wait_for_health 30; then
  warn "Current stack is unhealthy; trying one restart before updating."
  compose restart aether >/dev/null 2>&1 || true
  wait_for_health 30 || die "Current stack is still unhealthy; refusing to update."
fi

current_id="$(docker inspect --format '{{.Image}}' "$AETHER_CONTAINER")"
log "Pulling $AETHER_IMAGE"
compose pull aether
new_id="$(docker image inspect --format '{{.Id}}' "$AETHER_IMAGE")"

if [[ "$new_id" == "$current_id" ]]; then
  log "Already running the newest image."
  exit 0
fi

if [[ -f "$AETHER_BASE/.failed-image" && "$(cat "$AETHER_BASE/.failed-image")" == "$new_id" && $FORCE -eq 0 ]]; then
  warn "Image $new_id failed before; skipping. Run update.sh --force to retry."
  exit 0
fi

log "New image available: $new_id"
docker tag "$current_id" aether:rollback

log "Stopping Aether for a consistent backup."
compose stop aether
if ! backup_file="$(create_backup)"; then
  warn "Backup failed; restarting the current version."
  compose start aether
  exit 1
fi

log "Starting the new image."
if compose up -d --no-deps --force-recreate aether && wait_for_health 60; then
  rm -f "$AETHER_BASE/.failed-image"
  log "Update succeeded: $new_id"
  docker image prune -f >/dev/null 2>&1 || true
  exit 0
fi

warn "The new image did not become healthy; rolling back."
printf '%s\n' "$new_id" >"$AETHER_BASE/.failed-image"
compose stop aether >/dev/null 2>&1 || true

if ! old_data="$(restore_userdata "$backup_file")"; then
  warn "CRITICAL: user data restore failed. Attempting to start the previous image anyway."
  compose_with_image aether:rollback up -d --no-deps --force-recreate aether || true
  wait_for_health 30 || warn "CRITICAL: rollback image is also unhealthy."
  exit 2
fi

compose_with_image aether:rollback up -d --no-deps --force-recreate aether || true
if wait_for_health 60; then
  log "Rolled back to the previous image and restored user data."
  rm -rf -- "$old_data"
  exit 1
fi

warn "CRITICAL: rollback did not become healthy. Previous data remains at $old_data"
exit 2

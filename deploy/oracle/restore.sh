#!/usr/bin/env bash
# Restores a verified userdata backup and restarts Aether.
#
# Usage:
#   sudo /opt/aether/restore.sh --latest
#   sudo /opt/aether/restore.sh /var/backups/aether/userdata-20261209T180000Z.tar.gz

set -Eeuo pipefail
SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source-path=SCRIPTDIR
# shellcheck source=lib.sh
. "$SCRIPT_DIR/lib.sh"

require_root
load_deploy_env
cd "$AETHER_BASE"

case "${1:-}" in
  --latest | latest) archive="$(latest_backup)" ;;
  "") echo "Usage: sudo $0 <backup.tar.gz|--latest>" >&2; exit 2 ;;
  *) archive="$1" ;;
esac

log "Restoring $archive"
old_data="$(restore_userdata "$archive")"

if compose up -d --no-deps --force-recreate aether && wait_for_health 60; then
  log "Restore complete. Previous data kept at $old_data"
  exit 0
fi

warn "Restored data did not become healthy; putting the previous data back."
compose stop aether >/dev/null 2>&1 || true
rm -rf -- "$AETHER_DATA_DIR"
mv "$old_data" "$AETHER_DATA_DIR"
compose up -d --no-deps --force-recreate aether || true
wait_for_health 30 || warn "CRITICAL: the previous data did not become healthy either."
exit 1

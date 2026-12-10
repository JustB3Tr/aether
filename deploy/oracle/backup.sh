#!/usr/bin/env bash
# Creates a consistent userdata snapshot. The app is stopped for the copy and
# restarted afterward, unless --online is given (not recommended).
#
# Usage: sudo /opt/aether/backup.sh [--online]

set -Eeuo pipefail
SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck source-path=SCRIPTDIR
# shellcheck source=lib.sh
. "$SCRIPT_DIR/lib.sh"

require_root
load_deploy_env
cd "$AETHER_BASE"

if [[ ${1:-} != "--online" ]] && docker inspect "$AETHER_CONTAINER" >/dev/null 2>&1; then
  log "Stopping Aether for a consistent backup."
  compose stop aether
  trap 'log "Restarting Aether."; compose start aether >/dev/null 2>&1 || true' EXIT
fi

create_backup

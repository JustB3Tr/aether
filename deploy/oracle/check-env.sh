#!/usr/bin/env bash
# Fails closed when the production env file still contains placeholders.
# It reads the file as data and never sources it (the file holds secrets).

set -Eeuo pipefail

BASE="${AETHER_BASE:-/opt/aether}"
ENV_FILE="$BASE/aether.env"
fail=0

[[ -r "$ENV_FILE" ]] || { echo "Missing $ENV_FILE" >&2; exit 1; }

value_of() {
  sed -n "s/^$1=//p" "$ENV_FILE" | tail -n 1 | tr -d '\r' | sed -e 's/^"//' -e 's/"$//'
}

require_value() {
  local value
  value="$(value_of "$1")"
  if [[ -z "$value" ]]; then
    echo "Set $1 in $ENV_FILE" >&2
    fail=1
  fi
}

require_value AETHER_APP_ORIGIN
require_value AETHER_ALLOWED_EMAILS
require_value AETHER_ADMIN_EMAILS

origin="$(value_of AETHER_APP_ORIGIN)"
allowed="$(value_of AETHER_ALLOWED_EMAILS)"
admins="$(value_of AETHER_ADMIN_EMAILS)"

if [[ -n "$origin" && ! "$origin" =~ ^https://[A-Za-z0-9.-]+$ ]]; then
  echo "AETHER_APP_ORIGIN must be an HTTPS origin with no path or trailing slash: $origin" >&2
  fail=1
fi
if [[ "$origin" == *example.com* ]]; then
  echo "AETHER_APP_ORIGIN still uses example.com" >&2
  fail=1
fi
if [[ "$allowed" == *example.com* || "$admins" == *example.com* ]]; then
  echo "AETHER_ALLOWED_EMAILS/AETHER_ADMIN_EMAILS still use example.com" >&2
  fail=1
fi

# ADMIN_EMAILS must be a subset of ALLOWED_EMAILS (case-insensitive, like the app).
if [[ -n "$allowed" && -n "$admins" ]]; then
  IFS=',' read -r -a allowed_list <<<"$allowed"
  IFS=',' read -r -a admin_list <<<"$admins"
  for admin in "${admin_list[@]}"; do
    admin="$(printf '%s' "$admin" | tr '[:upper:]' '[:lower:]' | xargs)"
    [[ -z "$admin" ]] && continue
    found=0
    for entry in "${allowed_list[@]}"; do
      entry="$(printf '%s' "$entry" | tr '[:upper:]' '[:lower:]' | xargs)"
      [[ "$entry" == "$admin" ]] && { found=1; break; }
    done
    if ((found == 0)); then
      echo "Admin address $admin is not in AETHER_ALLOWED_EMAILS" >&2
      fail=1
    fi
  done
fi

google_id="$(value_of AETHER_GOOGLE_CLIENT_ID)"
google_secret="$(value_of AETHER_GOOGLE_CLIENT_SECRET)"
if [[ -n "$google_id" && -z "$google_secret" ]] || [[ -z "$google_id" && -n "$google_secret" ]]; then
  echo "Set both AETHER_GOOGLE_CLIENT_ID and AETHER_GOOGLE_CLIENT_SECRET, or neither." >&2
  fail=1
fi

exit "$fail"

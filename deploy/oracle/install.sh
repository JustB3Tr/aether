#!/usr/bin/env bash
# Installs the Aether 6.0 hosted stack on an Oracle Cloud Always Free ARM
# instance (Ubuntu 24.04 recommended). Run as root from the unzipped
# deploy/oracle directory:
#
#   sudo bash install.sh --domain aether.thetrademaster.trade
#
# This script installs Docker, lays out /opt/aether, configures the host
# firewall, and installs (but does not start) the systemd units. It never
# writes secrets and never starts Aether before the env file is complete.

set -Eeuo pipefail
SCRIPT_DIR="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)"
BASE="/opt/aether"
DOMAIN=""

usage() {
  cat <<EOF
Usage: sudo bash install.sh --domain <name> [--dir /opt/aether]

  --domain  Public HTTPS hostname, for example aether.thetrademaster.trade
  --dir     Install directory (default: /opt/aether)
EOF
}

while (($#)); do
  case "$1" in
    --domain) DOMAIN="${2:-}"; shift 2 ;;
    --dir) BASE="${2:-}"; shift 2 ;;
    -h | --help) usage; exit 0 ;;
    *) echo "Unknown argument: $1" >&2; usage >&2; exit 2 ;;
  esac
done

[[ ${EUID} -eq 0 ]] || { echo "Run this with sudo." >&2; exit 1; }
[[ -n "$DOMAIN" ]] || { echo "--domain is required." >&2; usage >&2; exit 2; }
[[ "$DOMAIN" =~ ^([A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z]{2,}$ ]] ||
  { echo "Not a valid hostname: $DOMAIN" >&2; exit 2; }
[[ "$BASE" = /* ]] || { echo "--dir must be an absolute path." >&2; exit 2; }

arch="$(uname -m)"
case "$arch" in
  aarch64 | x86_64) ;;
  *) echo "Unsupported architecture: $arch (need aarch64 or x86_64)." >&2; exit 1 ;;
esac

# shellcheck disable=SC1091
. /etc/os-release
case "${ID:-}" in
  ubuntu | debian) ;;
  *)
    echo "This installer targets Ubuntu/Debian; detected ${ID:-unknown}." >&2
    echo "Use Oracle's Canonical Ubuntu 24.04 image for the A1 instance." >&2
    exit 1
    ;;
esac

export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq ca-certificates curl gnupg tar gzip coreutils util-linux ufw openssh-client

install_docker() {
  if command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then
    systemctl enable --now docker
    return
  fi

  install -m 0755 -d /etc/apt/keyrings
  curl -fsSL "https://download.docker.com/linux/${ID}/gpg" -o /etc/apt/keyrings/docker.asc
  chmod a+r /etc/apt/keyrings/docker.asc
  printf 'deb [arch=%s signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/%s %s stable\n' \
    "$(dpkg --print-architecture)" "$ID" "${VERSION_CODENAME}" >/etc/apt/sources.list.d/docker.list
  apt-get update -qq
  apt-get install -y -qq docker-ce docker-ce-cli containerd.io docker-buildx-plugin docker-compose-plugin
  systemctl enable --now docker
}

install_docker
docker compose version >/dev/null

install -d -m 755 "$BASE"
install -d -o 1000 -g 1000 -m 750 "$BASE/userdata" "$BASE/media" "$BASE/media/meme"
install -d -m 700 /var/backups/aether

for file in lib.sh check-env.sh update.sh backup.sh restore.sh; do
  install -m 755 "$SCRIPT_DIR/$file" "$BASE/$file"
done
install -m 644 "$SCRIPT_DIR/docker-compose.yml" "$BASE/docker-compose.yml"
install -m 644 "$SCRIPT_DIR/ghcr.env.example" "$BASE/ghcr.env.example"
sed "s/__DOMAIN__/$DOMAIN/g" "$SCRIPT_DIR/Caddyfile.template" >"$BASE/Caddyfile"
chmod 644 "$BASE/Caddyfile"

if [[ ! -f "$BASE/aether.env" ]]; then
  sed "s/__DOMAIN__/$DOMAIN/g" "$SCRIPT_DIR/aether.env.example" >"$BASE/aether.env"
  chmod 600 "$BASE/aether.env"
fi
if [[ ! -f "$BASE/.env" ]]; then
  printf 'AETHER_IMAGE=ghcr.io/justb3tr/aether:latest\n' >"$BASE/.env"
  chmod 600 "$BASE/.env"
fi

install -m 644 "$SCRIPT_DIR/aether.service" /etc/systemd/system/aether.service
install -m 644 "$SCRIPT_DIR/aether-update.service" /etc/systemd/system/aether-update.service
install -m 644 "$SCRIPT_DIR/aether-update.timer" /etc/systemd/system/aether-update.timer
systemctl daemon-reload

configure_firewall() {
  if command -v ufw >/dev/null 2>&1; then
    ufw default deny incoming >/dev/null
    ufw default allow outgoing >/dev/null
    ufw allow 22/tcp comment 'SSH' >/dev/null
    ufw allow 80/tcp comment 'Aether HTTP and ACME' >/dev/null
    ufw allow 443/tcp comment 'Aether HTTPS' >/dev/null
    ufw --force enable >/dev/null
  fi

  # Oracle's Ubuntu images ship a catch-all INPUT REJECT that can silently
  # block 80/443 even after the VCN security list is open. UFW's allow rules
  # are in place now, so remove that final reject and persist the result.
  if command -v iptables >/dev/null 2>&1; then
    while iptables -C INPUT -j REJECT --reject-with icmp-host-prohibited 2>/dev/null; do
      iptables -D INPUT -j REJECT --reject-with icmp-host-prohibited
    done
  fi
  if [[ -f /etc/iptables/rules.v4 ]]; then
    cp -a /etc/iptables/rules.v4 "/etc/iptables/rules.v4.aether.$(date +%s).bak"
    sed -i '/^-A INPUT -j REJECT/d' /etc/iptables/rules.v4
  fi
  if command -v netfilter-persistent >/dev/null 2>&1; then
    netfilter-persistent save >/dev/null 2>&1 || true
  elif [[ -f /etc/iptables/rules.v4 ]]; then
    iptables-save >/etc/iptables/rules.v4
  fi
}
configure_firewall

if [[ -n "${SUDO_USER:-}" && "${SUDO_USER}" != "root" ]]; then
  usermod -aG docker "$SUDO_USER" || true
fi

cat <<EOF

Aether deployment files installed in $BASE.

Next steps:
  1. Copy the licensed media from your PC (after this script):
       deploy/oracle/push-media.ps1 -Server <public-ip>
  2. Edit the production env file:
       sudo nano $BASE/aether.env
     Fill the four invited addresses, the two admin addresses, and the
     Google OAuth client id/secret. Placeholders are rejected at startup.
  3. If the GHCR package is private:
       sudo install -m 600 /dev/null $BASE/ghcr.env
       sudo nano $BASE/ghcr.env
  4. Make sure DNS for $DOMAIN points at this instance and Oracle's VCN
     security list allows TCP 80 and 443.
  5. Start the stack and the auto-updater:
       sudo systemctl enable --now aether.service
       sudo systemctl enable --now aether-update.timer
  6. Check it:
       sudo systemctl status aether --no-pager
       curl -fsS https://$DOMAIN/health

The web container has no Docker socket and no host privileges.
EOF

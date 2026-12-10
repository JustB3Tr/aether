# Aether on Oracle Cloud Always Free

This folder is the self-contained server bundle for one ARM instance. The full procedure is
[`docs/aether-6.0/ORACLE-SETUP.md`](../../docs/aether-6.0/ORACLE-SETUP.md).

## Quick start (on the server)

```bash
sudo bash install.sh --domain aether.thetrademaster.trade
sudo nano /opt/aether/aether.env        # invited emails, admin emails, Google keys
sudo systemctl enable --now aether.service
sudo systemctl enable --now aether-update.timer
```

Before starting, copy the licensed media from your PC (it is gitignored and never enters the
image):

```powershell
powershell -ExecutionPolicy Bypass -File push-media.ps1 -Server <PUBLIC_IP>
```

## Files

| File | Purpose |
| --- | --- |
| `install.sh` | Installs Docker, the stack, firewall rules and systemd units |
| `update.sh` | Pull, back up, restart, health-check and roll back |
| `backup.sh` / `restore.sh` | Verified userdata snapshots and restore |
| `check-env.sh` | Refuses to start with placeholder or unsafe config |
| `docker-compose.yml` | Aether + Caddy, no proxy stack |
| `Caddyfile.template` | Automatic HTTPS for the domain |
| `aether.env.example` | Production config template (no secrets) |
| `aether-update.timer` | Checks GitHub Container Registry every 15 minutes |
| `push-media.ps1` | Transfers the private licensed pack over SSH |

The web container has no Docker socket and no host privileges. Docker itself runs as root on
the host, which is why `update.sh` is a root systemd job.

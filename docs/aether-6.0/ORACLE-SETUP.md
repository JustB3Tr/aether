# Deploy Aether 6.0 on Oracle Cloud Always Free (ARM)

Status: **deployment automation is built and locally validated; nothing has been provisioned
yet.** This guide uses only Always Free resources and the public domain
`aether.thetrademaster.trade`. It does not create a paid resource and does not require upgrading
the Oracle account.

The licensed meme pack is deliberately **not** in this repository or in the Docker image. It is
private server-side media, mounted read-only into the app and served only through the
authenticated `/api/sounds` route. Keep it that way: the Sound Pack License forbids distributing
the files as a standalone sound library.

---

## 1. What you are creating

| Need | Always Free resource | This guide |
| --- | --- | --- |
| Compute | `VM.Standard.A1.Flex` (Ampere ARM), up to 2 OCPU / 12 GB continuously | One instance, 2 OCPU / 12 GB |
| Disk | 200 GB total block storage | 100 GB boot volume, no extra block volume |
| Network | VCN, internet gateway, 10 TB/month egress | One VCN, public subnet |
| Public entry | Ephemeral public IPv4 on the instance | No load balancer |
| TLS | Let's Encrypt via Caddy | Automatic renewal |
| Registry | GitHub Container Registry | Public or private package |
| Backups | Local disk snapshots | 5 rotating userdata backups |
| Email | Recovery codes by default; OCI Email Delivery optional (3,000/month) | Optional |

Total planned cost: **$0**. Always Free resources exist only in the tenancy's **home region**.

Two honest caveats:

- Oracle may reclaim an Always Free A1 instance that stays idle. Aether is a low-traffic app, so
  keep backups and expect that you may have to recreate the instance someday. Do not fake load.
- A1 capacity is often temporarily unavailable. Retrying, choosing another availability domain,
  or starting with 1 OCPU / 6 GB is normal. Do not upgrade the account just to get capacity.

---

## 2. Before you start

You need:

- The Oracle Cloud account that owns the Always Free tenancy.
- Access to the DNS records for `thetrademaster.trade`.
- This repository and its `deploy/oracle` directory.
- An SSH client. Windows 10/11 includes `ssh` and `scp`; PowerShell is used below.
- A GitHub account that can push to `JustB3Tr/aether`.

### Create an SSH key (Windows PowerShell)

```powershell
ssh-keygen -t ed25519 -a 100 -f "$env:USERPROFILE\.ssh\aether-oracle" -C "aether-oracle"
```

This creates `aether-oracle` (private) and `aether-oracle.pub` (public). Upload the **public** key
to Oracle; never copy the private key anywhere.

If Windows OpenSSH later complains that the private key is too open:

```powershell
icacls "$env:USERPROFILE\.ssh\aether-oracle" /inheritance:r /grant:r "$env:USERNAME:(R)"
```

---

## 3. Create the Oracle instance

In <https://cloud.oracle.com>, confirm the region selector shows your **home region**, then:

1. Open **Compute > Instances > Create instance**.
2. Name it `aether`.
3. Under **Image and shape**, choose **Canonical Ubuntu 24.04** (aarch64/ARM).
4. Choose **Ampere > VM.Standard.A1.Flex**.
5. Set **2 OCPUs** and **12 GB memory**. Both the shape and the size must show as Always Free
   eligible. If capacity is unavailable, try 1 OCPU / 6 GB or another availability domain.
6. Under **Boot volume**, set **100 GB**. Do not enable an extra block volume for now.
7. Under **Networking**, create a new VCN (or use an existing one), choose a **public subnet**,
   and make sure **Assign a public IPv4 address** is selected.
8. Under **Add SSH keys**, upload `aether-oracle.pub`.
9. Create the instance and wait for it to reach **Running**.
10. Copy the instance's **Public IP address** from the instance page.

The first-boot image may take a minute before SSH answers.

### Open the VCN ingress ports

The instance's host firewall is not enough: Oracle's VCN security list is the outer gate.

1. Go to **Networking > Virtual Cloud Networks**, open the VCN, then the public subnet.
2. Open its **Default Security List**.
3. Add these **Ingress Rules** (stateful, IPv4, source type CIDR):

| Purpose | Source | IP protocol | Destination port |
| --- | --- | --- | --- |
| SSH | your public IP `/32` | TCP | 22 |
| HTTP / ACME | `0.0.0.0/0` | TCP | 80 |
| HTTPS | `0.0.0.0/0` | TCP | 443 |

Do **not** open port 3000. Aether listens on loopback and Caddy is the only public entry point.

---

## 4. Point the domain at the instance

At the DNS provider for `thetrademaster.trade`, add:

| Type | Name | Value | TTL |
| --- | --- | --- | --- |
| A | `aether` | `<PUBLIC_IP>` | 300 |

If you use Cloudflare, set the record to **DNS only** (grey cloud) until Caddy has issued a
certificate. A proxied record can prevent the ACME HTTP challenge from reaching the origin.

Check from Windows:

```powershell
Resolve-DnsName aether.thetrademaster.trade 8.8.8.8
```

Wait until it returns the Oracle public IP before starting Caddy.

---

## 5. Connect and run the installer

From the repository root on your PC:

```powershell
scp -i "$env:USERPROFILE\.ssh\aether-oracle" -r deploy/oracle ubuntu@<PUBLIC_IP>:/tmp/aether-oracle
ssh -i "$env:USERPROFILE\.ssh\aether-oracle" ubuntu@<PUBLIC_IP>
```

On the server:

```bash
sudo bash /tmp/aether-oracle/install.sh --domain aether.thetrademaster.trade
```

`install.sh`:

- installs Docker Engine and the Compose plugin;
- creates `/opt/aether` with root-only secrets and a `userdata` directory owned by uid 1000;
- installs the Compose stack, Caddyfile and systemd units;
- opens 22/80/443 in the host firewall and removes Oracle's catch-all INPUT reject;
- does **not** start Aether.

It prints the remaining steps when it finishes.

---

## 6. Configure the production environment

The env file contains secrets and stays root-only. A ready private file is generated on the
development machine at `.aether-6.0/oracle.env` (gitignored); you can copy it instead of retyping
the values:

```powershell
scp -i "$env:USERPROFILE\.ssh\aether-oracle" .aether-6.0/oracle.env ubuntu@<PUBLIC_IP>:/tmp/aether.env
ssh -i "$env:USERPROFILE\.ssh\aether-oracle" ubuntu@<PUBLIC_IP> "sudo install -m 600 -o root -g root /tmp/aether.env /opt/aether/aether.env && rm /tmp/aether.env"
```

If you edit it by hand instead:

```bash
sudo nano /opt/aether/aether.env
```

It must contain, at minimum:

```dotenv
AETHER_DEPLOYMENT=hosted
NODE_ENV=production
AETHER_APP_ORIGIN=https://aether.thetrademaster.trade
USERS_DIR=/app/userdata
AETHER_TRUSTED_PROXY_IPS=172.28.0.3

AETHER_ALLOWED_EMAILS=<the four invited addresses, comma-separated>
AETHER_ADMIN_EMAILS=<the two admin addresses, comma-separated>

AETHER_GOOGLE_CLIENT_ID=<your Google client id>
AETHER_GOOGLE_CLIENT_SECRET=<your Google client secret>
```

Rules the app enforces:

- `AETHER_ADMIN_EMAILS` must be a subset of `AETHER_ALLOWED_EMAILS`.
- If `AETHER_ALLOWED_EMAILS` is empty, the invite gate is **off** and anyone can register. The
  startup check refuses to start with the example placeholders, but keep the real list filled.
- `AETHER_APP_ORIGIN` must be the exact HTTPS origin: no path and no trailing slash.
- Google OAuth redirect URI must be exactly
  `https://aether.thetrademaster.trade/api/auth/oidc/google/callback`.

SMTP is optional. Without it, Aether falls back to one-time recovery codes. If you later configure
Oracle Email Delivery, add:

```dotenv
AETHER_SMTP_URL=smtp://<smtp-user>:<smtp-password>@smtp.email.<region>.oci.oraclecloud.com:587
AETHER_MAIL_FROM="Aether <no-reply@thetrademaster.trade>"
```

---

## 7. Copy the licensed media (not in git)

The 4,924 licensed MP3s live only in the private overlay on your PC. Transfer them after
`install.sh` has created `/opt/aether/media/meme`:

```powershell
powershell -ExecutionPolicy Bypass -File deploy/oracle/push-media.ps1 `
  -Server <PUBLIC_IP> `
  -Key "$env:USERPROFILE\.ssh\aether-oracle"
```

The helper tars the pack, uploads it to the server, extracts it with the right ownership, and
prints the file count. It never commits or publishes the audio. If you later replace the pack,
regenerate the manifest on your PC with `node tools/build-meme-manifest.mjs` and restart the app
on the server.

---

## 8. Publish the image from GitHub

The workflow `.github/workflows/publish-image.yml` builds `linux/amd64` and `linux/arm64` images
and pushes them to `ghcr.io/justb3tr/aether:latest` whenever `aether-6.0` is pushed.

1. Push the branch (the media pack is gitignored and will not be included):
   ```powershell
   git push origin aether-6.0
   ```
2. In GitHub, open **Actions > Publish Aether image** and confirm the run succeeds.
3. Open the package at `ghcr.io/justb3tr/aether`. If it is private, create a GitHub fine-grained
   token with only **read:packages** and put it on the server:
   ```bash
   sudo install -m 600 /dev/null /opt/aether/ghcr.env
   sudo nano /opt/aether/ghcr.env
   ```
   ```dotenv
   GHCR_USERNAME=your-github-username
   GHCR_TOKEN='github_pat_...'
   ```
   If the package is public, delete or skip `ghcr.env`.

The Oracle server pulls the `linux/arm64` variant automatically.

---

## 9. Start Aether

```bash
sudo systemctl enable --now aether.service
sudo systemctl enable --now aether-update.timer
```

Then watch the first start:

```bash
sudo systemctl status aether --no-pager
sudo docker compose --project-directory /opt/aether ps
sudo docker logs --tail 100 aether-caddy
```

Caddy needs a valid DNS record and reachable ports 80/443 to issue the certificate; it retries
automatically. From your PC (not the server) check:

```powershell
curl.exe https://aether.thetrademaster.trade/health
```

Expected shape:

```json
{"ok":true,"version":"6.0.0","deployment":"hosted","uptime":12}
```

Then open <https://aether.thetrademaster.trade>.

### First account

Register with one of the two admin addresses, using Google or email + password. The configured
admin list is applied at sign-in, so that account gets administrator controls. The other three
invited addresses can then register as ordinary users (one of them is the second admin).

After signing in, add a passkey from Settings if you want one. Passkeys require the real domain
(not an IP), so they work at `aether.thetrademaster.trade` but not at `https://<IP>`.

---

## 10. Updates, backups and recovery

### Automatic updates

`aether-update.timer` checks every 15 minutes. `update.sh`:

1. refuses to update an unhealthy stack;
2. pulls the newest `latest` image;
3. stops Aether and takes a verified userdata backup;
4. starts the new image and waits for `/health`;
5. on failure, restores the backed-up data and the previous image, and records the failed image so
   it does not retry in a loop.

Run it manually:

```bash
sudo /opt/aether/update.sh
sudo journalctl -u aether-update -n 100 --no-pager
```

Retry an image that previously failed:

```bash
sudo /opt/aether/update.sh --force
```

### Backups

```bash
sudo /opt/aether/backup.sh
sudo ls -lh /var/backups/aether
```

The five newest `userdata-*.tar.gz` snapshots are kept, each with a SHA-256 file and metadata.
They live on the same boot volume, so they protect against a bad update, not against losing the
instance. Periodically copy one off the server:

```powershell
scp -i "$env:USERPROFILE\.ssh\aether-oracle" ubuntu@<PUBLIC_IP>:/var/backups/aether/latest.tar.gz .
```

Wait: `latest.tar.gz` is a symlink owned by root. If `scp` cannot follow it, copy the real file
name shown by `sudo ls -lh /var/backups/aether` instead.

Restore the newest backup:

```bash
sudo /opt/aether/restore.sh --latest
```

Restore a specific file:

```bash
sudo /opt/aether/restore.sh /var/backups/aether/userdata-20261209T180000Z.tar.gz
```

Restore verifies the checksum, keeps the displaced data directory, and puts it back if the restored
data does not become healthy.

### Status and monitoring

```bash
sudo systemctl status aether --no-pager
sudo systemctl list-timers aether-update.timer
sudo docker compose --project-directory /opt/aether ps
sudo docker stats --no-stream
df -h /opt/aether /var/backups/aether
sudo journalctl -u aether-update -n 50 --no-pager
```

Public `/health` returns a small JSON document. Signed-in administrators also have the in-app
health panel. For out-of-hours alerts, point a free uptime monitor at
`https://aether.thetrademaster.trade/health`.

---

## 11. Keep it inside Always Free

- Keep exactly one A1 instance. Stay at or below 2 OCPU / 12 GB (or 1/6 if capacity forced it).
- Keep total block storage at or below 200 GB. The 100 GB boot volume leaves 100 GB unused.
- Do not create a load balancer, NAT gateway, second VCN, or extra public IPs.
- Do not attach more than five OCI volume backups; local Aether backups do not count.
- Stay in the home region.
- Do not click **Upgrade to Pay As You Go** just to solve A1 capacity. Retry instead.
- OCI Email Delivery, if used, is limited to 3,000 emails/month.

The Oracle console's **Billing & Cost Management** page should show $0 for Always Free usage.
Check it after the first day.

---

## 12. Troubleshooting

**"Out of host capacity" when creating the A1 instance.** Retry later, try another availability
domain in the same region, or try 1 OCPU / 6 GB. Do not upgrade the account.

**Cannot SSH.** Check the VCN ingress rule for TCP 22 from your current public IP, confirm you are
using `ubuntu@<IP>` and the private key, and wait for first boot to finish.

**Site does not load / certificate never issues.** Check, in order: DNS resolves to the Oracle IP;
VCN allows TCP 80 and 443; `sudo ufw status` shows the allows; `sudo iptables -L INPUT -n` has no
catch-all REJECT; `sudo docker logs aether-caddy` shows the ACME error. If you use Cloudflare, set
the record to DNS only until the certificate exists.

**502 from Caddy.** Aether itself is unhealthy: `sudo docker compose --project-directory
/opt/aether ps` and `sudo docker logs --tail 100 aether`. Common causes are a placeholder in
`aether.env`, a bad OAuth value, or missing userdata permissions.

**GHCR pull denied.** The package is private and `/opt/aether/ghcr.env` is missing or the token
lacks `read:packages`. Or make the package public.

**Everyone can register.** `AETHER_ALLOWED_EMAILS` is empty. Fill it and restart:
`sudo systemctl restart aether`.

**Google sign-in fails.** The redirect URI must be exactly
`https://aether.thetrademaster.trade/api/auth/oidc/google/callback`, and the client id/secret must
match the Google console. Restart after changing `aether.env`.

**Passkey fails.** Passkeys are bound to the exact domain. Use the HTTPS domain, never the IP.

**Disk filling up.** `sudo docker system df`; reduce `AETHER_KEEP_BACKUPS` in the environment of
`update.sh` (default 5) or remove old backups manually. Do not prune the `aether:rollback` image
while an update is in progress.

**Instance was reclaimed as idle.** Recreate the A1 instance, point DNS at the new IP, reinstall,
copy the media, and restore the newest userdata backup.

---

## 13. Reference: files installed on the server

| Path | Purpose |
| --- | --- |
| `/opt/aether/docker-compose.yml` | Aether + Caddy stack |
| `/opt/aether/Caddyfile` | TLS and reverse proxy for the domain |
| `/opt/aether/aether.env` | Secrets and app configuration (0600) |
| `/opt/aether/.env` | Image reference for Compose |
| `/opt/aether/userdata/` | Durable app data, mount for the container |
| `/opt/aether/media/meme/` | Licensed MP3s, read-only in the container |
| `/var/backups/aether/` | Rotating userdata snapshots |
| `/etc/systemd/system/aether.service` | Starts the Compose stack |
| `/etc/systemd/system/aether-update.timer` | 15-minute update check |

The web container has no Docker socket, drops all Linux capabilities, runs read-only, and is
limited to 1 GB RAM / 1 CPU. Docker runs on the host as root, as it must.

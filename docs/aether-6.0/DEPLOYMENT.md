# Aether 6.0 deployment readiness (no provisioning performed)

Status: **live on a Google Cloud VM** at <https://aether.thetrademaster.trade> (instance
`instance-20261210-043232`, `us-central1-f`), deployed from the published GHCR image and updated
with `sudo /opt/aether/update.sh`. The Oracle bundle in `deploy/oracle/` remains an alternative
plan; see [ORACLE-SETUP.md](ORACLE-SETUP.md).

## 1. Deployment modes

| Mode | `AETHER_DEPLOYMENT` | Browser | Proxy engines | Intended use |
| --- | --- | --- | --- | --- |
| Hosted | `hosted` | Authenticated proxy browser on the app origin | Ultraviolet, Scramjet, Rammerhead, Bare, Wisp | Public instance |
| Local | `local` | Authenticated proxy browser | Same engines | Owner's machine |

Both modes mount the proxy when its optional packages are installed (`AETHER_INCLUDE_PROXY=1`,
the Dockerfile default). The viewer and engine assets return **401** without a session and **200**
with one; WebSocket upgrades return **401** without a session (a successful upgrade is a 101) and
**403** when the admin `browser` flag is off; `/arcade/index.html` and `/tools/index.html` stay
404. Verified in `test/http.test.mjs`. A slim image built with `AETHER_INCLUDE_PROXY=0` boots without the proxy,
serves the direct-link library and fails closed on viewer paths.

## 2. Oracle Always Free facts (verified 2026-12-08)

Sources, fetched at planning time:

- https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier.htm (fetched 2026-12-08)
- https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm (fetched 2026-12-08)
- https://www.oracle.com/cloud/free/ returned HTTP 403 to the automated fetch on 2026-12-08;
  no marketing-page claim is used here.

Verified limits:

- **Compute:** Always Free tenancies receive 1,500 OCPU hours and 9,000 GB hours per month of
  `VM.Standard.A1.Flex` (Ampere ARM), equivalent to **2 OCPUs and 12 GB memory** running
  continuously. Alternatively up to **two `VM.Standard.E2.1.Micro`** AMD instances
  (1/8 OCPU, 1 GB each).
- **Block storage:** 200 GB total boot + block volume, and five volume backups, in the home region.
- **Object storage:** 20 GB combined tiers and 50,000 API requests/month on an Always Free account.
- **Networking:** 2 VCNs for a free tenancy, one flexible 10 Mbps load balancer, one network load
  balancer, 10 TB/month outbound data transfer.
- **Email:** OCI Email Delivery includes 3,000 free emails/month; Notifications includes 1,000
  email notifications/month.
- **Certificates:** five CAs and 150 certificates included.
- **Idle reclamation (A1):** Oracle may reclaim an Always Free instance if, over 7 days, p95 CPU
  is below 20%, network is below 20%, and memory is below 20%.
- **Regional constraint:** Always Free resources exist only in the tenancy's home region, and A1
  capacity can be temporarily unavailable ("out of host capacity").

## 3. Itemized $0 resource plan

| Need | Resource | Cost | Notes |
| --- | --- | --- | --- |
| Compute | A1.Flex, 2 OCPU / 12 GB | $0 | Fits 1,500 OCPU-h and 9,000 GB-h/month with tiny headroom; 1 OCPU / 6 GB leaves more headroom |
| OS disk | 50 GB boot volume | $0 | Part of the 200 GB allowance |
| Data | 32 GB block volume | $0 | Part of the 200 GB allowance; leaves room for boot + backups |
| Snapshots | up to 3 of 5 volume backups | $0 | Rotate; never exceed five |
| Off-instance backup | Object Storage, ≤20 GB | $0 | Optional second copy |
| DNS | Existing domain / free DNS plan | $0 | **No DNS edits made** |
| TLS | Let's Encrypt via Caddy ACME | $0 | Automatic renewal |
| Email | Recovery codes (built in) or OCI Email Delivery | $0 | SMTP is optional |
| Monitoring | `/health`, admin health panel, OCI Monitoring | $0 | No paid APM |
| Load balancer | Not needed for one instance | $0 | Caddy on the instance |

Total planned infrastructure cost: **$0**, using no trial credits and no upgrade.

## 4. Risks and contingencies

1. **Idle reclamation.** A quiet Aether instance may meet Oracle's idle definition (especially
   memory below 20% on a 12 GB shape). Do not fake load to avoid it. Keep tested backups and be
   ready to redeploy from the saved image and userdata. This is a policy risk, not a cost risk.
2. **Capacity.** If A1 is unavailable, retry later or use an AMD micro for a hosted-only instance
   with tightly bounded memory. Do not upgrade the account.
3. **Home region.** All resources must live in the home region; moving regions would require a
   new account decision.
4. **No trial credits.** The plan never depends on the $300/30-day trial.

## 5. ARM64 readiness

Evidence gathered locally:

- The official `node:22-alpine` image is published for `linux/amd64` and `linux/arm64`.
- Aether's own runtime has no native addons: passwords use Node's built-in `scrypt`; Express,
  `ws`, `jose`, `nodemailer` and `@simplewebauthn/*` are JavaScript.
- One transitive dependency of the local proxy stack, `bufferutil@4.1.0` (a `ws` performance
  helper), ships prebuilds for darwin-arm64/x64, linux-x64 and win32 but **not linux-arm64**.
  The Dockerfile installs `python3 make g++` only during `npm ci` and removes them afterwards.
- The published image includes the proxy by default (`AETHER_INCLUDE_PROXY=1`); build with
  `AETHER_INCLUDE_PROXY=0` for a slim artifact that installs with `npm ci --omit=optional`.
  A slim install has 0 `@mercuryworkshop` packages and no `ws`; it boots, serves `/health` and
  `/api/games`, and fails closed on proxy paths.
- Wasm assets (Scramjet) are architecture-independent.

**Verified 2026-12-09:** the image was built for `linux/amd64` and for `linux/arm64` (under
QEMU emulation). The arm64 container reported `uname -m` = `aarch64`, ran as the non-root `node`
user (uid 1000), and answered `/health` and `/api/games` with 200. The slim variant returned 404
for `/proxy-viewer`; the full image returns 401 there without a session. A `linux/arm64` full
build including the proxy stack (which compiles `bufferutil`) also built and started:
`proxyEnabled: true` in `/aether-config.js`.

**Still pending:** validation on native ARM64 hardware. Emulation is preliminary evidence
only, as the brief requires. Do not deploy on the strength of emulation alone.

## 6. Build and run

Hosted (public artifact, proxy included):

```powershell
docker build --build-arg AETHER_VERSION=6.0.0 --build-arg AETHER_INCLUDE_PROXY=1 -t aether:6.0.0 .
docker run -d --name aether -e NODE_ENV=production -e AETHER_DEPLOYMENT=hosted `
  -e AETHER_APP_ORIGIN=https://aether.example.com -e AETHER_ADMIN_EMAIL=owner@example.com `
  -p 127.0.0.1:3000:3000 -v aether-data:/app/userdata `
  -v "${PWD}/media/meme:/app/media/meme:ro" aether:6.0.0
```

Local (owner's machine, full browser):

```powershell
$env:AETHER_DEPLOYMENT='local'; $env:PORT='15000'; $env:USERS_DIR='.aether-6.0\local-userdata'; npm start
```

## 7. Ingress, TLS and DNS (plan only)

- Public ingress: 80/443 to Caddy, forwarded to Aether on loopback `127.0.0.1:3000`.
- Restrict SSH (22) to the owner's IP; never expose 3000 directly.
- Caddy obtains a free ACME certificate. DNS A/AAAA records for the app hostname must point at
  the instance before Caddy can validate. **No DNS change is authorized yet.**
- HSTS is sent only in production over HTTPS after validation.
- OAuth redirect URI: `https://<app-origin>/api/auth/oidc/google/callback`.
- Passkeys rely on the exact RP ID/domain; changing domains invalidates passkeys.

## 8. Secrets and least privilege

- Secrets come from a private env file (`deploy/aether.env.example` has placeholders, no real
  secrets). Never commit them.
- The container runs as the unprivileged `node` user with dropped capabilities and
  `no-new-privileges` (see `deploy/docker-compose.yml`).
- The application needs no cloud credentials and no Docker socket.
- Recommended admin bootstrap: create the account in the UI, stop Aether, run
  `node tools/bootstrap-admin.mjs owner@example.com`, then start Aether. The one-time
  `AETHER_ADMIN_EMAIL` path exists for development but only applies once while no administrator
  exists, so do not expose a fresh instance before the owner's account exists.
- Behind Caddy/Cloudflare, set `AETHER_TRUSTED_PROXY_IPS` to the exact proxy peer address. The
  compose template pins Caddy to `172.28.0.3` and configures that value.

## 9. Persistence

`/app/userdata` is the only durable path: legacy-compatible profiles (`<uuid>.json`), account
records (`accounts/`), sessions, audit log, catalog overrides, flags, reports, analytics and
backups (`system/`, `backups/`). Mount it explicitly. Container replacement must keep it.

## 10. Backup, restore, rollback

- In-admin snapshots: `POST /api/admin/backup/create` writes `userdata/backups/<timestamp>/` with
  a SHA-256 manifest (profiles, system documents and account records).
- Restore is deliberately offline: stop Aether, then
  `node tools/restore-backup.mjs <backup-name> --confirm [--target <userdata-dir>]`.
  It verifies the manifest before copying and refuses a tampered snapshot.
- **Drill evidence (synthetic data, this session):** backup created through the admin API,
  restored to a fresh directory, profile content verified, then a file was tampered with and the
  restore aborted with `Checksum mismatch` leaving the target unchanged. Measured drill RTO for
  the small fixture: under one second. Production RTO is minutes for a small userdata volume;
  RPO depends on snapshot frequency (propose hourly local snapshot + daily off-instance copy).
- Rollback: keep the previous image tag and a userdata snapshot taken while stopped. Restore the
  snapshot, run the previous image, check `/health` before serving.
- No arbitrary shell commands or untrusted production restores are exposed over HTTP.

## 11. Approval checklist

Completed for the Google Cloud deployment on 2026-12-10 (owner-approved): instance, DNS,
ingress/TLS, admin account, image publication and go-live. Still owner decisions:

- [ ] Enable SMTP for verified email (optional; recovery codes work)
- [ ] Decide whether public registration stays open while the browser proxy is available
- [ ] Validate on native ARM64 if the Oracle A1 path is retried

## 12. Oracle deployment bundle

`deploy/oracle/` contains the runnable pieces: `install.sh`, `update.sh`, `backup.sh`,
`restore.sh`, `check-env.sh`, the hosted Compose stack, the Caddy template, systemd units and the
Windows media-transfer helper. `.github/workflows/publish-image.yml` builds and publishes the
multi-arch image to GHCR.

The licensed meme pack is not in git and not in the image. It is copied to
`/opt/aether/media/meme` on the server and mounted read-only; `/api/sounds/:file` serves it only to
signed-in users. This keeps the repository and the public image free of the licensed audio.

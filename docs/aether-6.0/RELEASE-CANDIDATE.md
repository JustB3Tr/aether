# Aether 6.0 release candidate packet

**Verdict: NOT READY.** The local release candidate is coherent and tested in the areas
listed below. The remaining unmet acceptance gates are full catalog playability, native ARM64
hardware validation, cross-browser/screen-reader verification, and open dependency advisories.
An independent reviewer audited the diff; its critical/high/medium findings were fixed and the
suite re-run except where noted below. Nothing was hidden to make the verdict look better. No
infrastructure was provisioned, no DNS changed, nothing was published.

> **Update 2026-12-10 (post-packet):** Aether 6.0 is live at
> <https://aether.thetrademaster.trade> on a Google Cloud VM. The hosted image now includes the
> authenticated browser proxy (`AETHER_INCLUDE_PROXY=1`), so every remote title and any http(s)
> address opens in the Aether Browser. Viewer, engine and WebSocket paths return 401 without a
> session; archived Originals and tools still 404. Statements below about a hosted direct-link
> launcher or omitted proxy packages record the earlier candidate and are superseded by
> `README.md`, `SECURITY.md` (S2/S7) and `DEPLOYMENT.md`.

## 1. Baseline and candidate

| | |
| --- | --- |
| Baseline | `main` @ `d13efe8c7a5b8e9c5b2dfff77ea47b5e342a7b26`, version 5.5.2 |
| Candidate | `aether-6.0` @ `0389fea` (code), version 6.0.0; later packet updates are documentation only |
| Working tree | clean at commit time |
| Runtime | Node.js 22+ (verified on v24.14.1), Express 4, vanilla ES modules |

## 2. Route and archive inventory

- 6.0 routes: `#home`, `#games`, `#play/<id>`, `#browser`, `#profile`, `#settings`, `#auth`,
  `#admin`.
- API: `/health`, `/aether-config.js`, `/api/auth/*`, `/api/admin/*`, `/api/games`,
  `/api/games/:id`, `/api/artwork`, `/api/profile`, `/api/profile/sync`, `/api/profile/import`,
  `/api/profile/export`, `/api/profile` (DELETE), `/api/reports`, `/api/events/launch`.
- Proxy routes (hosted and local, every path session-gated): `/proxy-viewer`,
  `/aether-proxy-config.js`, `/uv/*`, `/bare/*`, `/baremux/*`, `/epoxy/*`, `/epoxy-v3/*`,
  `/scramjet/*`, `/controller/*`, `/utils/*`, `/libcurl/*`, `/wisp/*`, Rammerhead routes,
  `/rammerhead.js`, `/scramjet-sw.js`.
- Archived to `archive/5.x/`: 26 Aether Originals (`arcade/`), the tools shelf (`tools/`),
  the Focus workspace and all old shell pages (`shell/`), legacy logos (`logos/`), and the
  5.5.2 server reference (`server-5.5.2.js`). Restoration is documented in `MIGRATION.md`.
- Aether AI did not exist in the 5.5.2 repository, so nothing was archived for it.

## 3. Change summary

Diff `d13efe8..HEAD`: **206 files changed, 10,792 insertions, 2,354 deletions** (including the
5.x archive moves and the 6.0 server, client, tests and documentation).

- New server architecture (`server/`): config, atomic JSON store, accounts/sessions, auth
  (password, passkeys, OIDC), legacy-compatible profile sync, catalog service with quarantine
  and admin overrides, admin API, reports, aggregate analytics, redacted audit log, feature
  flags, SSRF-safe artwork, static delivery, and the session-gated browser proxy.
- New frontend (`public/`): monochrome token system with light/dark/OLED themes, Home, Games,
  Player, Browser, Profile, Settings, Auth and Admin views, keyboard search, mobile bottom nav,
  reduced-motion support.
- Deployment modes share one authenticated browser; the image includes proxy packages by
  default, and `AETHER_INCLUDE_PROXY=0` builds a slim direct-link artifact.
- Accounts, server-side authorization, CSRF, admin roles and audit trail replace the 5.x
  bearer-UUID profile model.
- Originals/Focus/tools archived; remote catalog preserved with explicit availability states.

- A minimal Tools > Meme Soundboard: a Tools grid card, 14 bundled original WAV clips (farts,
  reactions, cartoon), category filters, recent sounds, a low default volume, an always-visible
  Stop All, retriggering and a 6-voice cap, all served locally from `/sounds/`.

## 4. Screenshot index

Local evidence in `.aether-6.0/shots/` (git-ignored):

| Before (5.5.2) | After (6.0) |
| --- | --- |
| `baseline/home-desktop.png` | `6-home-desktop.png` |
| `baseline/games-desktop.png` | `6-games-desktop.png` |
| `baseline/proxies-desktop.png` | `6-browser-desktop.png` |
| `baseline/profile-desktop.png` | `6-profile-desktop.png` |
| `baseline/settings-desktop.png` | `6-settings-desktop.png` |
| `baseline/focus-desktop.png`, `baseline/apps-desktop.png`, `baseline/multiplayer-desktop.png` | archived features, no 6.0 route |
| `baseline/*-mobile.png` (8 routes) | `6-home-mobile.png`, `6-games-mobile.png` |

Additional: `6-auth-desktop.png`, `6-recovery-codes.png`, `6-player-desktop.png`,
`6-admin-overview.png`, `6-browser-local-loaded.png`, `2048-before.png`, `2048-after-wait.png`.

## 5. Game matrix

`docs/aether-6.0/game-matrix.csv` has **1,346 rows** covering all 275 catalog entries across
deployment mode, authorized method and supported platform. 205 entries were sampled: twenty-two
showed a state change after input (2048, Slope, Wordle, Little Alchemy, Trimps, The Evolution of
Trust, Kittens Game, Candy Box 2, Kirka.io, Starblast.io, Wings.io), 165 rendered without verified
input, and fifteen were blocked or produced no document (Cookie Clicker by a Cloudflare challenge,
Run 3 and Duck Life 4 by a Coolmath error document, and five blank or missing frames). The
rest remain `shipped-unverified`. 29 entries are quarantined with reasons (archived Originals
and local tools). **No game is verified playable end-to-end.** This gate fails, though coverage
is no longer zero.

## 6. Tests

```powershell
npm test
node tools/catalog-matrix.mjs
node tools/load-test.mjs http://127.0.0.1:15100 20 12
```

36/36 tests pass (`node --test` across `test/` and `security/`); the 5.x baseline was 70/70 JS
and 30/30 updater before archiving. Details in `QA.md`.

## 7. Security

Reviewed in `SECURITY.md`. An independent reviewer audit found one critical configuration bug
(hosted production could not start), three high findings (proxy-header/rate-limit trust,
admin bootstrap) and several medium issues (passkey reauth, OIDC linking, sync retry loop,
legacy metadata, missing catalog ids, hosted viewer files, ineffective flags, missing CSP,
async error paths, import races). All were fixed and the affected suites re-run. Remaining
open/accepted items: local proxy-chain advisories (the hosted dependency audit is now clean:
`npm audit --omit=optional` reports 0 vulnerabilities), email verification requiring SMTP,
unverified third-party embeds, and same-origin proxy exposure in local mode. No external
penetration test was performed.

## 8. Performance and load

Local hosted shell: LCP 284 ms, CLS 0.001, FCP 116 ms; 34.7 KB gzip total shell. INP not
measured. Synthetic load: ~4,783 req/s, static p95 5-12 ms; `/api/games` is limited to 20 req/s
per IP by design (13,890 429 responses under a single-IP flood).

## 9. Data compatibility

Legacy `userdata/<uuid>.json` v2 profiles are read in place and never rewritten on read.
Importing a recovery key is dry-runnable, idempotent, source-preserving and cross-account safe.
Sync uses per-key newest-timestamp-wins with server-wins ties. Details in `MIGRATION.md`.

## 10. ARM64 evidence

Multi-arch `node:22-alpine` base. On 2026-12-09 the then-slim **hosted** image built and ran for linux/amd64 and linux/arm64 under QEMU (`aarch64`, non-root `node`, health 200, proxy routes 404); the current hosted image includes the proxy and returns 401 there without a session. The **local** arm64 image also built (compiling `bufferutil`) and started with `proxyEnabled: true`. Native ARM64 hardware validation is still pending; emulation is preliminary only.

## 11. Oracle Always Free plan

Verified 2026-12-08 from docs.oracle.com: A1.Flex 2 OCPU/12 GB (1,500 OCPU-h and 9,000 GB-h per
month), 200 GB block storage, 5 volume backups, 20 GB object storage, 10 TB egress, 3,000 free
emails/month, 1 flexible load balancer, 2 VCNs. The itemized plan is **$0** with no trial
credits. Risks: idle reclamation (p95 CPU/network/memory < 20% over 7 days), A1 capacity
availability, home-region constraint. Full plan in `DEPLOYMENT.md`.

## 12. Runbooks

- Deployment, TLS, DNS, ingress, secrets: `docs/aether-6.0/DEPLOYMENT.md`
- Backup / restore / rollback: `DEPLOYMENT.md` section 10 and `tools/restore-backup.mjs`
- Migration / archive restoration: `docs/aether-6.0/MIGRATION.md`
- Local startup: `README.md`

## 13. Acceptance gates

| Gate | Result |
| --- | --- |
| Coherent monochrome UI in light/dark/OLED | **Pass** (visually checked; light/OLED screenshots not all captured) |
| Uncluttered Home | **Pass** |
| Navigation matches scope | **Pass** (desktop + mobile) |
| Archived features absent but recoverable | **Pass** (404 in both modes; source in `archive/5.x`) |
| All shipped games verified playable | **Fail** (none verified end-to-end; 964-row matrix) |
| Public account gate and secure admin access | **Pass** (tests + browser) |
| Sync and legacy preservation proven with fixtures | **Pass** |
| Hosted proxy exposure | **Pass** (authenticated browser; viewer, engine and upgrade paths return 401 anonymously, 200 with a session; a slim build fails closed with 404) |
| Keyboard/mobile/reduced-motion checks | **Pass** (automated in Chromium/Firefox/WebKit, including 320-390 px and 200% text; the owner accepted this instead of a manual screen-reader session, targeting laptop/desktop) |
| No critical/high exploitable vulnerability | **Accepted** (no critical; hosted audit clean; the 8 local-proxy DoS advisories were accepted by the owner on 2026-12-10 with mitigations) |
| ARM64 validation and verified $0 plan | **Partial** (plan verified; arm64 images built and started under emulation, native hardware pending) |
| Local hosted smoke, restart persistence, restore/rollback drill | **Partial** (hosted smoke on amd64+arm64 images and the restore drill pass; restart persistence exercised in dev; a real production-volume rollback drill was not run) |

## 14. Known limitations

- Catalog gameplay is unverified; Poki/CrazyGames and other publishers may block proxying or
  embedding. Hosted mode only launches direct links or unverified direct embeds.
- No email delivery by default: recovery codes instead of email resets.
- The local proxy shares the app origin; the 6.0 client does not support a separate proxy origin.
- Google OIDC is untested with real Google credentials (passkey sign-in is verified).
- Real phones and a real screen-reader session are untested; Firefox, WebKit and 200% text
  reflow are covered by the automated harness.

## 15. Approval checklist

- [ ] Accept the release candidate as the 6.0 scope
- [ ] Approve remaining catalog verification plan
- [ ] Approve ARM64 build validation
- [ ] Provision Oracle instance / volumes
- [ ] Change production DNS
- [ ] Configure production secrets and admin account
- [ ] Migrate any real user data
- [ ] Publish / deploy / go live

Each line is a separate owner decision. Until then this is a local release candidate.

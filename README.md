# Aether 6.0

A monochrome browser arcade: a curated library of games from the open web, one quiet player,
and an account that keeps your favorites, recents, settings and supported saves together.

Aether 6.0 is live at <https://aether.thetrademaster.trade>. The repository is the source of
that deployment; see [the release packet](docs/aether-6.0/RELEASE-CANDIDATE.md).

## What changed in 6.0

- New monochrome interface with light, dark and pure-black OLED themes, system preference
  support and an explicit persistent override.
- Primary navigation is Home, Games and Browser; Profile, Settings and Administration live in
  the account menu. Mobile uses a compact bottom navigation.
- Real accounts: email and password, passkeys, optional Google OIDC, recovery codes, session
  management, per-user profile authorization and a role-gated admin area.
- Sync for favorites, recents, settings and opt-in private browser history.
- A minimal Tools > Meme Soundboard: 14 bundled original comic effects (farts, reactions,
  cartoon), category filters, recent sounds, a voice cap and Stop All - all local WAV files -
  plus a licensed 4,924-clip meme pack kept as private server-side media and served only to
  signed-in users through `/api/sounds`.
- The Aether Browser is account-gated on every deployment. Any http(s) address, every remote
  title and the game library open through the proxy; viewer and engine assets return 401 without
  a session. The admin `browser` flag disables it, and a slim image built without proxy packages
  falls back to direct links. Aether never runs an anonymous open proxy.
- Aether Originals, Focus, the tools shelf and the 5.x shell are archived under `archive/5.x/`
  (preserved in version control, excluded from the 6.0 release). See
  [migration and restoration](docs/aether-6.0/MIGRATION.md).

## Requirements

- Node.js 22 LTS or newer and npm.
- Docker Desktop with Linux containers for an image build (not required for a source preview).
- HTTPS or localhost for the local browser proxy: Ultraviolet and Scramjet use service workers.

## Run from source

```powershell
npm ci
$env:PORT = '15000'
$env:USERS_DIR = Join-Path (Get-Location) '.aether-6.0\dev-userdata'
$env:AETHER_ADMIN_EMAIL = 'owner@example.com'
npm start
```

Open http://127.0.0.1:15000/ and create an account with the administrator email. Local
development defaults to `AETHER_DEPLOYMENT=local`, which includes the full browser proxy.
Set `AETHER_DEPLOYMENT=hosted` to exercise the public artifact, where the proxy is mounted behind
the same account gate. No API keys are required.

## Deployment modes

| Mode | Browser | Use |
| --- | --- | --- |
| `local` (default in development) | Authenticated proxy browser | Your own machine |
| `hosted` (default in production) | Authenticated proxy browser on the app origin | Public instance |

Both modes ship the proxy when its optional packages are installed (`AETHER_INCLUDE_PROXY=1`,
the default in the Dockerfile). A slim image built with `AETHER_INCLUDE_PROXY=0` boots without
the proxy and offers the direct-link library only.

Production requires `AETHER_APP_ORIGIN`. See [deployment readiness](docs/aether-6.0/DEPLOYMENT.md)
for the zero-cost Oracle plan, TLS, persistence, backup and rollback runbooks, and
[Oracle Always Free setup](docs/aether-6.0/ORACLE-SETUP.md) for the exact ARM instance and
auto-update procedure. Nothing is provisioned by this repository.

## Accounts and administration

- Bootstrap the first administrator with `AETHER_ADMIN_EMAIL`; there are no default credentials.
- Passwords are hashed with memory-hard scrypt (Argon2id equivalent using Node's built-in crypto,
  so the same code runs on AMD64 and ARM64).
- Passkeys use WebAuthn with exact origin and RP-ID validation. Google sign-in is hidden unless
  `AETHER_GOOGLE_CLIENT_ID` and `AETHER_GOOGLE_CLIENT_SECRET` are configured.
- Without SMTP, Aether issues one-time recovery codes instead of email resets. Verified email is
  available when SMTP is configured.
- Administrators get users/roles, catalog quarantine, aggregate analytics, health, redacted audit
  log, feature flags/maintenance mode, broken-game reports and local backup snapshots.

## Data and privacy

Profiles remain legacy-compatible JSON files (`userdata/<uuid>.json`); 6.0 only adds fields and
never rewrites `saves`. Legacy 5.x profiles are imported with a dry-run count and checksum, and
the source is preserved. Browser history is opt-in, clearable and excluded from analytics.
Analytics are aggregate counters only. See [migration](docs/aether-6.0/MIGRATION.md).

## Local checks

```powershell
npm test                 # node:test suites: accounts, profiles, catalog, HTTP authz, backup drill
node tools/catalog-matrix.mjs   # regenerate the catalog compatibility matrix
node tools/load-test.mjs http://127.0.0.1:15100 20 12
node tools/browser-check.mjs   # dev-only: Chromium/Firefox/WebKit shell, axe, passkey
node tools/game-check.mjs      # dev-only: local proxy game observations
```

`browser-check` and `game-check` need the dev-only Playwright browsers
(`npx playwright install chromium firefox webkit`); they are not part of the production image.

The archived 5.x suites can be run after restoring the archive (see migration docs).

## Documentation

- [Baseline audit](docs/aether-6.0/BASELINE.md)
- [Plan and task checklist](docs/aether-6.0/PLAN.md) · [Tasks](docs/aether-6.0/TASKS.md)
- [Migration and restoration](docs/aether-6.0/MIGRATION.md)
- [Security review](docs/aether-6.0/SECURITY.md)
- [QA evidence](docs/aether-6.0/QA.md)
- [Catalog matrix](docs/aether-6.0/game-matrix.csv)
- [Deployment readiness](docs/aether-6.0/DEPLOYMENT.md)
- [Release candidate packet](docs/aether-6.0/RELEASE-CANDIDATE.md)

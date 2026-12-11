# Runbook review - README, DEPLOYMENT and MIGRATION

Date: 2026-12-10. Environment: Windows, PowerShell, Node v24.14.1, npm 11.11.0.
No provisioning, no cloud/DNS contact, no commits. The running server on port 15101 and its
userdata were never touched.

Method: static cross-checks against the code, plus local dry runs in a scratch copy at
`%TEMP%\opencode\runbook-review\scratch` (the repo itself was only edited for the two doc fixes
below). `npm ci` and every server run used the scratch copy with its own `USERS_DIR` and ports
15000/15001.

## Verdicts

| Document | Verdict |
| --- | --- |
| README.md | Accurate. Quickstart works end to end, including first-admin bootstrap. No fixes needed. |
| docs/aether-6.0/DEPLOYMENT.md | Accurate after one wording fix (WebSocket status codes). Every referenced script, path and env var exists. Restore drill and slim-image claims reproduced. |
| docs/aether-6.0/MIGRATION.md | Accurate after two fixes (non-existent `archived-original` label, archived-suite caveat). Archive paths and import API verified. |
| Internal links | No broken Markdown links anywhere in README or docs/. Stale inline-code file references exist only in legacy 5.x-era docs (out of fix scope, listed below). |

## README.md

### Commands run and results

1. `npm ci` in the scratch copy - **PASS**. 222 packages in 32 s; postinstall patched Hammerhead
   TLS and the Wisp limiter.
2. The exact "Run from source" block:
   `$env:PORT='15000'; $env:USERS_DIR=<scratch>\.aether-6.0\dev-userdata; $env:AETHER_ADMIN_EMAIL='owner@example.com'; npm start`
   - **PASS**. Server logged `Aether v6.0.0 (local) on :15000`, `Browser proxy stack: authenticated`.
   - `GET /health` -> 200 `{"ok":true,...,"deployment":"local","accounts":0}`.
   - `GET /` -> 200 (11,506 bytes). `GET /aether-config.js` -> 200 with `"deployment":"local","proxyEnabled":true`.
   - `POST /api/auth/register` with `owner@example.com` -> 201, account roles `user,admin`, 10 recovery
     codes, and `userdata/system/admin-bootstrap.json` written. This confirms "create an account
     with the administrator email" bootstraps the first admin.
3. `npm test` - **PASS** on the final run: 114 tests, 114 pass, 0 fail (6.6 s). Note: an earlier run
   hit a Windows-only libuv assertion in `email.test.mjs` teardown (`src\win\async.c`); it did not
   reproduce. Command itself is correct.
4. `node tools/catalog-matrix.mjs` - **PASS** (exit 0): "Wrote 1317 rows for 246 catalog entries".
   The regenerated CSV differs from the committed `game-matrix.csv` (1346 rows): the committed file
   still contains the 26 archived Aether Originals entries that 6.0 removed from `data/games.json`.
   Reported below; the file is outside this task's fix scope.
5. `node tools/load-test.mjs http://127.0.0.1:15000 20 3` against the scratch server - **PASS**:
   6,875 requests, 2,288 req/s, 0 errors.
6. `node tools/browser-check.mjs --engines=chromium` - **PASS**: console errors 0, axe violations 0,
   overflow 0, passkey registration/sign-in PASS. (`firefox`/`webkit` were not run; the browsers are
   installed, the command is the same script with defaults.)
7. `node tools/game-check.mjs` - **not run**: it drives third-party games through the proxy, which
   needs live upstream sites and is outside a no-provisioning review. The script exists and its
   usage matches the README description.

### Content spot-checks

- "14 bundled original comic effects": `public/sounds` has exactly 14 WAVs (+ manifests/README).
- "4,924-clip meme pack": `media/meme` contains exactly 4,924 MP3s.
- Admin `browser` flag exists in `server/flags.js` (`browser: true` default).
- Archive claim: `archive/5.x/{arcade,tools,shell,tests}` and `server-5.5.2.js` exist; Focus lives in
  the archived shell.
- All README documentation links resolve.

## docs/aether-6.0/DEPLOYMENT.md

### Static cross-check

- Scripts referenced all exist: `deploy/oracle/update.sh`, `tools/restore-backup.mjs`,
  `tools/bootstrap-admin.mjs`, `deploy/aether.env.example`, `deploy/docker-compose.yml`,
  `deploy/Caddyfile`, and the whole `deploy/oracle/` bundle (`install.sh`, `backup.sh`, `restore.sh`,
  `check-env.sh`, `docker-compose.yml`, `Caddyfile.template`, systemd units, `push-media.ps1`).
  `.github/workflows/publish-image.yml` exists and builds with `AETHER_VERSION=6.0.0`,
  `AETHER_INCLUDE_PROXY=1`.
- `install.sh` installs `update.sh`/`backup.sh`/`restore.sh` into `/opt/aether`, matching
  `sudo /opt/aether/update.sh`.
- Dockerfile args match the doc: `AETHER_VERSION`, `AETHER_INCLUDE_PROXY`, `node:22-alpine`,
  port 3000, non-root `node` user.
- Compose template pins Caddy to `172.28.0.3` and sets `AETHER_TRUSTED_PROXY_IPS: 172.28.0.3`, as
  documented.
- OAuth redirect URI matches `server/auth.js` (`/api/auth/oidc/google/callback`).
- Backup API exists: `POST /api/admin/backup/create` in `server/admin.js`, writing
  `userdata/backups/<timestamp>/manifest.json` with a SHA-256 digest; the admin list endpoint even
  returns the documented restore command.
- Env var names: every `AETHER_*`/`PORT`/`USERS_DIR`/`NODE_ENV` name in the docs is read by
  `server/config.js`, except three that are legitimately not runtime config:
  `AETHER_INCLUDE_PROXY` and `AETHER_VERSION` (Docker build args) and `AETHER_KEEP_BACKUPS`
  (`deploy/oracle/lib.sh` retention). No stale names.

### Dry runs

1. Restore drill (`node tools/restore-backup.mjs <name> --confirm --target <dir>` with `USERS_DIR`
   set): built a synthetic snapshot, restore -> **PASS**, 3 files copied. Tampered a file -> restore
   aborted with `Checksum mismatch ... Nothing was restored` and the target was not created.
   Exactly the documented behaviour.
2. Slim artifact: `npm ci --omit=optional` -> 99 packages, **0** `@mercuryworkshop` packages, no
   `ws`. Booted it: `/health` 200, `/api/games` 200, `proxyEnabled:false`, and `/proxy-viewer`,
   `/uv/sw.js`, `/wisp/` all 404 (fail closed). Matches the doc.
3. `docker build` / `docker compose config` - **not run**: the Docker CLI is installed (29.8.0) but
   the Docker daemon is not running on this machine (`docker info` failed). The documented build
   commands are syntactically consistent with the Dockerfile.

### Fix applied

```diff
-The viewer, engine assets and WebSocket upgrades return **401** without
-a session and **200** with one; ...
+The viewer and engine assets return **401** without a session and **200**
+with one; WebSocket upgrades return **401** without a session (a successful upgrade is a 101) and
+**403** when the admin `browser` flag is off; ...
```

Reason: `test/http.test.mjs` asserts 200 for viewer/engine assets after sign-in, but for upgrades it
asserts only 401 anonymous and 403 with the browser flag off; a successful upgrade is a 101, not 200.

## docs/aether-6.0/MIGRATION.md

### Verified against the repo

- `archive/5.x/arcade`, `archive/5.x/tools`, `archive/5.x/shell`, `archive/5.x/tests` all exist;
  the image never copies `archive/` (Dockerfile copies only runtime paths).
- `POST /api/profile/import { recoveryKey, dryRun }` exists in `server/app.js`, backed by
  `claimLegacy()` in `server/profile.js` (dry-run summary, checksum, claim store
  `system/legacy-claims.json`, source preserved, idempotent retry, cross-account rejection). The
  documented behaviour matches the code.
- `test/profile.test.mjs` does assert that reading a profile does not rewrite the file.
- Profile schema claim (version 3, `schemaVersion`, `saveMeta`, `accountId`) matches
  `server/profile.js`.

### Dry run

Copied `archive/5.x/arcade` to `public/arcade` in the scratch copy and ran
`node --test public/arcade/tests/*.test.mjs`: **40 tests, 39 pass, 1 fail**. The single failure is
`core.test.mjs` "every Aether Original is wired to a playable game and matching cover catalog",
which expects the 26 Aether Originals entries that 6.0 removed from `data/games.json`. The command
itself is executable and the failure is a catalog-state mismatch, now noted in the doc.

### Fixes applied

```diff
-3. Un-quarantine the matching entries in the admin catalog panel (`archived-original`).
+3. Clear any catalog quarantine for the restored entries in the admin catalog panel (the
+   overlay is stored in `userdata/system/catalog-overrides.json`). Entries that are no longer in
+   `data/games.json` must be re-added to the catalog before the panel can manage them.
 4. Run the archived test suite from the restored path: `node --test public/arcade/tests/*.test.mjs`.
+   One test fails until the 5.x catalog is restored: `core.test.mjs` expects the 26 Aether
+   Originals entries that 6.0 removed from `data/games.json` (39 of 40 pass on a clean restore).
```

Reason: `archived-original` appears nowhere in the code - the admin panel toggles a boolean
`quarantined` overlay with a free-text reason (`server/catalog.js`, `public/app.js`).

## Internal links

Checked every Markdown link in README.md and all files under `docs/`: **no broken relative links**.
Inline-code file references that no longer exist appear only in legacy 5.x-era documents
(`docs/ARCADE.md`, `docs/audit/*.md`, `docs/BRAND.md`, `docs/GAME-SOURCES.md`,
`docs/NEXT-AUDIT-BRIEF.md`) which describe files now under `archive/5.x/`. They are outside the
fix scope of this task and were left untouched. `MIGRATION.md`'s `public/arcade` is a copy
destination, not a reference.

## Open questions for the owner

1. README/DEPLOYMENT say the app is live at <https://aether.thetrademaster.trade> on a Google Cloud
   VM. This was not contacted; confirm it is still the current deployment.
2. `docs/aether-6.0/game-matrix.csv` is stale: regenerating yields 1,317 rows for 246 entries while
   the committed file has 1,346 rows (it still lists the 26 archived Originals). Regenerate it or
   confirm another agent owns it.
3. Docker image build/run and native ARM64 validation could not be re-verified here (Docker daemon
   not running; no ARM hardware). The doc itself marks native ARM64 as still pending.
4. `game-check.mjs` was not executed (needs live third-party sites through the proxy).

## Summary

README's quickstart is executable as written and bootstraps the first admin correctly; the test
suite passes 114/114, and the local check tools run. DEPLOYMENT's runbook scripts, paths, env names
and restore procedure all check out, and both the restore drill and the slim-image behaviour were
reproduced locally; one status-code sentence was corrected. MIGRATION's archive paths and import API
match the code, the restoration dry run works with one catalog-dependent test failure, and two
inaccurate restoration steps were corrected. No broken Markdown links were found. Two docs were
edited (DEPLOYMENT.md, MIGRATION.md); nothing else in the repo was changed.

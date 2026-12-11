# Admin journey - every admin screen exercised end-to-end

Date: 2026-12-11 (run at 02:12 UTC)
Result: **8/8 screens PASS, 50/50 checks passed** against an isolated local instance.

This is a browser-driven walkthrough of the Aether 6.0 administration area in Chromium:
Overview, Users, Catalog, Reports, Flags, Audit log, Backup, and an authorization spot
check with an ordinary account. It was run against a throwaway instance on port 15103,
never against the hosted server on port 15101.

Automation: `tools/admin-journey.mjs` (Playwright). Raw evidence:
`.aether-6.0/admin-journey/report.json` (JSON), `.aether-6.0/admin-journey/shots/*.png`
(screenshots) and `.aether-6.0/admin-journey-run.log` (console output).

## Environment

| Item | Value |
| --- | --- |
| OS | Windows (win32) |
| Node | v24.14.1 |
| Playwright | 1.65.2, Chromium headless |
| Aether | 6.0.0, `AETHER_DEPLOYMENT=hosted` |
| Server | own instance on `http://localhost:15103`, userdata `.aether-6.0/admin-userdata` |
| Accounts | `admin@example.test` (bootstrapped admin), `user@example.test` (ordinary) |

The admin role is bootstrapped because `AETHER_ADMIN_EMAIL=admin@example.test` matches the
registered address; the bootstrap is recorded once in `system/admin-bootstrap.json`.

## Exact commands

Server (PowerShell, backgrounded; output goes to `.aether-6.0/admin-server.log`):

```powershell
$env:PORT='15103'; $env:AETHER_DEPLOYMENT='hosted'; $env:USERS_DIR='.aether-6.0/admin-userdata'; $env:AETHER_ADMIN_EMAIL='admin@example.test'; node server.js *> .aether-6.0/admin-server.log
```

Journey against that server (the `--users-dir` lets the tool recompute the backup checksum on disk):

```powershell
node tools/admin-journey.mjs --base=http://localhost:15103 --users-dir=.aether-6.0/admin-userdata
```

Self-contained check (starts its own server on a random port with a temporary userdata
directory, cleans up afterwards) - also run, also PASS:

```powershell
node tools/admin-journey.mjs
```

Stop the server:

```powershell
$conn = Get-NetTCPConnection -LocalPort 15103 -State Listen; Stop-Process -Id $conn.OwningProcess -Force
```

Optional environment overrides and their defaults:

| Variable | Default |
| --- | --- |
| `AETHER_ADMIN_EMAIL` | `admin@example.test` |
| `AETHER_ADMIN_PASSWORD` | `Admin-audit-123!` |
| `AETHER_USER_EMAIL` | `user@example.test` |
| `AETHER_USER_PASSWORD` | `User-audit-123!` |

`tools/admin-journey.mjs` also accepts `--headed` and `--keep`; run it only against a
disposable instance, because it creates accounts, a catalog override, a report, toggles a
flag and creates a backup.

## Per-screen results

| # | Screen | Result | Checks | What was verified | Evidence |
| --- | --- | --- | --- | --- | --- |
| 1 | Overview | PASS | 6/6 | Stats render (Accounts, Profiles, Profile storage, Active sessions, Open reports, Uptime); accounts=2; catalog total=246 with availability counts; maintenance off | `shots/01-overview.png` |
| 2 | Users | PASS | 7/7 | Both accounts listed; second account registered through the UI; API search `?q=` returns exactly one; promoted the ordinary user to admin, verified in the API and after a page reload, then demoted back to user | `shots/02-users.png` |
| 3 | Catalog | PASS | 8/8 | Filtered to `slope`; quarantined with a reason; `/api/games` hid it and `/api/games/slope` returned 404; override recorded; Restore removed the quarantine and `/api/games` listed it again | `shots/03-catalog-quarantined.png` |
| 4 | Reports | PASS | 3/3 | Ordinary user submitted a broken-game report through the API (201, id=1); admin saw it in the queue, resolved it; API status `resolved`, resolution `Reviewed` | `shots/04-reports.png` |
| 5 | Flags | PASS | 9/9 | Toggled `maintenance` on: ordinary user got the 503 maintenance page, `/api/games` returned 503, admin API stayed available. Toggled off: shell returned 200 and `/api/games` recovered; flag restored to `false` | `shots/05-maintenance-page.png`, `shots/06-flags.png` |
| 6 | Backup | PASS | 6/6 | Created a snapshot from the UI; manifest has name/createdAt/files/bytes/sha256; recomputed SHA-256 from the files on disk matched; files=10, bytes=5911; restore is only documented, never executed | `shots/07-backup.png` |
| 7 | Audit log | PASS | 6/6 | Entries found for `admin.roles_changed`, `admin.catalog_changed`, `admin.flags_changed`, `admin.report_resolved`, `admin.backup_created`; table renders 18 rows | `shots/08-audit.png` |
| 8 | Authorization | PASS | 5/5 | Ordinary user gets 403 on `GET /api/admin/overview` and on `PATCH /api/admin/flags`; admin menu hidden and `#admin` shows "Not available"; admin sees the menu | `shots/09-authorization.png` |

## Findings

1. **Users screen has no search control** (minor UI gap).
   The admin users API supports `?q=`, but the Users tab renders only the table, so an
   operator cannot filter accounts from the UI.
   Repro: sign in as admin, open `#admin` -> Users. No input is rendered; only the
   `limit=50` list. The journey verified search through `/api/admin/users?q=user@example.test`.

2. **Catalog filter only sees the first 120 entries** (minor UI limitation).
   `public/app.js` renders `data.items.slice(0, 120)` and filters those rows client-side,
   so 126 of the 246 entries cannot be found with the filter box.
   Repro: open `#admin` -> Catalog. The footer says "Showing 120 of 246"; type the name of
   an entry outside that slice - no row appears. Server-side `?q=` on `/api/admin/catalog`
   does search the whole catalog.

3. **Password confirmation is skipped for ten minutes after sign-in** (behaviour, not a defect).
   `requireReauth` compares against `session.reauthAt`, which is set to the session creation
   time, so a fresh sign-in already counts as reauthenticated. The confirmation dialog could
   not be exercised in this run without waiting ten minutes; the tool accepts and confirms
   the dialog if it appears.
   Repro: sign in as admin, immediately open Users -> "Make admin". The role changes with no
   password prompt.

## Caveats

- **Backups do not include the audit log.** The snapshot contains `profiles/`, `accounts/`
  and `system/*.json` (10 files in this run); `system/audit.jsonl` and the mail outbox are
  not copied. The manifest lists `includes: ['profiles','system','accounts']`, and the
  audit trail survives only in the live userdata directory. Backups also contain account
  credentials and active sessions (`system/sessions.json`), as the manifest note warns -
  keep them private.
- **Restore was not run.** Only the manifest shape and checksum were verified, matching
  `tools/restore-backup.mjs`. That CLI reads the backup from `$USERS_DIR/backups` (or
  `./userdata`), so it needs `USERS_DIR` set when the server used a custom userdata
  directory. There is no download endpoint for backups; they stay in `userdata/backups`.
- **`/api/games` is cached for 60 seconds** (`Cache-Control: public, max-age=60`), so the
  journey reads it with `cache: 'no-store'` to see quarantine changes immediately.
- **Maintenance navigation needs a document load.** A hash-only `goto` to the same
  `/#home` URL does not hit the server, so the journey navigates to `/` to observe the 503.
- **Console errors were all deliberate:** the 404 for the quarantined game, the 503s during
  maintenance and the 403s from the authorization checks. No unexpected console errors or
  page errors appeared.
- The run exercises one Chromium session per account at desktop width; mobile layouts and
  other browsers are covered by `tools/browser-check.mjs`, not by this journey.
- The maintenance test temporarily makes the instance unavailable to non-admins; it is
  restored before the run continues, and the final `flags.json` is
  `{"maintenance":false,"registrations":true,"browser":true,"party":false}`.

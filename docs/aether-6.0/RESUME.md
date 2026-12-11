# Resume point — 2026-12-11

Paused mid-mirror. Nothing is half-written that breaks on reload: copies only count
once their `manifest.json` exists, and anything empty was pruned.

## Where things stand

- Catalog: **2,602 entries** (2,561 games, 41 apps), all launchable.
- Local copies: **1,869** on disk (21.7 GB, 37,970 files) — the catalog marks these
  `local` at startup and the player prefers them.
- Proxied: **733** entries, of which **484 are `velara`** whose host is currently
  unreachable.
- `aether/local/games` is **git-ignored**; it exists only on this machine and must be
  re-pulled anywhere else.
- Code is committed and pushed (`0b7d076`). Working tree was clean at pause.

## The one blocker

`velara.cc` (152.53.83.13) refuses TCP on 80 and 443 and drops ICMP. It worked
earlier in the day — 484 velara games were pulled successfully — so this is the host
going down or firewalling us, **not** concurrency and not missing files. A 10.7 s
`UND_ERR_CONNECT_TIMEOUT` on every attempt is the signature.

Confirmed from a second stack (curl) and a third (Windows TCP probe), so it is not a
Node quirk.

## To check first thing

```powershell
curl.exe -sS -o NUL -w "%{http_code}`n" --max-time 12 https://velara.cc/
```

- **Any HTTP code** → host is back. Run the velara retry below.
- **`000`** → still down. Leave it; those 484 stay proxied, which is a working state.
  Consider dropping velara from `tools/import-portals.mjs` sources so a fresh import
  does not re-add entries that cannot be mirrored.

## Retry (only if the host responds)

```powershell
node tools/mirror-games.mjs --concurrency=3 --sources=velara
node tools/prune-empty-mirrors.mjs
node tools/fix-mirror-paths.mjs
node tools/repair-mirror-failures.mjs
```

Then restart the server so the catalog rescans the mirror:

```powershell
$env:PORT='15101'; $env:AETHER_DEPLOYMENT='hosted'
$env:USERS_DIR='C:\Users\brady\Projects\Aether\.aether-6.0\verify-userdata'
$env:AETHER_ADMIN_EMAIL='verify@example.test'; node server.js
```

## Verify before calling it done

`node .aether-6.0/local-play.mjs <id>` — sign-in is handled; it reports whether a
frame loads and a canvas appears. Known-good samples: `race-survival-arena-king-c91928`,
`gun-spin-8b05ed`, `pokemon-black-2-b45936`. Aim for a fresh spread across
DuckMath, CalcSolver, selenite, truffled and gn-math, not just those three.

Regressions to watch for: `Sign in to continue` inside the frame (auth ordering),
`text/html` MIME errors (missing-file fallthrough), CSP refusals (headers).

## Deploy

Payloads are not in git. On the host:

```bash
cd ~/aether && git pull && sudo /opt/aether/update.sh
node tools/mirror-games.mjs --concurrency=5 --sources=DuckMath,CalcSolver,selenite,truffled,gn-math
node tools/prune-empty-mirrors.mjs && node tools/fix-mirror-paths.mjs
```

Restart the service afterwards so the catalog rescans.

## Housekeeping

- Background job possibly still running: `fix-mirror-paths` then
  `repair-mirror-failures` (PID 26500). Both are idempotent and safe to let finish or
  re-run.
- Local test server may be running on 15101 (PID 32456); stop with
  `Stop-Process -Id 32456 -Force` if it lingers.
- `.aether-6.0/` holds probe scripts, logs (`mirror.log`) and the before-merge catalog
  backup. It is git-ignored.

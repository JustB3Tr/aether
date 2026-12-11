# Resume point — 2026-12-11 (afternoon)

## Where things stand

- Catalog: **2,602 entries**, all launchable.
- Local copies: **1,922** on disk; catalog marks them `local`, and every local title
  also offers **"Use the proxy instead"** so a partial copy is not a dead end.
- Proxied: **680**, of which **484 are `velara`** and the rest are entries whose
  upstream copy is itself incomplete.
- Verification: random sample of 15 across all five reachable sources → **12 loaded**
  (canvas/title). The three misses are shells whose JS 404s upstream, and they now
  have the proxy fallback.
- `aether/local/games` is git-ignored. Code is committed and pushed (`ed27e5c`).

## The blocker: velara.cc is flapping

It serves a fast burst (~50 games), then drops TCP for tens of minutes. Signature:
`UND_ERR_CONNECT_TIMEOUT`, ports 80 and 443 both dead, ICMP dropped. It is the host,
not concurrency and not missing files.

`tools/mirror-flaky-host.mjs` exists for exactly this: it waits for the host, pulls a
burst, prunes the timeouts, and stops when a round gains nothing.

```powershell
node tools/mirror-flaky-host.mjs --source=velara --rounds=20 --concurrency=2
```

That is running/waiting now. Let it continue; repeat it later if it exits early. When
the remaining velara ids are exhausted:

```powershell
node tools/prune-empty-mirrors.mjs
node tools/fix-mirror-paths.mjs
node tools/repair-mirror-failures.mjs
```

## Local server

```powershell
$env:PORT='15101'; $env:AETHER_DEPLOYMENT='hosted'
$env:USERS_DIR='C:\Users\brady\Projects\Aether\.aether-6.0\verify-userdata'
$env:AETHER_ADMIN_EMAIL='verify@example.test'; node server.js
```

Restart it after any mirror run so the catalog rescans.

Verify with `node .aether-6.0/local-play.mjs <id>` (handles sign-in) and the random
spread with `node .aether-6.0/sample-verify.mjs`. Known-good: `race-survival-arena-king-c91928`,
`gun-spin-8b05ed`, `pokemon-black-2-b45936`.

## Deploy

Payloads are not in git:

```bash
cd ~/aether && git pull && sudo /opt/aether/update.sh
node tools/mirror-games.mjs --concurrency=5 --sources=DuckMath,CalcSolver,selenite,truffled,gn-math
node tools/mirror-flaky-host.mjs --source=velara --concurrency=2
node tools/prune-empty-mirrors.mjs && node tools/fix-mirror-paths.mjs
```

Restart the service afterwards.

## Notes

- Unity payloads are resolved by basename on the server and sought at several
  candidate paths by the crawler, because builds compose paths by concatenation.
- Nothing is half-written in a breaking way: a copy counts only once its manifest
  exists, and empties are pruned out of the served set.

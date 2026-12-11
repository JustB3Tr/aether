# Resume point — 2026-12-11

## State

- Catalog: **2,171 entries** (2,130 games, 41 apps), all launchable.
- Local copies: **1,922** (88%), served from disk and preferred by the player.
- Proxied: **249** — entries whose upstream copy is partial, or publishers that only
  work through the proxy. Every local title also offers **"Use the proxy instead"**.
- `velara` was dropped as a source: the host serves a short burst then refuses
  connections for tens of minutes. Its 53 already-mirrored games stay; the 431
  unmapped ones were removed (`tools/drop-source.mjs`) and it is out of
  `tools/import-portals.mjs` and the mirror defaults.
- Verification: random 15-game sample across all five sources → **12 loaded**; the
  three misses are shells whose JS 404s upstream and they carry the proxy fallback.
- Code committed and pushed. `aether/local/games` is git-ignored.

## Local server

```powershell
$env:PORT='15101'; $env:AETHER_DEPLOYMENT='hosted'
$env:USERS_DIR='C:\Users\brady\Projects\Aether\.aether-6.0\verify-userdata'
$env:AETHER_ADMIN_EMAIL='verify@example.test'; node server.js
```

Restart after any mirror run so the catalog rescans.

Check: `node .aether-6.0/sample-verify.mjs` (random spread) or
`node .aether-6.0/local-play.mjs <id>`. Known-good: `race-survival-arena-king-c91928`,
`gun-spin-8b05ed`, `pokemon-black-2-b45936`.

## Refreshing the catalog

```powershell
node tools/import-portals.mjs
node tools/merge-catalog.mjs <entry files>
node tools/mirror-games.mjs --concurrency=5
node tools/prune-empty-mirrors.mjs && node tools/fix-mirror-paths.mjs
```

Optional: `node tools/mirror-flaky-host.mjs --source=velara` still works if that host
is ever wanted back.

## Deploy

The VM runs the image from GHCR; payloads are not in the image and are mirrored on the
host into `/opt/aether/local-games`, mounted read-only at
`/app/aether/local/games` in the container.

```bash
cd ~/aether-src && git pull
docker run --rm -v /home/brady/aether-src:/repo -v /opt/aether/local-games:/out \
  -w /repo node:22-alpine node tools/mirror-games.mjs --out=/out --concurrency=3
docker run --rm -v /home/brady/aether-src:/repo -v /opt/aether/local-games:/out \
  -w /repo node:22-alpine node tools/prune-empty-mirrors.mjs --root=/out
sudo docker compose -f /opt/aether/docker-compose.yml restart aether
```

The restart is required: the catalog scans the directory only at boot.

Deployed 2026-12-11: 1,865 games served locally on the live host.

## Homepage, covers, and proxy smoke checks

- Homepage and soundboard release: `257a57d`. The public homepage, client module
  and constellation asset returned 200 after the VM update. Licensed audio
  returned 401 without a session.
- The cover pass changed 69 game entries: 45 original placeholders now use
  source artwork, and 24 unavailable URLs were replaced. The game and source
  links are unchanged. All 69 replacement URLs were served through Aether's
  artwork endpoint during local verification. The rest of the cover failures
  were mostly missing Selenite assets without a verified replacement.
- `node tools/proxy-smoke.mjs` runs against a throwaway loopback instance. It
  checks Bare v3 and plays the open-source 2048 edition with Ultraviolet,
  Scramjet/Libcurl, Scramjet/Epoxy and Rammerhead. This is an engine-level
  check, not a promise that every publisher site is compatible.
- A Fern engine was not bundled. The public Fern Node shell that was inspected
  documents that it lacks the matching Scramjet worker and transport; the
  similarly named `fern-proxy/fern-proxy` is a SQL proxy, not a browser engine.

## Notes

- Unity payloads are resolved by basename server-side and sought at several candidate
  paths by the crawler, because builds compose paths by concatenation.
- A copy counts only once its manifest exists; empties are pruned out of the served set.

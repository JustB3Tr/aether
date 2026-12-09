# Aether 6.0 baseline audit

Recorded 2026-12-08 before any 6.0 edit. Everything here is a first-pass observation of the
5.5.2 tree, not a claim about the 6.0 result.

## Repository facts

| Fact | Value |
| --- | --- |
| Repository | https://github.com/JustB3Tr/aether |
| Working tree | `C:\Users\brady\Projects\Aether` |
| Baseline branch | `main` |
| Baseline commit | `d13efe8c7a5b8e9c5b2dfff77ea47b5e342a7b26` |
| Baseline version | `5.5.2` (`package.json`), README "Aether 5.5.2" |
| Working tree state | clean (no uncommitted work) |
| Development branch | `aether-6.0` created from the baseline commit |
| Runtime | Node.js v24.14.1, npm 11.11.0 (Windows) |
| Docker | CLI 29.8.0 present; daemon not running in this session (no image build evidence yet) |

## Install, check and test commands (reproducible)

```powershell
npm ci
node --check server.js
node --check public/app.js
node --test public/arcade/tests/*.test.mjs public/tests/*.test.mjs
python tools/test-updater.py
```

Baseline results, actually observed:

- `node --check server.js` and `node --check public/app.js`: pass (no output).
- JavaScript suite: **70 tests, 70 pass, 0 fail** (arcade rules/catalog, launcher, viewer).
- Updater suite: **30 tests, OK**.
- `npm ci`: 193 packages installed; the postinstall patch reports Rammerhead TLS verification
  enforced and the Wisp per-host limiter present.

## Route inventory (5.5.2 shell)

Hash routes in `public/app.js` `PAGE_META`: `#home`, `#games`, `#apps`, `#focus`,
`#multiplayer` (Party), `#proxies` (Browser), `#profile`, `#settings`. Additional surfaces:
shared game/browser viewer, launch/recovery states, command palette, More menu, native
upload/download/confirm paths, standalone and embedded Originals (`/arcade/index.html`),
`/tools/index.html`, `/proxy-viewer`, Party room directory and joined room.

Server routes observed in `server.js`: `/health`, `/aether-config.js`, `/proxy-viewer`,
`/aether-proxy-config.js`, `/api/games`, `/api/artwork`, `/api/user`, `/api/save`,
`/api/save-batch`, `/api/load/:key`, `/api/save/:key` (DELETE), `/api/saves-by-game`,
`/api/saves-by-game/:host` (DELETE), `/api/user` (DELETE), `/api/import`, `/api/rooms`,
Party `/ws`, and the proxy stack (`/uv/`, `/bare/`, `/baremux/`, `/epoxy/`, `/epoxy-v3/`,
`/scramjet/`, `/controller/`, `/utils/`, `/libcurl/`, `/wisp/`, Rammerhead routes,
`/scramjet-sw.js`, `/rammerhead.js`).

## Storage keys and state owners (5.5.2)

- Server profiles: `userdata/<uuid>.json`, schema `version: 2`, `saves` object, 8 MiB profile /
  2 MiB save limits, atomic writes, per-profile lock. Profile access is a bearer UUID cookie
  (`aether_session` signed cookie plus `gp_uid`), not an authenticated account.
- Client local storage: `aether_settings`, `aether_v5_settings`, `aether_v5_active_profile`,
  `aether_v5_profile_<uuid>`, `aether_v5_profile_offline_pending`, `aether_v5_legacy_owner`,
  `aether_favorites`, `aether_recents`, `aether_focus_notes`, `aether_todos`, `aether_v5_timer`,
  `aether_v5_party_name`, `aether_v54_routes`, `aether_v5_arcade_owner_<game>`,
  `aether_v5_arcade_<uuid>_<game>`, `aether.arcade.<game>`, `aether.tools.<tool>`.
- Session storage: `aether_catalog_v5`.
- Third-party games and apps keep their own storage on their own origins; only Originals use
  the Aether save bridge.

## Catalog

`data/games.json`: 231 games + 44 apps (275 records). Launch modes: 26 local, 161 proxy,
43 direct, 1 rammer. Sources include Aether Originals (26), Poki (94), CrazyGames (12),
official creator/publisher sites, js13kGames entries and others. The inherited source audit
records HTTP 200 page reachability only, explicitly not playability or embedding permission.

## Known baseline gaps carried into 6.0

1. No account authentication; profile UUID cookies are bearer capabilities.
2. A public HTTP/WebSocket proxy is mounted on the same server.
3. Remote game compatibility is unverified; a reachable page is not a playable game.
4. Legacy local artwork has unrecorded provenance.
5. No admin area, no per-user authorization on profile reads beyond the cookie.
6. Focus / Originals / tools exist and are part of the 5.5.2 product; 6.0 archives them per the
   Gigaprompt while preserving their source.

## Evidence

Baseline screenshots for all eight routes at desktop (1440x900) and mobile (390x844):
`.aether-6.0/shots/baseline/` (local, git-ignored). Server baseline logs:
`.aether-6.0/server-baseline.*.log`.

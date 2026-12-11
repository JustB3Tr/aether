# Catalog data audit

Read-only structural and semantic audit of `data/games.json` against what the server
(`server/catalog.js`, `server/app.js`) and client (`public/app.js`) actually consume.
No catalog data, app code, or existing docs were modified.

## Command

```powershell
node tools/catalog-data-audit.mjs
```

Optional flags: `--dns` (resolve every launch/source/previous host), `--no-server`
(skip the running-server probe), `--server=<url>` (default `http://127.0.0.1:15101`),
`--json` (machine-readable findings). The tool exits `1` only when a high-severity
finding exists; medium/low/info findings are advisory. `node --check tools/catalog-data-audit.mjs`
passes.

## Counts

| Measure | Value |
| --- | --- |
| Entries | **246** (205 games, 41 apps) |
| Availability, no proxy (`catalog.js`) | link-only **192**, direct-embed-unverified **54**, quarantined **0** |
| Availability, proxy available | proxy **246** |
| Artwork status | local **118**, remote **128**, monogram **0** |
| Running server `127.0.0.1:15101` | 246 entries (205/41), availability proxy 246, digest `b3238bec552bafcb` |
| DNS (`--dns`) | 135 unique hosts checked, **0 unresolved** |
| `docs/aether-6.0/game-matrix.csv` | 1,346 rows, 275 unique ids (246 current + **29 stale**) |
| `docs/aether-6.0/playability-sweep.csv` | 246 rows, 246 unique ids, all current |

The running server's id set, names, kinds, totals and id digest match the local data
exactly. Its availability is all `proxy` because that instance has the browser proxy
installed; the 192/54 split is what `catalog.js` derives with `proxyAvailable: false`.
No entries are quarantined.

## Findings

No **high**-severity findings. 60 medium, 222 low, 85 info (per-entry counts; the
table groups identical findings).

| id | field | problem | severity |
| --- | --- | --- | --- |
| `youtube-d9331a`, `discord-77c07c`, … (+28) | `id` | 30 app entries have no explicit `id`; the server derives `slug-name + sha256(name/url)` at runtime, so saved favorites/recents and admin overrides orphan if a name or URL changes. 11 other apps do have explicit ids. | medium |
| `agar-io` | `httpStatus` | Page returned HTTP 403 but the entry stays available; nothing quarantines or flags it. | medium |
| `aether-railrush` … `aether-tool-numbers` (29 ids) | `game_id` | `game-matrix.csv` still has one row per archived Aether Originals id that no longer exists in `data/games.json`. | medium |
| `kirka-io`, `lurkers-io`, … (+23) | `httpStatus` | `checkedAt` is recorded but `httpStatus` is missing for 25 entries, so `verified.pageReachable` stays `null`. | low |
| `run-3`, `bloons-td`, … (+52) | `logoSource` | 54 bundled local SVG covers have no recorded provenance. | low |
| `youtube-d9331a`, … (+29) | `tags` | 30 apps have no tags. | low |
| `youtube-d9331a`, … (+29) | `access` | 30 apps have no access note. | low |
| `youtube-d9331a`, … (+26) | `description` | 27 apps have no description; the client's search index then contains the literal string `undefined` for them. | low |
| `youtube-d9331a`, … (+26) | `launch` | 27 apps have no launch hint (they fall through to link-only without a proxy). | low |
| `youtube-d9331a`, … (+26) | `source` | 27 apps have no source label, so cards render an empty publisher line. | low |
| `crazygames`, `poki` | `tags` | Duplicate tag inside the entry: `["portal","portal"]`. | low |
| `app-piskel`, `app-kleki` | `frameBlocked` | Legacy 5.x metadata; the 6.0 launcher never reads `frameBlocked`. | info |
| `youtube-d9331a`, … (+29) | `sourceUrl` | 30 apps have no `sourceUrl`; `directLink` falls back to `url`. | info |
| `venge-io-official`, `deadshot-io`, … (+31) | `checkedAt`/`httpStatus` | 35 entries have no reachability check at all (8 games + 27 apps). | info |
| 18 entries | `tags` | Multi-word tags (`no signup`, `battle royale`, `pixel art`, …) mix with the mostly single-token convention. | info |

Stale matrix ids: `aether-railrush`, `aether-ricochet`, `aether-skybound`,
`aether-driftline`, `aether-pulsearena`, `aether-breach`, `aether-overdrive`,
`aether-drift`, `aether-stack`, `aether-snake`, `aether-merge`, `aether-breakout`,
`aether-mines`, `aether-memory`, `aether-tictactoe`, `aether-connect4`,
`aether-reaction`, `aether-scramble`, `aether-typerush`, `aether-slide`,
`aether-simon`, `aether-dodge`, `aether-lights`, `aether-sudoku`, `aether-color`,
`aether-orbit`, `aether-tool-deck`, `aether-tool-sketch`, `aether-tool-numbers`.

## Verified clean

- 246 unique runtime ids, no duplicate names (case-insensitive), no duplicate URLs
  (exact or normalized), no duplicate artwork.
- Every `url`, `sourceUrl` and `previousUrl` parses as `http(s)`, with no whitespace,
  credentials, localhost or private-IP targets; all 135 hosts resolve.
- Every category/tag is a trimmed string; no category or tag case/normalization
  collisions; all `devices`, `launch`, `httpStatus` and `featured` values have valid types.
- All 118 local artwork paths exist with exact filename case, are real SVGs, and every
  file in `public/assets/catalog` is referenced.
- Every catalog id appears in both CSVs; the sweep has no stale ids.
- The running server serves exactly the local id set (246) with matching names/kinds.

## Recommended fixes

1. **Give the 30 remaining apps explicit `id`, `tags`, `description`, `source` and
   `access`** in `data/games.json` (the other 11 apps already have them). Stable ids
   protect favorites, recents and admin overrides.
2. **Refresh or prune `docs/aether-6.0/game-matrix.csv`** so the 29 archived Aether
   Originals rows disappear, or restore those entries to `games.json` marked
   unavailable, matching the "nothing is deleted" comment in `server/catalog.js`.
3. **Complete reachability provenance**: record `httpStatus` for the 25 entries that
   only have `checkedAt`, and re-check the 35 entries with neither.
4. **Decide what to do about `agar-io`**: it returned 403 yet is presented as available;
   quarantine it, mark it unavailable with a reason, or record a working launch URL.
5. **Record `logoSource` for the 54 bundled SVGs** (legacy v4 asset, original site, or
   "original Aether artwork").
6. **Clean tags**: remove the duplicated `portal` tag on `crazygames`/`poki`, and pick one
   convention for multi-word tags (for example `no-signup` instead of `no signup`).
7. **Drop `frameBlocked` from 6.0 data** (or document it as inert) since the 6.0 launcher
   does not consume it.

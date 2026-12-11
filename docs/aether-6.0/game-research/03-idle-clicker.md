# 03 — Idle / Clicker / Incremental Games

Research date: 2026-12-10
Catalog checked: `data/games.json` (246 entries). Existing Idle-category titles were excluded, including Cookie Clicker, Clicker Heroes, Idle Ants, Idle Mining Empire, Tiny Fishing, A Dark Room, Universal Paperclips, Kittens Game, Trimps, Antimatter Dimensions, Candy Box and Candy Box 2.
Verification: every URL below was fetched directly on 2026-12-10 and returned HTTP 200. Web search was unavailable in this environment (HTTP 402), so verification was by direct fetch of each game page. Frame-header checks (`X-Frame-Options` / CSP `frame-ancestors`) were run on each host where noted.

Legend: **Direct embed** = no `X-Frame-Options` or frame-ancestors CSP was observed on the response; this is evidence, not a guarantee, because a site can still frame-bust in JavaScript. **Proxy through Aether** = the site blocks framing or sits behind bot protection.

## Candidates

| Name | URL | Category | Kind | Description | Launch method | Risk notes | Status |
|---|---|---|---|---|---|---|---|
| Bitburner | https://bitburner-official.github.io/ | Idle / Incremental | game | Hacking-themed incremental where you write JavaScript to automate server breaches, upgrades and resets. | Direct embed (no frame headers observed) | Open-source; no account; saves locally in the browser plus file export. Desktop/keyboard-first with a dense code UI that is poor on phones. GitHub Pages host is stable, but updates depend on the project. | 200 OK |
| Evolve | https://pmotschmann.github.io/Evolve/ | Idle / Incremental | game | Civilization-building incremental: gather resources, research technology and evolve a species through repeated resets. | Direct embed (no frame headers observed) | No account; local save plus export. Very dense desktop UI and long session times. GitHub Pages host. | 200 OK |
| Progress Quest | https://progressquest.com/play/ | Idle | game | Satirical zero-player RPG that auto-fights, loots and levels a character while you watch. | Direct embed (no frame headers observed) | No login for single-player; accounts are optional and only for online realms. Very old 2001-era UI, desktop-oriented. Save persistence depends on browser storage; the downloadable client is the durable option. | 200 OK |
| Particle Clicker | https://particle-clicker.web.cern.ch/ | Clicker | game | CERN-made physics clicker: click a detector, earn data, hire staff and unlock research. | Direct embed (no frame headers observed) | No account; local save. AngularJS-era build, desktop or mobile landscape only, and it can be slow on low-end devices. CERN host is stable but the project is not actively maintained. | 200 OK |
| Idle Loops | https://stopsign.github.io/idleLoops/ | Idle / Incremental | game | Time-loop RPG where you plan actions, optimize each run and unlock permanent skills. | Direct embed (no frame headers observed) | No account; local save only, so clearing site data loses progress. Complex desktop-first UI from a small community project on GitHub Pages. | 200 OK |
| Synergism | https://synergism.cc/ | Idle / Incremental | game | Deep prestige-stacking incremental with multiple resource layers, challenges and long-term progression. | Direct embed (no frame headers observed); proxy fallback if Cloudflare challenges | Cloudflare bot protection may challenge proxied loads. No account; local save plus export/import file. Desktop-oriented with very long progression. | 200 OK |
| Idle Breakout | https://www.coolmathgames.com/0-idle-breakout | Idle / Clicker | game | Brick-breaker idle: buy and upgrade balls that auto-bounce and clear bricks for you. | Proxy through Aether (Cloudflare host; direct framing is not reliable) | Coolmath ads. No login needed to play, but XP/leaderboard features may require an account. Local progress can be lost if site data is cleared. Coolmath indicates the game is computer-only. | 200 OK |
| Realm Grinder | https://www.kongregate.com/games/DivineGames/realm-grinder | Idle / Clicker | game | Fantasy kingdom clicker with factions, spells, trophies and reincarnation prestige. | Proxy through Aether (`X-Frame-Options: SAMEORIGIN`) | Kongregate ad wrapper. Playable as a guest, but login is pushed for cloud saves and points. Older, heavy UI with limited mobile support. In-game save export is available. | 200 OK |
| Kiwi Clicker | https://poki.com/en/g/kiwi-clicker | Clicker | game | Tap to harvest kiwis, upgrade your operation and deliver bags to grow a kiwi business. | Proxy through Aether (Poki CSP `frame-ancestors` blocks direct embedding) | Poki ads and bot protection; no login. Mobile, tablet and desktop. Local save only, so progress does not follow you between devices. | 200 OK |
| Idle Startup Tycoon | https://poki.com/en/g/idle-startup-tycoon | Idle | game | Run a cartoon startup: hire staff, upgrade office rooms and tap to boost cash flow. | Proxy through Aether (Poki CSP `frame-ancestors`) | Poki ads; no login; mobile, tablet and desktop; local save only. | 200 OK |
| Idle Lumber Inc | https://poki.com/en/g/idle-lumber-inc | Idle | game | Manage a lumber mill: cut trees, process wood and sell products to expand. | Proxy through Aether (Poki CSP `frame-ancestors`) | Poki ads; no login; mobile, tablet and desktop; local save only. Same theme as existing Idle Mining Empire but a different game. | 200 OK |
| Spacebar Clicker | https://poki.com/en/g/spacebar-clicker | Clicker | game | Press the spacebar to earn points and buy upgrades that multiply each press. | Proxy through Aether (Poki CSP `frame-ancestors`) | Poki ads; no login; local save only. Keyboard-centric, so mobile play is awkward even though Poki supports mobile. | 200 OK |

## Top 3 picks

1. **Bitburner** (https://bitburner-official.github.io/) — The strongest catalog entry: a deep, open-source incremental with a programming twist that separates it from every existing Idle title in `games.json`. No account, exportable local saves, a stable GitHub Pages host and no frame restrictions for direct embedding. Main trade-off is desktop-only play.
2. **Evolve** (https://pmotschmann.github.io/Evolve/) — Best long-form retention of the set: a civilization incremental with layered research, prestige and hundreds of hours of progression. No login, local save plus export, and a clean direct-embed response. Desktop-oriented UI is the main limitation.
3. **Kiwi Clicker** (https://poki.com/en/g/kiwi-clicker) — Best low-friction, mobile-friendly pick: clear tap-and-upgrade loop, no account, and a stable Poki host that works on phone, tablet and desktop. Shallow compared with Bitburner/Evolve, and progress is local-only, but it is the most accessible entry point for casual players.

Honorable mentions: **Idle Breakout** (familiar, very popular, no login) and **Synergism** (excellent for hardcore incremental fans, but Cloudflare and a steep learning curve).

Count: 12 candidates
Top picks: Bitburner, Evolve, Kiwi Clicker

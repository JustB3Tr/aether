# Platformer Research (Beat 07)

- **Beat:** PLATFORMERS (2D/3D, precision and casual)
- **Date:** 2026-12-10
- **Catalog cross-check:** every entry in `data/games.json` was reviewed first. Existing platformers (OvO, Fancy Pants, Red Ball 4, Level Devil, Swingo, Blumgi Slime, Short Life, Dreadhead Parkour, Stickman Climb 2, Biolab Disaster, The Way of the Dodo, Triska the Ninja Cat) were excluded, as were existing Run 3 and Poki/Coolmath titles.
- **URL verification:** every candidate URL below was fetched during research and returned **HTTP 200**. No login, payment or download is required for any of them.

## Candidates

| Name | URL | Category | Kind | Description | Launch method | Risk notes | URL status |
|---|---|---|---|---|---|---|---|
| Celeste Classic | https://www.lexaloffle.com/bbs/?tid=2145 | Platformer | game | The four-day PICO-8 precursor to Celeste: dash, climb and air-jump through hard single-screen levels. | Direct (Lexaloffle's PICO-8 web player) | Cart explicitly disallows external embedding, so it must be played on Lexaloffle. Keyboard only, no mobile controls, needs canvas/WebAudio. No account required. | 200 OK |
| Prince of Persia | https://princejs.com/ | Platformer | game | HTML5/JavaScript reimplementation of the MS-DOS cinematic platformer: sword fights, traps and a one-hour time limit. | Direct (static Phaser site) | Fan reimplementation, not an official release. Single-developer host, keyboard only, no touch controls. No ads or login. | 200 OK |
| Vex 3 | https://www.y8.com/games/vex_3 | Platformer | game | Stickman parkour through trap-filled levels with checkpoints, secret paths and tight timing. | Proxy through Aether | Y8 ads and cookie banner; HTML5; mobile/touchscreen supported; no login needed to play. 37.9M plays. | 200 OK |
| Vex 5 | https://www.y8.com/games/vex_5 | Platformer | game | Newer Vex campaign with tighter traps, moving hazards and more precise jumps. | Proxy through Aether | Same Y8 ad/cookie overhead; HTML5; mobile supported; no login needed. 1M plays. | 200 OK |
| Geometry Dash Online | https://www.crazygames.com/game/geometry-dash-online | Platformer | game | One-button rhythm platformer: jump and steer through spike-filled levels synced to music. | Proxy through Aether | Scratch fan remake (by Griffpatch), not the RobTop original. CrazyGames ads and bot checks; no login. Touch controls on mobile. | 200 OK |
| Getting Over It | https://www.crazygames.com/game/getting-over-it | Platformer | game | Hammer-and-pot physics climb up a punishing mountain where one slip can undo all progress. | Proxy through Aether | Scratch fan remake hosted in an external iframe; mouse-driven, desktop recommended. CrazyGames ads; no login. | 200 OK |
| Doodle Jump | https://www.crazygames.com/game/doodle-jump | Platformer | game | Official endless vertical jumper: bounce upward, grab power-ups and dodge aliens and black holes. | Proxy through Aether | Externally hosted iframe; browser version is desktop-only. CrazyGames ads; no login. | 200 OK |
| Run 2 | https://www.coolmathgames.com/0-run-2 | Platformer | game | Run and skate through 3D tunnels, flip gravity off walls and collect orbs across 62 levels. | Proxy through Aether | Desktop-only (Coolmath blocks the game on phones). Ads; a Coolmath account is only needed to save XP, not to play. | 200 OK |
| Only Up | https://www.y8.com/games/only_up | Platformer | game | 3D vertical climbing challenge where a single misstep can drop you back down the course. | Proxy through Aether | 3D WebGL; desktop controls (no mobile tag). Unofficial clone of the commercial Only Up!, so expect rough edges. Y8 ads; no login. 1.4M plays. | 200 OK |
| Jump King | https://www.y8.com/games/jump_king | Platformer | game | Pixel-art precision jumper dodging arrows, birds and cars, with local two-player. | Proxy through Aether | Y8 ads; HTML5; mobile/touchscreen supported; local 2-player. No login. 999K plays. | 200 OK |
| Give Up | https://www.y8.com/games/give_up | Platformer | game | Deliberately brutal stickman platformer across trap-filled floors. | Proxy through Aether | Flash game run through Ruffle, so it is the least future-proof pick; desktop-only and mildly bloody. Y8 ads; no login. | 200 OK |

## Top 3 picks

1. **Celeste Classic** - The strongest pure platforming in the list, made by the original Celeste team. It needs no ads, no proxy and no account; Lexaloffle's PICO-8 player is a stable, reputable host. Main caveat: keyboard only, and the cart cannot be embedded elsewhere.
2. **Prince of Persia** - A full classic platformer with swordfighting, traps and a time limit, running as a clean Phaser site with no ads or login. It is a fan reimplementation rather than an official release, but the URL is stable and the game is immediately playable.
3. **Vex 3** - The best mainstream portal platformer of the batch: polished HTML5 stickman parkour with checkpoints, 37.9M plays and mobile/touchscreen support. Y8's ads and cookie banner are the only meaningful friction.

Count: 11 candidates. Top picks: Celeste Classic, Prince of Persia, Vex 3.

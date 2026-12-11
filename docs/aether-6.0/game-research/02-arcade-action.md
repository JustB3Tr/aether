# Arcade / Action Games - Research Beat 02

Checked against `data/games.json` (246 existing entries: 205 games + 41 apps): none of the candidates below duplicate an existing name or URL. Every URL was fetched on 2026-12-10 with web fetch, and HTTP status plus frame headers were re-checked with a direct HTTP request.

Legend: **Kind** - `game` = single game, `app` = collection/tool. **Launch** - `proxy` = load through Aether's proxy; `direct` = no `X-Frame-Options` and no CSP `frame-ancestors` restriction, so an iframe embed is technically allowed (proxy remains a fallback).

## Candidates

| # | Name | URL | Category | Kind | Description | Launch | Risk notes | Status |
|---|------|-----|----------|------|-------------|--------|------------|--------|
| 1 | Canabalt | https://adamatomic.com/canabalt/ | Arcade (endless runner) | game | One-button rooftop sprint: leap across gaps as the city scrolls faster. | proxy | No login or ads. `X-Frame-Options: SAMEORIGIN`, so proxy only. Click/Space/tap; mobile-friendly. Developer-hosted (redirects from `www.adamatomic.com`). | 200 OK |
| 2 | QWOP | https://foddy.net/legacy/Athletics.html | Arcade (skill) | game | Flail a ragdoll sprinter's limbs with four keys and try to finish the 100 m dash. | direct | No login or ads; no frame restrictions. Keyboard-only (Q/W/O/P), so desktop in practice; mobile not playable. Classic URL `https://www.foddy.net/Athletics.html` redirects here. | 200 OK |
| 3 | Jetpack Joyride | https://poki.com/en/g/jetpack-joyride | Arcade (endless runner) | game | Hold to fly a machine-gun jetpack through a lab, dodging lasers and collecting coins. | proxy | Poki CSP limits `frame-ancestors` to `poki.io`/localhost, so proxy only. Free, ad-supported, no account. Mouse/Space or touch; desktop and mobile supported. | 200 OK |
| 4 | Celeste Classic | https://www.lexaloffle.com/bbs/?tid=2145 | Platformer (hardcore) | game | The original PICO-8 Celeste: climb the mountain with wall-jumps and dashes. | proxy | No ads or account. The cart is marked "No License" and its settings disallow embedded playback - the BBS page's "Play at lexaloffle" link must be used; do not mirror the cart. Keyboard/gamepad; not mobile-friendly. | 200 OK |
| 5 | Fruit Ninja | https://poki.com/en/g/fruit-ninja | Arcade | game | Swipe to slice flying fruit, chain combos and avoid bombs. | proxy | Poki CSP restricts framing, proxy only. Ad-supported, no account. Mouse/touch; desktop and mobile. | 200 OK |
| 6 | Slice Master | https://poki.com/en/g/slice-master | Arcade | game | Click to spin a flying knife, slice targets and stick the landing for score multipliers. | proxy | Poki CSP, proxy only. Ad-supported, no account. One-click/tap control; mobile-friendly. | 200 OK |
| 7 | Snake | https://playsnake.org/ | Arcade (retro) | game | The classic snake: eat, grow and avoid your own tail across three speeds. | proxy | `X-Frame-Options: SAMEORIGIN`, proxy only. No ads or account. Arrow keys; mobile support limited (keyboard-centric). Neave Interactive game. | 200 OK |
| 8 | Splix.io | https://splix.io/ | Arcade (multiplayer territory) | game | Claim land by looping around the map and cutting off other players before they cut you. | direct | No frame restrictions. No account needed; ads and an optional subscription. Real-time multiplayer over WebSockets - direct launch recommended. Keyboard; mobile app exists but browser play is desktop-first. | 200 OK |
| 9 | SkiFree.js | https://basicallydan.github.io/skifree.js/ | Arcade (retro) | game | Ski downhill, dodge trees and rocks, and try to outrun the yeti. | direct | Static GitHub Pages, no frame restrictions, no ads or account. Keyboard; desktop-first. Fan remake of the classic SkiFree. | 200 OK |
| 10 | Iron Snout | https://poki.com/en/g/iron-snout | Action (brawler) | game | A pig brawler: punch, kick and dodge waves of armed wolves. | proxy | Poki CSP, proxy only. Ad-supported, no account. Arrow keys; phone/tablet listed but keyboard is the real control. Local 2-player mode. | 200 OK |
| 11 | Wormate.io | https://wormate.io/ | Arcade (multiplayer snake) | game | Grow a candy-eating worm, cut off rivals and climb the leaderboard. | direct | No frame restrictions; direct recommended for real-time multiplayer. Guest play ("Play as guest"); login optional; ad-supported with in-game purchases. Mouse/touch. The page showed an asset-download warning in a headless fetch - verify in a real browser before adding. | 200 OK |
| 12 | Gladihoppers | https://poki.com/en/g/gladihoppers | Action (fighting) | game | Ragdoll gladiator duels with spears, shields and arena combat. | proxy | Poki CSP, proxy only. Ad-supported, no account. Keyboard/touch; mobile supported. | 200 OK |

## Top 3 picks

1. **Canabalt** - the cleanest addition: a landmark one-button arcade runner on the developer's own stable site, with no ads, no account and no login wall. It works with mouse, keyboard or tap, and the only caveat is `SAMEORIGIN`, so it needs the proxy.
2. **Jetpack Joyride** - the most polished mass-appeal action game in the list. A Halfbrick classic with instant controls, touch + keyboard support and a huge built-in audience; Poki's CSP means proxy only, which the catalog already does for dozens of Poki titles.
3. **Splix.io** - the best direct-launch option: no frame restrictions, no account, active multiplayer servers and a simple territory-control loop that retains players. Direct embedding also avoids proxy overhead for a real-time WebSocket game.

Also checked and not shortlisted: `https://poki.com/en/g/gunspin`, `https://poki.com/en/g/tomb-of-the-mask`, `https://poki.com/en/g/helix-jump` and `https://poki.com/en/g/johnny-trigger` (404); `https://www.foddy.net/GIRP.html` (200 but only offers a Windows download); `https://evowars.io/` (200 but serves an "HTML5 not supported" fallback); `https://www.thewayoftheninja.org/n.html` (200 but landing page only, no game embed); `https://doodles.google/doodle/doodle-champion-island-games-begin/` (200 but a Doodle blog post - the actual game is not on the page); `https://dos.zone/doom-dec-1993/`, `https://dos.zone/jazz-jackrabbit/` and `https://dos.zone/raptor-call-of-the-shadows/` (200 but the js-dos flow presents an "Install" step and the hosted copy's licensing could not be confirmed - excluded under the no-install/no-ROM rule). Alternate Poki action titles `https://poki.com/en/g/bacon-may-die` and `https://poki.com/en/g/cave-blast` also returned 200 and are viable backups.

Count: 12 candidates tabled (all 12 returned HTTP 200)
Top picks: Canabalt, Jetpack Joyride, Splix.io

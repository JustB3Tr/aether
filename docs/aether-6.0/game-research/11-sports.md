# Sports Games Research (Beat 11)

- **Repo:** Aether (`C:\Users\brady\Projects\Aether`)
- **Date:** 2026-12-10
- **Beat:** sports games (soccer, basketball, golf, pool, bowling, skate, tennis)
- **Dedupe:** checked against all 246 entries in `data/games.json` (25 already in Sports). None of the candidates below duplicate a catalog entry.
- **Exclusions applied:** no login/account walls, no paid access, no downloads, no ROMs, no adult content.
- **Verification:** every URL was fetched and returned HTTP 200 on 2026-12-10 (page title and meta description read from the live page). Framing headers were also checked to choose the launch method.

## Candidates

| # | Name | URL | Category | Kind | Description | Launch method | Risk notes | Status |
|---|------|-----|----------|------|-------------|---------------|------------|--------|
| 1 | Tennis Masters | https://poki.com/en/g/tennis-masters | Sports | game | Cartoon tennis matches with simple controls; smash and outscore your opponent. | Proxy through Aether (Poki; catalog convention for all 93 Poki entries) | Poki = Cloudflare/bot protection, ad wrapper; no login; touch + keyboard, mobile-friendly; 2-player modes may be local only. | 200 OK |
| 2 | Bowling Champion | https://poki.com/en/g/bowling-champion | Sports | game | Arcade 10-pin bowling: aim, roll, and chase a strike. | Proxy through Aether (Poki) | Cloudflare/ads; no login; mouse/touch; simple physics so it proxies well; no multiplayer dependency. | 200 OK |
| 3 | Pool | https://poki.com/en/g/pool | Sports | game | Top-down pool puzzle: pocket every ball using guided aim and bank shots. | Proxy through Aether (Poki) | Cloudflare/ads; no login; touch-friendly; single-player, so no real-time networking risk. | 200 OK |
| 4 | Free Skate | https://poki.com/en/g/free-skate | Sports | game | Arcade skateboarding: cruise levels, collect coins, dodge obstacles, land stunts. | Proxy through Aether (Poki) | Cloudflare/ads; no login; mobile controls supported; WebGL rendering may be heavy under proxy on low-end devices. | 200 OK |
| 5 | Skateboard Hero | https://poki.com/en/g/skateboard-hero | Sports | game | Fast arcade skating: hit ramps and pull kickflips and nose grabs for points. | Proxy through Aether (Poki) | Cloudflare/ads; no login; touch + keyboard; single-player, proxy-safe; WebGL. | 200 OK |
| 6 | Sunshine Golf | https://poki.com/en/g/sunshine-golf | Sports | game | Bright casual golf across sunny courses; club selection and shot power. | Proxy through Aether (Poki) | Cloudflare/ads; no login; mouse/touch; single-player; physics may be frame-rate sensitive under proxy. | 200 OK |
| 7 | Golfparty.io | https://poki.com/en/g/golfparty-io | Sports | game | Multiplayer mini-golf race across obstacle-filled low-poly courses. | Proxy through Aether (Poki) | Real-time WebSocket multiplayer can degrade through a proxy (matchmaking/latency); Cloudflare/ads; no login; mobile OK. | 200 OK |
| 8 | Basketball Legends 2020 | https://poki.com/en/g/basketball-legends-2020 | Sports | game | Big-headed 2-on-2 basketball with dunks and special moves. | Proxy through Aether (Poki) | Cloudflare/ads; no login; local 2-player keyboard support; WebGL; proxy adds latency in fast matches. | 200 OK |
| 9 | Soccer 5 | https://poki.com/en/g/soccer-5 | Sports | game | Five-a-side arcade soccer: pass, tackle, and finish quick matches. | Proxy through Aether (Poki) | Cloudflare/ads; no login; touch + keyboard; WebGL; single-player vs AI, some 2-player local. | 200 OK |
| 10 | Air Hockey Championship Deluxe | https://poki.com/en/g/air-hockey-championship-deluxe | Sports | game | Fast air-hockey duels on colorful tables; defend your goal and slam the puck. | Proxy through Aether (Poki) | Cloudflare/ads; no login; mouse/touch; local 2-player; physics latency under proxy is the main risk. | 200 OK |
| 11 | Basketball GM | https://basketball-gm.com/ | Sports | game | Single-player basketball management sim: build a roster and grow a dynasty in the browser. | Direct embed (no X-Frame-Options or CSP frame-ancestors on the site) | No login, saves in browser localStorage; desktop-oriented UI is poor on mobile; no ads wrapper; long-session management sim rather than quick arcade play. | 200 OK |
| 12 | 8 Ball Billiards Classic | https://www.crazygames.com/game/8-ball-billiards-classic | Sports | game | Classic 8-ball pool vs AI or a second player on the same device. | Proxy through Aether (CrazyGames; catalog convention for all 12 CrazyGames entries) | `X-Frame-Options: SAMEORIGIN` blocks direct embedding; Cloudflare + ad interstitials; no login; mobile supported; 1-2 local players. | 200 OK |

## Top 3 Picks

1. **Bowling Champion** (https://poki.com/en/g/bowling-champion) - The catalog has zero bowling games, so this fills a clean genre gap. It is single-player with no networking dependency, uses simple mouse/touch input, and should survive proxying far better than multiplayer titles. Classic Bowling (https://poki.com/en/g/classic-bowling, also 200 OK) is a verified alternate if a more realistic sim is preferred.
2. **Skateboard Hero** (https://poki.com/en/g/skateboard-hero) - Skate is another empty genre in the catalog. It is a single-player arcade game with touch and keyboard support and no matchmaking, making it a low-risk proxy candidate. Free Skate (also 200 OK) is the alternate if a more exploration-style skate game is wanted.
3. **Tennis Masters** (https://poki.com/en/g/tennis-masters) - The catalog only covers table tennis (Table Tennis World Tour), not tennis itself. This is a polished, mobile-friendly single-player-first title with local multiplayer potential, and its low networking needs suit proxying.

Wildcard: **Basketball GM** (https://basketball-gm.com/) is the only candidate that can be directly embedded and the only deep management sim; it is worth adding for genre breadth despite its desktop-only UI.

---

count: 12
top picks: Bowling Champion, Skateboard Hero, Tennis Masters

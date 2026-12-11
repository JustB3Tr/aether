# .IO / Multiplayer Browser Games

Research beat: free multiplayer .io-style games playable with no install and no account. All candidates were cross-checked against `data/games.json` (246 existing entries) and none duplicate it. Every URL was fetched during this research; status notes below reflect that check on 2026-12-10.

Status legend:
- **200** - direct HTTP request returned 200 OK.
- **Browser-load** - page content loaded through the fetch tool, but a direct non-browser request returns 403 (Cloudflare/bot protection). Alive in a browser, risky through a proxy.

Launch notes: "Direct embed candidate" means no `X-Frame-Options` or frame-ancestors CSP was observed on the response; that is evidence, not a guarantee, since a site can still frame-bust in JavaScript. "Proxy through Aether" is the safe default when bot protection or unverified headers are involved.

## Candidates

| # | Name | URL | Category | Kind | Description | Launch | Status | Risk notes |
|---|------|-----|----------|------|-------------|--------|--------|------------|
| 1 | Splix.io | https://splix.io/ | Territory | game | Capture and defend territory against dozens of players in a fast multiplayer land-grab. | Direct embed candidate; proxy fallback | 200 | No bot wall observed. Arrow-key controls are desktop-first (a mobile app exists). Ads; optional Patreon perks. Open source. |
| 2 | Surviv.io | https://surviv.io/ | Battle Royale / Shooter | game | 2D battle royale: loot weapons and be the last survivor on the island. | Direct embed candidate; proxy fallback | 200 | Ad-block detection prompt; account is optional (quests/pass only). Mobile supported in landscape. Relaunched under Kongregate. |
| 3 | Zombs.io | https://zombs.io/ | Tower Defense / Survival | game | Build a base, mine resources and defend your gold stash from zombie waves with other players. | Direct embed candidate; proxy fallback | 200 | WASD + mouse, desktop-first. Old codebase but many live servers; population varies by time of day. |
| 4 | Suroi.io | https://suroi.io/ | Battle Royale / Shooter | game | Open-source 2D battle royale with squads, weekly events and no account required. | Direct embed candidate; proxy fallback | 200 | WebGL required (warns without graphics acceleration). Community-run; no account system observed. |
| 5 | Territorial.io | https://territorial.io/ | Strategy | game | Conquer territory in real-time strategy matches ranging from 1v1 duels to battle royale and zombies. | Proxy through Aether | 200 | Cloudflare Turnstile captcha gates the lobby and may block proxied traffic. Touch support; account optional. |
| 6 | OpenFront.io | https://openfront.io/ | Strategy | game | Lead a nation in a multiplayer world-conquest battle royale; open source. | Proxy through Aether | Browser-load (403 to direct requests) | Cloudflare bot protection. Mobile supported per site metadata. No account needed to play. |
| 7 | Generals.io | https://generals.io/ | Strategy | game | Fast turn-based strategy: protect your general while capturing enemy generals on a tile map. | Direct embed candidate; proxy fallback | 200 | Ads; account optional. Lightweight and mobile-web friendly. |
| 8 | Deeeep.io | https://deeeep.io/ | Survival / Evolution | game | Evolve from a small fish into apex ocean creatures in a multiplayer underwater food chain. | Proxy through Aether | Browser-load (403 to direct requests) | Cloudflare challenge on direct requests. Google ads; login optional. |
| 9 | Wormate.io | https://wormate.io/ | Snake / Arcade | game | Grow a candy-eating worm, cut off rivals and climb the leaderboard. | Direct embed candidate; proxy fallback | 200 | Guest play supported. Ads and an in-game coin store; mobile friendly (official iOS/Android apps). |
| 10 | Starve.io | https://starve.io/ | Survival / Crafting | game | Survive a harsh multiplayer wilderness by gathering, crafting and building bases. | Direct embed candidate; proxy fallback | 200 | Desktop-first WASD controls. Shareable character link; no login needed. Cross-promos for other games. |
| 11 | JKLM.fun | https://jklm.fun/ | Party | app | Browser party platform (BombParty and more) for multiplayer word games with no account. | Direct embed candidate; proxy fallback | 200 | JavaScript-only shell (content needs a browser). Typing games favour desktop. Room codes; no account needed. |
| 12 | Gartic.io | https://gartic.io/ | Drawing / Party | game | Draw and guess with friends in multiplayer rooms; quick play with just a nickname. | Proxy through Aether | Browser-load (403 to direct requests) | Bot protection on direct requests. Nickname quick play; account optional. Ads. |

## Top 3 Picks

1. **Surviv.io** - The strongest catalog entry: a well-known battle royale, free with no account requirement, mobile-friendly, and backed by a stable host (Kongregate). It returned a clean 200 and covers shooter/BR, a genre the .io catalog only partially has.
2. **Splix.io** - Open source, long-running, no login, and no bot wall observed, which makes it the most proxy-friendly multiplayer pick here. Simple territory gameplay gives broad appeal and a distinct genre.
3. **Zombs.io** - A classic, stable .io game with many live servers, no account needed and a clean 200 response. Tower-defense/survival adds genre variety beyond the usual shooters and snakes.

Honorable mentions: **Territorial.io** and **OpenFront.io** are excellent strategy games with big audiences, but their Cloudflare challenges make them riskier through a proxy and they should be added with a "try another engine" fallback note.

count: 12
top picks: Surviv.io, Splix.io, Zombs.io

# Strategy / Tower Defense / RTS game research

Beat: strategy, tower defense and RTS browser games that need no install and no account.

## Catalog baseline

`data/games.json` was read first. It currently holds **205 game entries plus 11 apps** (216 catalog items total) - the brief's "246 entries" did not match what was measured on this copy. Existing strategy-category titles already in the catalog: Bloons TD, War of Sticks, Raft Wars, Raft Wars Multiplayer, The Evolution of Trust, Voidcall, Coup Ahoo, Brewing Disaster, Ashes of Ulthar. None of the candidates below duplicate an existing entry by name or URL.

## Verification method

Web search was unavailable in this session (HTTP 402 from the search provider), so every URL below was verified directly with the web fetch tool. All twelve returned **HTTP 200** and real game content. Candidate URLs that returned 404 or redirected to a homepage were dropped, including `crazygames.com/game/state-io`, `poki.com/en/g/tower-defense`, `poki.com/en/g/territory-war`, `crazygames.com/game/openfront` and `play.freeciv.org` (transport error).

## Candidates

| Name | URL | Category | Kind | Description | Launch | URL status | Risk notes |
|---|---|---|---|---|---|---|---|
| Kingdom Rush | https://www.crazygames.com/game/kingdom-rush | Tower Defense | game | Classic castle defense: build/upgrade four tower types to stop orcs, trolls and wizards. | Proxy (Aether) | 200 OK | Runs on Ruffle (Flash emulation), which can be fragile through a proxy; ad-supported portal; desktop + mobile. No account. |
| Cursed Treasure 2 | https://www.crazygames.com/game/cursed-treasure-2 | Tower Defense | game | Defend your gems with Den, Crypt and Temple towers across 21+ levels and bosses. | Proxy (Aether) | 200 OK | Native HTML5; ads; portal cookies/ads may break under proxy; desktop + mobile. No account. |
| Endless Siege | https://www.crazygames.com/game/endless-siege | Tower Defense | game | Survive endless waves by placing and upgrading four turret types; a new map every day. | Proxy (Aether) | 200 OK | HTML5; portrait layout; ads; desktop + mobile. No account. |
| Tower Swap | https://www.crazygames.com/game/tower-swap | Tower Defense (match-3 hybrid) | game | Merge match-3 resources into towers and walls to stop dragons from reaching your castle. | Proxy (Aether) | 200 OK | HTML5; an account is optional and only needed for clans/avatars; ads; desktop + mobile. |
| Runespire: Idle Tower Defense | https://www.crazygames.com/game/runespire-idle-tower-defense | Tower Defense (idle/roguelite) | game | An idle wizard tower auto-fights while you pick spell cards and stack elemental reactions. | Proxy (Aether) | 200 OK | HTML5; idle progression may rely on local saves; ads; desktop + mobile. No account. |
| Stick War | https://www.crazygames.com/game/stick-war | RTS / Strategy | game | Command stick-figure armies, mine and train units, and destroy the enemy statue across a campaign. | Proxy (Aether) | 200 OK | Ruffle Flash emulation; CrazyGames lists it as desktop-only; ads. No account. |
| Age of War | https://www.crazygames.com/game/age-of-war | Strategy / Base Defense | game | Evolve from the Stone Age to the future while defending your base and destroying the enemy's. | Proxy (Aether) | 200 OK | Ruffle-based legacy title; ads; desktop + mobile. No account. |
| Hex Empire | https://www.crazygames.com/game/hex-empire | Turn-Based Strategy | game | Conquer a hex map as one of four nations, managing armies, morale and many maps. | Proxy (Aether) | 200 OK | Ruffle Flash emulation; desktop-only per CrazyGames; ads. No account. |
| Conquest.io | https://www.crazygames.com/game/conquest-io | RTS / Grand Strategy | game | Pick a real nation and conquer the world map in real time against AI, or replay historical campaigns. | Proxy (Aether) | 200 OK | HTML5; single-player (low server risk); ads; desktop + mobile; autosaves. No account. |
| Territorial.io | https://territorial.io/ | RTS | game | Real-time map conquest in teams, battle royale, 1v1 and zombie modes, or alone against bots. | Direct | 200 OK | Cloudflare Turnstile at lobby entry plus an in-game captcha; account optional (Gold/clans), guest play with a name; multiplayer servers; ads. |
| Generals.io | https://generals.io/ | RTS | game | Fast multiplayer tile conquest: protect your general, expand your army, capture enemy generals. | Direct | 200 OK | Multiplayer servers; landing page shows no login form (display name only); ads; proxy compatibility uncertain. |
| OpenFront | https://openfront.io/ | RTS / Battle Royale | game | Multiplayer battle-royale conquest of a world map: expand your nation and eliminate rivals. | Direct | 200 OK | Marked ALPHA; multiplayer servers/regions; ads; mobile supported per site metadata; WebSocket multiplayer can fail under a proxy. |

## Top 3 picks

1. **Kingdom Rush** - the genre benchmark and the strongest tower-defense brand here. The CrazyGames page is stable, the game is polished, and it works on desktop and mobile. Main caution is the Ruffle runtime; if it loads, it is the best pure TD experience in the list.
2. **Cursed Treasure 2** - the most reliable native-HTML5 tower defense pick: no account, 21+ levels, mobile support, and a well-known developer (IriySoft). It avoids the Flash-emulation risk that Kingdom Rush and the older titles carry.
3. **Conquest.io** - the best no-account RTS candidate. It is real-time grand strategy against AI, runs on HTML5, supports mobile, autosaves, and avoids the multiplayer-server and captcha risks of the io games while still giving a genuine map-conquest experience.

Runner-up: Endless Siege for a lightweight, session-friendly TD.

Count: 12 candidates
Top picks: Kingdom Rush, Cursed Treasure 2, Conquest.io

# 19 - Indie Hidden Gems (itch.io HTML5)

Beat: hidden gems on itch.io and similar indie hosts - free HTML5 browser games with no download and no account.
Checked against every entry in `data/games.json` (205 entries at research time; the brief said 246, so the file may have changed since). No candidate below duplicates the catalog.
Verification date: 2026-12-10. Web search was unavailable (HTTP 402), so every candidate was verified by fetching the game page and its embedded game iframe directly.

All 11 candidates are free to play in the browser, need no account, and have no adult content. Every URL below returned **HTTP 200** on 2026-12-10.

## Candidates

| Name | URL | Category | Kind | Description | Launch method | Risk notes |
| --- | --- | --- | --- | --- | --- | --- |
| Dragonsweeper | https://danielben.itch.io/dragonsweeper | Puzzle | game | Minesweeper-meets-dungeon roguelike: read monster-power clues and clear the board. | Proxy page; direct embed allowed | Pure HTML5, instant load, mouse/touch friendly. Runs are luck-heavy by design. No login. itch widget `3245484` exists (200). Game iframe 200, no X-Frame-Options. |
| Six Cats Under | https://teambeanloop.itch.io/six-cats-under | Puzzle | game | Point-and-click ghost story: rescue six cats from a dead grandma's apartment. | Proxy page; direct embed allowed | Unity WebGL - slower first load; desktop recommended, mobile unreliable; mouse only. ~30 min. itch widget `646263` exists (200). Game iframe 200, no X-Frame-Options. |
| purrgatory | https://nivrad00.itch.io/purrgatory | Adventure | game | Slice-of-death visual novel: chat with cats and ghosts in the afterlife. | Proxy page; direct embed allowed | Text-heavy, long-form visual novel; mouse/keyboard. Free (optional donation). itch widget `1116350` exists (200). Game iframe 200, no X-Frame-Options. |
| Celeste Classic | https://maddymakesgamesinc.itch.io/celesteclassic | Platformer | game | The four-day PICO-8 demake of Celeste: tight jumps up a mountain. | Proxy page; direct embed allowed | PICO-8 keyboard controls (arrows, X, C) - no touch controls, not mobile friendly. Very small and fast. itch widget `31318` exists (200). Game iframe 200, no X-Frame-Options. |
| We Become What We Behold | https://ncase.itch.io/wbwwb | Adventure | game | Five-minute media-cycle fable: photograph weirdos until the news turns everyone on each other. | Proxy page; direct embed allowed | Mouse only, ~5 min, cartoon violence/dark humor (content note). Code/assets are CC0. itch widget `92115` exists (200). Game iframe 200, no X-Frame-Options. |
| PolyTrack | https://kodub.itch.io/polytrack | Racing | game | Low-poly TrackMania-style time trials with loops, jumps and a track editor. | Proxy page; direct embed allowed | 3D WebGL, heavier load; keyboard or touch. Multiplayer needs live servers that may fail through a proxy. Free browser play (optional donation). itch widget `1829893` exists (200). Game iframe 200, no X-Frame-Options. |
| Taiyaki Fabulous Museum of Fish | https://objetdiscret.itch.io/tai-fab-museum | Puzzle | game | Nonogram exploration adventure set in a fishy museum. | Proxy page; direct embed allowed | Grid-puzzle UI; mouse/touch. No login. itch widget `2967213` exists (200). Game iframe 200, no X-Frame-Options. |
| Peggy's Post | https://digitarium.itch.io/peggys-post | Simulation | game | Cozy package-sorting sim: read addresses and route parcels. | Proxy page; direct embed allowed | Game iframe path contains a space and apostrophe (`/Peggy's Post/`) - quote or encode it if embedding directly. Mouse-driven. itch widget `2048296` exists (200). Game iframe 200, no X-Frame-Options. |
| Serenitrove | https://alfredncy.itch.io/serenitrove | Adventure | game | Dig, upgrade, expand, then dig deeper in a cozy mining loop. | Proxy page; direct embed allowed | Clicker/mining loop; mouse/keyboard. No login. itch widget `3441741` exists (200). Game iframe 200, no X-Frame-Options. |
| Tamaweb | https://samandev.itch.io/tamaweb | Simulation | game | Tamagotchi-style virtual pet you feed, clean and raise in the browser. | Proxy page; direct embed allowed | Marked "in development"; touch friendly. Pet progress likely stored in browser storage, so a proxy must persist localStorage. itch widget `2547622` exists (200). Game iframe 200, no X-Frame-Options. |
| The Temple of No | https://crowscrowscrows.itch.io/the-temple-of-no | Adventure | game | Comedy Twine adventure where your choices mock the idea of choices. | Proxy page; direct embed allowed | Text-only, click to advance, very short. No login. itch widget `72357` exists (200). Game iframe 200, no X-Frame-Options. |

## Launch notes

- **Proxy through Aether** is the stable route for all 11: the itch.io game page is the canonical URL and survives developer re-uploads. itch.io served all pages normally (no bot challenge, no login wall) to direct fetches.
- **Direct embed is technically allowed.** Each game is served from `html-classic.itch.zone` with no `X-Frame-Options` and no CSP `frame-ancestors`, so an iframe can load the game directly. Verified iframe URLs (all HTTP 200):
  - Dragonsweeper: `https://html-classic.itch.zone/html/12786123/index.html`
  - Six Cats Under: `https://html-classic.itch.zone/html/2267583/index.html`
  - purrgatory: `https://html-classic.itch.zone/html/16644765/index.html`
  - Celeste Classic: `https://html-classic.itch.zone/html/235259/Celeste/index.html`
  - We Become What We Behold: `https://html-classic.itch.zone/html/300364/index.html`
  - PolyTrack: `https://html-classic.itch.zone/html/19260993/index.html`
  - Taiyaki Fabulous Museum of Fish: `https://html-classic.itch.zone/html/11640194/index.html`
  - Peggy's Post: `https://html-classic.itch.zone/html/16457052/Peggy's%20Post/index.html`
  - Serenitrove: `https://html-classic.itch.zone/html/19817933/index.html`
  - Tamaweb: `https://html-classic.itch.zone/html/17623133-2604897/index.html`
  - The Temple of No: `https://html-classic.itch.zone/html/18397496/the-temple-of-no-universal/index.html`
- These iframe paths are tied to a specific upload and can change when a developer updates the game; the itch page URL does not. Prefer the proxy unless a native embed is wanted.
- itch.io also exposes an official widget embed for each game (`https://itch.io/embed/<game_id>`), verified 200 for all 11; the widget is a store card, not the playable game.

## Top 3 picks

1. **Dragonsweeper** - The best gem-to-risk ratio: 4.9/5 from 2,255 ratings, pure HTML5 that loads instantly, works with mouse or touch, and is endlessly replayable. It is a genuinely novel Minesweeper roguelike rather than a remaster of something familiar.
2. **Six Cats Under** - 4.8/5 from 7,740 ratings and a complete, polished ~30-minute point-and-click with strong art, humor and puzzles. The only caveat is the Unity WebGL build (heavier load, desktop-first), but it is the most crowd-pleasing title in the batch.
3. **purrgatory** - 4.9/5 from 1,710 ratings; a long-form comedic visual novel that fills a genre the Aether catalog barely covers. Lightweight HTML5, no login, and plenty of content per session.

Honorable mentions: **Celeste Classic** (iconic, tiny, but keyboard-only) and **We Become What We Behold** (9,129 ratings, five minutes, CC0).

Count: 11 candidates.
Top picks: Dragonsweeper, Six Cats Under, purrgatory.

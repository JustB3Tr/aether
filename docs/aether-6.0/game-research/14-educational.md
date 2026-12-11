# Educational / Learning Games Research

Beat: educational games (math, geography, typing, code, science, language) that are actually fun. Scope: free browser play, no install or account required. Cross-checked against `data/games.json` (246 entries) so nothing below duplicates the catalog - existing entries such as GeoGuessr, Wordle, Typing Club, Monkeytype, Lichess, Khan Academy, Duolingo, Desmos and GeoGebra are already covered.

Verification: every URL was fetched on 2026-12-10 and returned HTTP 200. Frame-embedding headers (`X-Frame-Options` / CSP `frame-ancestors`) were checked to decide between proxy and direct embed.

## Candidates

| # | Name | URL | Category | Kind | Description | Launch method | URL status | Risk notes |
|---|------|-----|----------|------|-------------|---------------|------------|------------|
| 1 | World Geography Games | https://www.world-geography-games.com/ | Educational (Geography) | Game | Clickable map quizzes for continents, countries, capitals and physical geography. | Proxy through Aether (no frame-blocking headers; direct embed also possible) | HTTP 200 | Ad-supported (Playwire); no login; touch-friendly maps; many language editions. |
| 2 | Worldle | https://worldle.teuteuf.fr/ | Educational (Geography) | Game | Guess the country from its silhouette using distance, direction and proximity clues. | Proxy through Aether (no frame-blocking headers) | HTTP 200 | Daily puzzle free; archive and saved stats need an account or premium; ads; mobile-friendly. |
| 3 | Nerdle | https://nerdlegame.com/ | Educational (Math) | Game | Wordle-style daily puzzle where you deduce a hidden arithmetic equation. | Proxy through Aether | HTTP 200 | Free daily play, no login prompt on the page; JS app; extra modes may push account features; keypad works on mobile but is desktop-first. |
| 4 | Math Playground | https://www.mathplayground.com/ | Educational (Math) | App | Large collection of free K-6 math, logic and spatial-reasoning games. | Proxy through Aether (`X-Frame-Options: SAMEORIGIN` blocks direct embed) | HTTP 200 | Free games mixed with premium/subscription prompts; ads; account optional; HTML5 mobile support varies per game. |
| 5 | keybr | https://www.keybr.com/ | Educational (Typing) | App | Adaptive typing trainer that unlocks letters as your accuracy improves. | Proxy through Aether | HTTP 200 | Free, no account needed; progress stored locally; physical keyboard strongly recommended (mobile typing is awkward). |
| 6 | Flexbox Froggy | https://flexboxfroggy.com/ | Educational (Code / CSS) | Game | Guide a frog across 24 levels by writing real CSS flexbox rules. | Direct embed or proxy (no frame-blocking headers) | HTTP 200 | No login or ads; static site; typing CSS is desktop-friendly, touch play possible but clumsy. |
| 7 | Grid Garden | https://cssgridgarden.com/ | Educational (Code / CSS) | Game | Grow a carrot garden by solving CSS grid puzzles. | Direct embed or proxy (no frame-blocking headers) | HTTP 200 | No login or ads; static site; same mobile caveat as Flexbox Froggy. |
| 8 | Untrusted | https://alexnisnevich.github.io/untrusted/ | Educational (Code / JS) | Game | Escape a dungeon by editing the JavaScript that runs each level. | Direct embed or proxy (no frame-blocking headers) | HTTP 200 | Free and open source; no login; keyboard-heavy code editor, not mobile-friendly. |
| 9 | Elevator Saga | https://play.elevatorsaga.com/ | Educational (Code / JS) | Game | Program elevator dispatch logic in JavaScript and watch it handle traffic. | Direct embed or proxy (no frame-blocking headers) | HTTP 200 | Free and open source; no login; needs a keyboard for the code editor; desktop only. |
| 10 | PhET Interactive Simulations | https://phet.colorado.edu/en/simulations/ | Educational (Science) | App | Free interactive math and science simulations from the University of Colorado. | Proxy through Aether (`frame-ancestors` restricted) | HTTP 200 | No login; HTML5 sims (legacy Java sims excluded); touch-friendly; stable institutional host. |
| 11 | NASA Space Place Games | https://spaceplace.nasa.gov/menu/play/ | Educational (Science) | App | NASA's free space and Earth-science mini-games for kids. | Proxy through Aether (`X-Frame-Options: SAMEORIGIN`) | HTTP 200 | No login; NASA-hosted; kid-friendly; some game links leave to other NASA/JPL sites. |
| 12 | Free Rice | https://play.freerice.com/ | Educational (Language / Vocab) | Game | Answer vocabulary and trivia questions to donate rice through the UN World Food Programme. | Proxy through Aether (`X-Frame-Options: DENY`; cannot be embedded) | HTTP 200 | No login required to play; account optional for saved totals; sponsored donation model; mobile-friendly. |

## Top 3 picks

1. **Flexbox Froggy** - The best pure learning loop in the set: each of the 24 levels teaches a real CSS concept by making you use it, with instant visual feedback. It needs no account, has no ads, and its static site is easy to proxy or embed. Grid Garden is the natural companion entry.

2. **PhET Interactive Simulations** - The broadest educational coverage per entry: hundreds of free, no-login math and science sims from a reputable university host, covering physics, chemistry, biology, math and earth science. HTML5 sims are touch-friendly and work in a browser without installs.

3. **Worldle** - The most habit-forming geography pick: a daily country-silhouette puzzle with distance and direction clues that genuinely teaches world geography. The daily game is free and needs no account, and it is mobile-friendly; only the archive and saved stats are gated.

**Count:** 12 candidates
**Top picks:** Flexbox Froggy, PhET Interactive Simulations, Worldle

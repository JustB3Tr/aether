# Card / Board / Table Games Research

Research date: 2026-12-10. Catalog checked: `data/games.json` (205 entries in the current file).

**Dedupe note:** the catalog already contains several card/board entries - Chess (chess.com), Lichess, Checkers (247checkers), Tic Tac Toe, Solitaire (solitaired), Chess Grandmaster (Poki), Codenames, Sudoku and Minesweeper. None of the candidates below repeat those names or URLs.

**Verification:** every URL was fetched and returned HTTP 200. Frame-embedding headers were checked with `curl -I`; where `X-Frame-Options: SAMEORIGIN` or a `frame-ancestors 'self'` CSP is present, an iframe embed is not possible and Aether must proxy the page. "Direct" below means opening the site directly (for WebSocket-heavy multiplayer), not an iframe embed.

## Candidates

| # | Name | URL | Category | Kind | Description | Launch method | Risk notes | Status |
|---|------|-----|----------|------|-------------|---------------|------------|--------|
| 1 | World of Card Games | https://worldofcardgames.com/ | Cards | app | Eighteen free card classics (Hearts, Spades, Euchre, Bridge, Rummy, Cribbage, Canasta) with bots, friends or live tables. | Proxy; direct fallback for multiplayer | Guest play with no sign-up; WebSocket tables; ad-supported (subscription only removes ads); account optional; mobile supported. | 200 |
| 2 | Colonist | https://colonist.io/ | Board | game | Free online Settlers-of-Catan-style board game with friends or matchmaking. | Proxy; direct fallback for multiplayer | Account prompts but guest play works; WebSocket real-time play can be flaky through a proxy; separate mobile app; no install on web. | 200 |
| 3 | Lishogi | https://lishogi.org/ | Board | app | Free, ad-free, open-source shogi server - play the computer, friends or random opponents. | Direct recommended (WebSocket); proxy fallback | Explicitly no registration needed; WebSocket; anti-cheat/rate limiting possible; mobile responsive. | 200 |
| 4 | PyChess | https://www.pychess.org/ | Board | app | Open-source chess-variants hub (Crazyhouse, Antichess, King of the Hill, Atomic and more). | Direct recommended (WebSocket); proxy fallback | Anonymous play offered; WebSocket; anti-cheat/bot checks; mobile responsive. | 200 |
| 5 | Hearts (CardGames.io) | https://cardgames.io/hearts/ | Cards | game | Classic trick-taking Hearts against three bots or live tables. | Proxy (X-Frame-Options: SAMEORIGIN) | Ad-supported; cookie consent; multiplayer needs cookies; no account; HTML5 mobile-friendly. | 200 |
| 6 | Yahtzee (CardGames.io) | https://cardgames.io/yahtzee/ | Tabletop | game | Dice-and-scorecard Yahtzee against a bot or multiplayer. | Proxy (X-Frame-Options: SAMEORIGIN) | Ad-supported; no account; multiplayer needs cookies; HTML5 mobile-friendly. | 200 |
| 7 | Mahjongg Solitaire (Arkadium) | https://www.arkadium.com/games/mahjongg-solitaire/ | Mahjong | game | Tile-matching Mahjong solitaire with hints, timer and daily layouts. | Proxy (CSP frame-ancestors 'self') | Sign-in prompts and ad-heavy layout; account optional; mobile supported; no install. | 200 |
| 8 | PlayingCards.io | https://playingcards.io/ | Tabletop | app | Virtual tabletop with preset rooms (Cribbage, Hearts, Go Fish, Crazy Eights, Chess) plus fully custom card rooms. | Proxy | Account optional (needed for saved rooms); join by room code; chat is external; desktop-oriented UI. | 200 |
| 9 | PaperGames.io | https://papergames.io/ | Board | app | Twelve two-player classics (Chess, Checkers, Backgammon, Reversi, Gomoku, Connect 4, Mancala, Gin Rummy) vs robot, friend or matchmaking. | Proxy | Guest play; ads; WebSocket multiplayer; account optional; mobile web. | 200 |
| 10 | COSUMI | https://www.cosumi.net/en/ | Board | game | Free Go against an AI opponent on boards from 5x5 to 19x19, with handicap options. | Proxy or direct | No account and no ads-heavy flow; AI-only (no human multiplayer); dated UI; playable on mobile but cramped. | 200 |
| 11 | 247 Backgammon | https://www.247backgammon.org/ | Board | game | Backgammon against adjustable AI, pass-and-play or online opponents. | Proxy | Ad-heavy; play-money only (site states no winnings - not monetized gambling); no account for solo play; mobile supported. | 200 |
| 12 | Xiangqi.com | https://www.xiangqi.com/ | Board | app | Chinese chess with five AI levels, puzzles, lessons and online games. | Proxy | Sign-in prompts for rated multiplayer; guest vs computer; heavy page; dedicated mobile app offered. | 200 |

## Top 3 picks

1. **World of Card Games** - https://worldofcardgames.com/
   The broadest card coverage in one place (18 classics), explicitly no sign-up for guest play, bots for solo play and live tables for multiplayer. Single-maintainer site but running since 2011 with a public changelog, and it works on phone, tablet and desktop. Best single addition for the "card classics" beat.

2. **Colonist** - https://colonist.io/
   The strongest board-game port found: a full Settlers-of-Catan experience in the browser with a large active player base, no install and guest play. It fills a real gap because the catalog has no Catan-style board game. Use direct launch as a fallback if the proxy interferes with its WebSocket connection.

3. **Lishogi** - https://lishogi.org/
   Shogi is the biggest chess-variant omission in the catalog, and Lishogi is the cleanest way to add it: free, ad-free, open source, no registration, with computer, friend and random-opponent games. It is a lichess-family project, so it is reputable and well maintained.

## Considered but excluded

- **Board Game Arena, Tabletopia, Yucata, Mahjong Soul, Trickster Cards** - account required (and Tabletopia expects a client download).
- **247games.com portal, PlayOK** - both respond, but they duplicate the card/board coverage above with a more dated, ad-heavy experience.
- **Poker/blackjack for money** - out of scope; only free, play-money titles were included (247 Backgammon states it pays no winnings).

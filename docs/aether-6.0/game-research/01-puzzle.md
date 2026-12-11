# Puzzle Games - Research Beat 01

Checked against `data/games.json` (246 existing entries): none of the candidates below duplicate an existing name or URL. Every URL was fetched on 2026-12-10 with web fetch and a direct HTTP request; statuses and frame headers are noted.

Legend: **Kind** - `game` = single game, `app` = multi-puzzle collection/tool. **Launch** - `proxy` = load through Aether's proxy; `direct` = no `X-Frame-Options` and no CSP `frame-ancestors` restriction, so an iframe embed is technically allowed (proxy remains a fallback).

## Candidates

| # | Name | URL | Category | Kind | Description | Launch | Risk notes | Status |
|---|------|-----|----------|------|-------------|--------|------------|--------|
| 1 | The Password Game | https://neal.fun/password-game/ | Puzzle (word/deduction) | game | Pick a password that must survive increasingly absurd rules (chess, eggs, moon phases). | proxy | No login. neal.fun returned 403 to scripted clients (bot protection) while web fetch served the page - verify the proxy path. Mobile-friendly, lightweight DOM game. | 200 via fetch; 403 to bots |
| 2 | Infinite Craft | https://neal.fun/infinite-craft/ | Puzzle (crafting) | game | Combine elements to discover new items, from Fire + Water to absurd pop-culture mashups. | proxy | Same neal.fun bot-protection caveat. No login. Touch-friendly canvas UI; long sessions can grow heavy. | 200 via fetch; 403 to bots |
| 3 | Simon Tatham's Portable Puzzle Collection | https://www.chiark.greenend.org.uk/~sgtatham/puzzles/js/ | Puzzle (logic) | app | 40+ classic logic puzzles (Solo, Net, Galaxies, Tents, Bridges, Pearl...) with generated boards. | direct | No ads, no accounts, static HTML+WASM on a stable academic host. No frame restrictions. Touch works but controls are small on phones; best on desktop/tablet. | 200 OK |
| 4 | BrainBashers | https://www.brainbashers.com/ | Puzzle (logic/word) | app | Long-running collection of daily brain teasers, logic puzzles, sudoku variants and optical illusions. | proxy | No login. `X-Frame-Options: SAMEORIGIN`, so proxy only. Old-school layout; usable on mobile but not fully optimized. | 200 OK |
| 5 | Nonograms.org | https://www.nonograms.org/ | Puzzle (picross) | app | Huge catalogue of black-and-white and colour Japanese nonograms with smart hints and online solving. | proxy | Free play without registration (account only for saving). `SAMEORIGIN`, proxy only. Large grids are awkward on a phone; desktop/tablet best. | 200 OK |
| 6 | Sokoban Online | https://www.sokobanonline.com/ | Puzzle (sokoban) | app | Classic box-pushing Sokoban puzzles plus a built-in level editor. | proxy | No login to play. `X-Frame-Options: DENY` + `frame-ancestors 'self'`, proxy only. Keyboard-centric; mobile support limited. | 200 OK |
| 7 | Jigsaw Planet | https://www.jigsawplanet.com/ | Puzzle (jigsaw) | app | Play or create online jigsaw puzzles from images with adjustable piece counts. | proxy | Account optional, ads present. `SAMEORIGIN`, proxy only. Touch works well on tablets; pieces are tiny on phones. | 200 OK |
| 8 | Puzzle Baron Logic Puzzles | https://logic.puzzlebaron.com/ | Puzzle (logic grid) | app | 25,000+ logic-grid puzzles with clues and an interactive cross-reference grid. | direct | "Never have to register an account to play" per site; optional free account only for records/resume. No frame restrictions. Works on mobile browsers. | 200 OK |
| 9 | Contexto | https://contexto.me/ | Puzzle (word) | game | Guess a secret word; each try is ranked by semantic closeness instead of letters. | proxy | No login. CSP `frame-ancestors 'none'`, proxy only. Mobile-friendly. One puzzle per day per language. | 200 OK |
| 10 | Squaredle | https://squaredle.app/ | Puzzle (word search) | game | Daily word-search grid: swipe adjacent letters to find every hidden word. | direct | Account optional (only for streaks/leaderboard), ads and a consent manager. No frame restrictions. Mobile-friendly swipe controls. | 200 OK |
| 11 | Waffle | https://wafflegame.net/ | Puzzle (word) | game | Wordle-shaped waffle of words; swap letters to solve six words within limited moves. | proxy | Login optional, ads. CSP `frame-ancestors` restricted to its own domains, proxy only. Drag controls work on touch. | 200 OK |
| 12 | Globle | https://globle-game.com/ | Trivia (geography) | game | Guess countries; each guess is coloured by how close it is to the secret country. | direct | No login. No frame restrictions. Mobile-friendly map UI; one puzzle per day. | 200 OK |

## Top 3 picks

1. **Simon Tatham's Portable Puzzle Collection** - the cleanest possible addition: a stable, ad-free academic host, no accounts, no tracking, dozens of replayable logic games, and no frame restrictions. Lowest maintenance and lowest proxy risk of the whole list.
2. **Globle** - a daily geography puzzle that is genuinely different from Wordle (already in the catalog), with no login, no frame restrictions and a simple mobile-friendly map. Strong daily-retention hook.
3. **Waffle** - polished, lightweight daily word puzzle with a large established audience. Login is optional and the only caveat is that it must go through the proxy because of its `frame-ancestors` policy.

Also verified but not shortlisted: `https://semantle.com/` (200 OK) and `https://www.killersudokuonline.com/` (200 OK). Rejected during verification: `setgame.com` (SSL handshake failure), `hexfrvr.com` (DNS not found), `quordle.com` (no response).

Count: 12 candidates tabled (14 URLs verified; 2 hosts rejected)
Top picks: Simon Tatham's Portable Puzzle Collection, Globle, Waffle

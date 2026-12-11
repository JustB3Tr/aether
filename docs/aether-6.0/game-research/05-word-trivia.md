# 05 - Word / Trivia / Daily Games

Research beat: free browser word games, crosswords, anagrams/spelling, and trivia playable with no install or account. Checked 2026-12-10.

Catalog check: `data/games.json` was read first. It contained **205 entries** at read time (the brief said 246), and none of the candidates below duplicate an existing name or URL. The catalog already has **Wordle** (`nytimes.com/games/wordle`) and **GeoGuessr**, so those two were treated as covered and not repeated. Existing entries are links only; a reachable page does not prove proxy gameplay.

All candidates were fetched with the web fetch tool and returned HTTP 200 unless noted. A 200 means the page responded; it does not prove the game starts through the Aether proxy. Default launch is `proxy` because none of these commercial sites was confirmed to allow iframe embedding. Frame headers were spot-checked: NYT, USA TODAY, and FreeRice send `X-Frame-Options: DENY`/`deny`, so direct embed is not an option for them.

## Candidates

| # | Name | URL | Category | Kind | Description | Launch | Status / risk notes |
|---|------|-----|----------|------|-------------|--------|---------------------|
| 1 | Quordle | https://www.merriam-webster.com/games/quordle/ | Word | game | Solve four Wordle boards at once in nine guesses. | proxy | HTTP 200. Merriam-Webster host; ad/consent scripts; daily puzzle needs no login; mobile-friendly. |
| 2 | Octordle | https://octordle.com/ | Word | game | Solve eight five-letter words simultaneously. | proxy | HTTP 200. Independent daily site; ads; no account required. |
| 3 | Waffle | https://wafflegame.net/ | Word | game | Swap letters on a waffle grid to form six crossing words. | proxy | HTTP 200. No login for the daily puzzle; account optional for stats; ads/upsell for archive and premium variants. |
| 4 | Squaredle | https://squaredle.app/ | Word | game | Daily word-search puzzle on a letter grid; swipe to find words. | proxy | HTTP 200. Free daily puzzle; account optional; subscription upsell for archive/hints; touch and keyboard support. |
| 5 | Contexto | https://contexto.me/ | Word | game | Guess a secret word using semantic-closeness rankings. | proxy | HTTP 200. No account; one daily puzzle; JavaScript app shell. |
| 6 | Connections | https://www.nytimes.com/games/connections | Word | game | Group sixteen words into four hidden categories. | proxy | HTTP 200; `X-Frame-Options: DENY`. NYT daily game is free with subscription prompts; archive is paywalled. Distinct from the catalog's Wordle entry. |
| 7 | USA TODAY Crossword | https://puzzles.usatoday.com/crossword/ | Word | game | Free daily crossword plus related word games (Word Wipe, Outspell, Lexigo). | proxy | HTTP 200; `X-Frame-Options: deny`. Free with ads; account optional for streaks. |
| 8 | Sporcle | https://www.sporcle.com/games/ | Trivia | app | Large free quiz platform with daily games and thousands of user-made quizzes. | proxy | HTTP 200. Ad-supported; login optional; very broad catalog. |
| 9 | JetPunk | https://www.jetpunk.com/ | Trivia | app | Free featured and user-made quizzes, daily trivia, and word-search puzzles. | proxy | HTTP 200 via GET; a HEAD request returned 403 (bot filter), so the proxy may need browser-like headers. Login optional. |
| 10 | FreeRice | https://freerice.com/ | Trivia | game | Answer vocabulary and trivia questions to donate rice through the UN World Food Programme. | proxy | HTTP 200; `X-Frame-Options: DENY`. No account needed; ad-free educational site. |
| 11 | Seterra | https://www.seterra.com/ | Trivia | app | 400+ free map quizzes covering geography, flags, and science. | proxy | HTTP 200. Login optional; ad-supported; mobile-friendly web version. |
| 12 | Worldle | https://worldle.teuteuf.fr/ | Trivia | game | Guess a country from its silhouette with distance and direction clues. | proxy | HTTP 200. Free daily puzzle; ads; archive and stats require an account/premium. |

## Screened but not shortlisted

| Source | URL | Status | Reason |
|--------|-----|--------|--------|
| The Guardian Crosswords | https://www.theguardian.com/crosswords | 403 | Automated fetch blocked by bot protection; reputable but not verifiable here. |
| LA Times Daily Crossword | https://www.latimes.com/games/daily-crossword | 200 | Main crossword is labeled member-exclusive; only Mini/Midi/Wordflower are free. Excluded under the login/paid rule. |
| Washington Post Crossword | https://www.washingtonpost.com/games/daily-crossword/ | timeout | No response to the fetch request; unverified. |
| NYT Spelling Bee | https://www.nytimes.com/puzzles/spelling-bee | 200 | Free daily but heavily subscription-gated; Connections was chosen instead. |
| Semantle | https://semantle.com/ | 200 | Free daily semantic word game; redundant with Contexto. |
| Globle | https://globle-game.com/ | 200 | Free daily country-guessing game; redundant with Worldle. |

## Top 3 picks

1. **Squaredle** - A genuinely different word mechanic (letter-grid search rather than another Wordle clone), one self-contained daily puzzle, no login, and touch support. The page also returned no `X-Frame-Options`, making it the best candidate for testing direct embed as well as proxy.
2. **Quordle** - The most familiar Wordle-adjacent twist on a reputable dictionary site, free daily play, no account, and a stable Merriam-Webster URL. It complements the catalog's existing Wordle entry rather than duplicating it.
3. **Sporcle** - Adds real trivia breadth to a catalog that currently has only GeoGuessr in the Trivia category. It is ad-supported and account-optional, and the individual quiz pages are the natural next step if a single game entry is preferred over a platform entry.

Runner-up: **Worldle** for a daily geography habit, if the catalog wants a second geography entry.

count: 12

top picks: Squaredle, Quordle, Sporcle

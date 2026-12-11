# 17 — Rhythm / Music Games Research

Beat: rhythm games, beat games, piano tiles, music makers, drum pads.
Checked: 2026-12-10 against `data/games.json` and live URLs.

**Catalog overlap:** none. `data/games.json` currently parses to 205 entries with no Music or Rhythm category (the brief mentioned 246; the file as checked has 205). None of the candidates below duplicate an existing name.

**Method:** every URL was fetched live and returns HTTP 200 on 2026-12-10 (the only failures were three alternate URLs, listed at the end). Embed headers were also checked: `X-Frame-Options` present means the page cannot be iframed cross-origin, so it should go through Aether's proxy; absent means a direct embed can work.

**Launch legend:** `Direct embed` = no `X-Frame-Options`, iframe-friendly; `Proxy` = `X-Frame-Options: SAMEORIGIN`, route through Aether. All entries are free, browser-only, and need no account.

## Candidates

| Name | URL | Category | Kind | Description | Launch | HTTP | Risks / notes |
|---|---|---|---|---|---|---|---|
| Incredibox (web demo) | https://www.incredibox.com/demo/ | Music | game | Drag beatboxer icons onto a crew to build looped a-cappella mixes and unlock bonus chorus animations. | Direct embed | 200 | Free demo only; the full styles are a paid app. Touch works well. Heavy audio, so start after a tap. App-store upsell on page. |
| Blob Opera | https://artsandculture.google.com/experiment/blob-opera/AAHWrq360NcGbw | Music | app | Conduct four ML-generated opera voices by dragging blobs for pitch and vowels. | Proxy | 200 | Google Arts & Culture host, very stable. `X-Frame-Options: SAMEORIGIN`. WebGL + Web Audio; may be heavy on old phones. No login needed to play. |
| Chrome Music Lab — Song Maker | https://musiclab.chromeexperiments.com/Song-Maker/ | Music | app | Grid sequencer that lets you paint melodies and rhythms and share the result. | Direct embed | 200 | Google host. Best in Chrome (page itself recommends it). Simple, touch-friendly, no login. |
| Groove Pizza | https://apps.musedlab.org/groovepizza/ | Music | app | Circular drum sequencer from NYU's Music Experience Design Lab: paint beats on a pizza. | Direct embed | 200 | Academic host, stable. Touch and mouse friendly. Fully client-side. |
| Patatap | https://www.patatap.com/ | Music | app | Press keys to trigger sounds and animated shapes; part sound toy, part visual instrument. | Direct embed | 200 | **Contains flashing images** (photosensitivity warning). Keyboard-first; touch works on mobile. No login. |
| Typatone | https://typatone.com/ | Music | app | Turns typing into melody: each letter maps to a note, so text becomes a composition. | Direct embed | 200 | Keyboard-centric, so mobile is limited. Same makers as Patatap. No login. |
| Drumbit | https://drumbit.app/ | Music | app | Full step-sequencer drum machine with kits, filters, panning, swing and pattern export. | Proxy | 200 | `X-Frame-Options: SAMEORIGIN`. Desktop-oriented UI. Audio starts on interaction. No login. |
| Sampulator | https://sampulator.com/ | Music | app | Minimal sampling keyboard / beat pad for quick hip-hop-style loops. | Direct embed | 200 | Very minimal, older site but live. Desktop keyboard focus. No login, no ads. |
| Bemuse | https://bemuse.ninja/ | Rhythm | game | Open-source 7-key beat-music rhythm game played in the browser. | Direct embed | 200 | Keyboard strongly recommended; built-in songs are limited and more need importing. Canvas/WebGL. No login. |
| Piano Tiles (Y8) | https://www.y8.com/games/piano_tiles | Rhythm | game | Tap the black tiles in time and avoid the white ones across several modes. | Proxy | 200 | Unity WebGL; Y8 says desktop-only, no mobile. `X-Frame-Options: SAMEORIGIN`. Y8 login only needed for comments/bookmarks. Longer load. |
| Ableton Learning Music | https://learningmusic.ableton.com/ | Music | app | Interactive lessons in beats, notes, chords, basslines and song structure with playable examples. | Proxy | 200 | `X-Frame-Options: SAMEORIGIN`. More lesson than game, but genuinely hands-on. Desktop-friendly; no login. |
| ToneMatrix | https://tonematrix.audiotool.com/ | Music | app | 16×16 tone grid: tap cells to draw looping melodic patterns. | Direct embed | 200 | Hosted by Audiotool; ignore "Open Studio", which pushes the account-based DAW. The toy itself needs no login. |

## Top 3 picks

1. **Incredibox (web demo)** — the strongest fit for the catalog: a real music *game* with goals (unlock bonus choruses), instant drag-and-drop play, good touch support, and no account. Only caveat is that the demo is a content-limited teaser for the paid app.
2. **Blob Opera** — the most delightful zero-friction experience, backed by a very stable Google Arts & Culture host. Drag controls work on desktop and touch, and it demos beautifully. Proxy it because of `SAMEORIGIN`.
3. **Chrome Music Lab — Song Maker** — best creative/educational value and the most reliable host of the set. Simple enough for any age, works without login, and the whole Chrome Music Lab suite gives future catalog expansion options.

Honourable mentions: **Groove Pizza** for drum/beat making, **Bemuse** for players who want a true rhythm game, and **Piano Tiles** as the classic arcade-rhythm entry.

## Verification notes

- All 12 candidate URLs above returned **HTTP 200** on 2026-12-10.
- Rejected during verification: Newgrounds' Friday Night Funkin' page (`https://www.newgrounds.com/portal/view/770371`) returned **403** to automated fetches (bot protection); Poki's Piano Tiles URL (`https://poki.com/en/g/piano-tiles`) returned **404**; CrazyGames' piano-tiles slugs redirect to a generic piano category page rather than a specific game.
- Musicca's virtual piano (`https://www.musicca.com/piano`) also verified 200 and is a solid spare if a 13th entry is wanted; account links exist on the page but playing requires no login.

count: 12 candidates
top picks: Incredibox (web demo), Blob Opera, Chrome Music Lab — Song Maker

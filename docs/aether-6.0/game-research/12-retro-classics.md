# Retro / Classic Games Research

Subagent beat: retro and classic games on authorized or legally free hosts only. No ROM piracy sites, no login walls, no paid access, no adult content.

Checked against `data/games.json` (205 existing entries): none of the candidates below duplicate an existing name. `Pac-Man`, `Tetris`, `Minesweeper`, `Solitaire`, `2048`, `Chess`, `Checkers`, `Tic Tac Toe`, `Sudoku`, `Wordle`, `Snake.is MLG Edition`, `A Dark Room`, `Universal Paperclips`, `Candy Box`, `HexGL` and `ZType` are already in the catalog and were excluded.

All URLs were fetched on 2026-12-10. Every candidate below returned HTTP 200. Internet Archive items were additionally verified through `archive.org/metadata/<id>` (`emulator: dosbox`, i.e. browser-playable) and through `https://archive.org/embed/<id>` (HTTP 200).

## Candidates

| Name | URL | Category | Kind | Description | Launch method | Status / risk notes |
|---|---|---|---|---|---|---|
| Spacewar! | https://www.masswerk.at/spacewar/ | Retro / Arcade | game | The original 1962 PDP-1 space duel, running as a faithful JavaScript PDP-1 emulation with the authentic CRT look. | Proxy through Aether | HTTP 200. Public domain (the page asks that its credit paragraph accompany distributed versions). Two-player local only; keyboard and gamepad support, with touch controls on mobile. No login, no bot protection. |
| Micropolis | https://micropolisweb.com/ | Simulation | game | WebAssembly port of the open-source SimCity Classic release, with city building and simulation. | Proxy through Aether | HTTP 200. GPL engine; the "Micropolis" name is used under the Micropolis Public Name License. Developer calls it an unfinished demo, so expect rough edges. WASM + mouse/keyboard. No account. |
| Simon Tatham's Portable Puzzle Collection | https://www.chiark.greenend.org.uk/~sgtatham/puzzles/js/ | Puzzle | app | A suite of classic logic puzzles (Net, Galaxies, Tents, Same Game, Pegs, Flood and more) as standalone browser games. | Proxy through Aether | HTTP 200. MIT-licensed open source by the author of PuTTY. Individual games live at `.../puzzles/js/<game>.html`. WASM; no account; desktop-oriented but touch-friendly. |
| DOOM (shareware) | https://archive.org/details/doom_20230531 | FPS | game | The freely distributable shareware episode of DOOM v1.9 (1995), emulated in the browser. | Direct embed via https://archive.org/embed/doom_20230531, or proxy through Aether | HTTP 200. Shareware episode only; id Software retains copyright but shareware distribution is permitted. Internet Archive DOSBox emulation, keyboard controls, no login. Emulation can be CPU-sensitive on low-end devices. |
| Wolfenstein 3D (shareware) | https://archive.org/details/w3d-box | FPS | game | Shareware v1.4 of the 1992 grandfather of first-person shooters, playable through browser DOSBox. | Direct embed via https://archive.org/embed/w3d-box, or proxy through Aether | HTTP 200. Shareware episode; id/Apogee retain copyright. DOSBox emulation, keyboard controls, no login. Mouse-look is limited, as in the original. |
| Commander Keen 4: Secret of the Oracle | https://archive.org/details/msdos_Commander_Keen_4_-_Secret_of_the_Oracle_1991 | Platformer | game | The shareware fourth episode of id Software's classic DOS platformer (1991). | Direct embed via https://archive.org/embed/msdos_Commander_Keen_4_-_Secret_of_the_Oracle_1991, or proxy through Aether | HTTP 200. Shareware episode, freely distributable. DOSBox emulation, keyboard controls, no login. |
| Tyrian 2000 | https://archive.org/details/msdos_Tyrian_2000_1999 | Shoot 'em up | game | Freeware release of the classic vertical scrolling shooter with its full campaign and arcade modes. | Direct embed via https://archive.org/embed/msdos_Tyrian_2000_1999, or proxy through Aether | HTTP 200. Re-released as freeware in 2004, so redistribution is legal. DOSBox emulation, keyboard controls, no login. |
| One Must Fall: 2097 | https://archive.org/details/msdos_MUSTFALL_shareware | Fighting | game | Shareware v1.0 of the mech fighting game with a tournament mode. | Direct embed via https://archive.org/embed/msdos_MUSTFALL_shareware, or proxy through Aether | HTTP 200. Shareware release, freely distributable. DOSBox emulation, keyboard controls (joystick optional), no login. |
| Jazz Jackrabbit: Holiday Hare 1995 | https://archive.org/details/msdos_jjxmas95_shareware | Platformer | game | Shareware holiday episode of Epic's fast-paced DOS platformer. | Direct embed via https://archive.org/embed/msdos_jjxmas95_shareware, or proxy through Aether | HTTP 200. Shareware episode (identifier explicitly marks it shareware), freely distributable. DOSBox emulation, keyboard controls, no login. Seasonal theme. |
| NetHack | https://archive.org/details/msdos_NETHACK_shareware | Roguelike | game | The classic open-source dungeon roguelike, emulated in the browser. | Direct embed via https://archive.org/embed/msdos_NETHACK_shareware, or proxy through Aether | HTTP 200. Open source under the NetHack General Public License, freely distributable. DOSBox emulation, keyboard-heavy controls, no login. Steep learning curve. |
| Duke Nukem II (shareware) | https://archive.org/details/msdos_DUKE2_shareware | Platformer | game | Shareware episode of the 1993 side-scrolling action platformer. | Direct embed via https://archive.org/embed/msdos_DUKE2_shareware, or proxy through Aether | HTTP 200. Shareware episode, freely distributable. DOSBox emulation, keyboard controls, no login. |

## Top 3 Picks

1. **DOOM (shareware)** - the most recognizable retro title in the list, legally free as a shareware episode, with a stable reputable host (Internet Archive), no account, and an embeddable player. It is the strongest catalog headline and works entirely in the browser via DOSBox.
2. **Wolfenstein 3D (shareware)** - the other foundational id shooter, same reliable Internet Archive DOSBox setup and the same clean shareware licensing. Pairs naturally with DOOM and needs no bot-protection workaround.
3. **Commander Keen 4: Secret of the Oracle** - a beloved shareware platformer that rounds out the picks with a different genre, remains legally redistributable, and runs in the same well-tested browser emulation with no login.

Notable runners-up: **Spacewar!** is the only fully public-domain, non-emulated, mobile-friendly option, and **Micropolis** is the most famous open-source classic simulation, but the former is two-player-only and the latter is an unfinished demo.

11 candidates, top picks: DOOM (shareware), Wolfenstein 3D (shareware), Commander Keen 4.

# 18 - Browser MMOs, Virtual Worlds & Social Spaces (guest-playable)

Research date: 2026-12-10. Beat: free browser worlds playable without creating an account.
Method: each URL was fetched over HTTPS, then the key candidates were loaded in a live browser session to check for login walls. Web search was rate-limited during this session, so guest entry was judged from the actual entry screens (nickname fields, guest lobbies, "Log in" being optional) rather than from marketing copy.

All URLs below responded with HTTP 200 at verification time.

## Candidates

| Name | URL | Category | Kind | Description | Launch method | Risk notes |
| --- | --- | --- | --- | --- | --- | --- |
| Miniblox | https://miniblox.io/ | Virtual world / sandbox MMO | game | Browser voxel sandbox with many player-run servers (survival, PvP, parkour, creative). | Direct launch (WebGL + realtime multiplayer); proxy as fallback. | Guest play verified: a generated guest name is assigned and a game dialog opens without login; Log In / Create Account are optional. Kid-focused; chat exists, so rely on its chat filtering and parental supervision. Mobile browser support is limited versus desktop. |
| Our World of Pixels | https://ourworldofpixels.com/ | Social pixel world | app | Persistent multiplayer pixel canvas where players draw together in real time, with chat and optional saved identity. | Proxy through Aether (2D canvas); direct launch if chat feels laggy. | No login: opens straight into the world; "Try with password" is only for restoring a saved identity. User-generated pixel art and chat are unmoderated by design in places; no age gate. Mobile works with touch. |
| Territorial.io | https://territorial.io/ | Strategy MMO | game | Massively multiplayer map-conquest game with teams, battle royale, 1v1 and zombie lobbies. | Proxy through Aether; direct if realtime play stutters. | Guest play verified: Multiplayer opened a live 213-player lobby with no login. "My Account" is optional. Competitive chat and player names can be toxic; no strong moderation of in-game chat. Mobile/touch supported. |
| Gartic.io | https://gartic.io/ | Social drawing / party | game | Multiplayer draw-and-guess rooms with quick play and user-created themes. | Proxy through Aether. | Guest play: nickname + Quick Play on the landing page; login (Google/Discord/etc.) is only needed for profile features. Player drawings are only as moderated as the room owner; private-room codes limit exposure. Mobile apps exist; web UI works on phones. |
| JKLM.fun | https://jklm.fun/ | Social party games | app | Party-game platform (BombParty, Master of the Grid, PopSauce) with public and private rooms. | Proxy through Aether. | Guest play: nickname only; accounts are currently staff-only. Chat-heavy and often cheeky; moderation is per-room. Designed for PC and smartphone. |
| Drawaria.online | https://drawaria.online/ | Social drawing | game | Free multiplayer Pictionary-style drawing rooms plus free-drawing playgrounds. | Proxy through Aether. | Guest play: Play / Create Room work without login; login only unlocks inventory and gallery uploads. Drawings and chat are user-generated, so room moderation varies. Desktop-first web UI; a mobile app exists. |
| Splix.io | https://splix.io/ | Territory arcade MMO | game | Claim and defend blocks of land in a large multiplayer map. | Proxy through Aether; direct if laggy. | No account: name/color/pattern and Save (local). Ads unless a paid perk; simple chat/leaderboard exposure. Mobile app exists; web play is desktop-oriented. |
| Mope.io | https://mope.io/ | Animal survival MMO | game | Long-running browser animal-eat-animal world with quests, leaderboards and chat. | Proxy through Aether; direct for smoother realtime play. | Guest play: "Your name..." field with optional Log in. Kid-heavy audience; chat has mute and a 1v1 mode, but moderation is limited. Mobile-friendly controls. |
| Voxiom.io | https://voxiom.io/ | Voxel FPS MMO | game | Minecraft-flavored browser voxel shooter with Capture the Gems, Battle Royale and Survival modes. | Direct launch (WebGL + realtime); proxy as fallback. | Guest entry observed: Play works without login and a generated player name is shown; "Login to unlock!" marks account-only perks. Chat exists with limited moderation. Desktop-first; mobile controls are weak. |

## Top 3 picks

1. **Miniblox** - The best fit for the beat: a genuine persistent multiplayer world with many servers, and guest entry was confirmed in the live browser (guest username assigned, game dialog opened, no login wall). It also brings a Minecraft-like feel that the catalog only covers today via Minecraft Classic. Caveat: young audience and chat, so moderation notes matter.
2. **Our World of Pixels** - A distinctive collaborative social world that plays instantly with no account and no install. It is a good catalog differentiator from the existing io shooters and has no login wall at all; the optional password is only for identity saving.
3. **Territorial.io** - Real MMO-scale multiplayer verified in a 213-player lobby as a guest. It is stable, touch-friendly, and adds a strategy/team format the catalog currently lacks. Chat is the main moderation concern.

## Checked and rejected (login, dead, or unverifiable)

- **Pony Town** (https://pony.town/) - entry screen offers only Sign in / Create an account. Login required.
- **Deeeep.io** (https://deeeep.io/) - clicking Play redirected to /login. Account required.
- **Hordes.io** (https://hordes.io/) - HTTP 200, but the menu exposes Sign Up / Account and no guest entry was found. Treat as login-required until proven otherwise.
- **OpenFront** (https://openfront.io/) - HTTP 200 and a PLAY button, but the button was not clickable in testing (hidden box); guest entry unverified.
- **Pixelplace** (https://pixelplace.io/) - HTTP 403, blocked by a Cloudflare non-interactive challenge.
- **Kogama** (https://kogama.com/) - HTTP 521, site unreachable.
- **Manyland** (https://manyland.com/) - shut down in 2024; museum site only.
- **Sploop.io** (https://sploop.io/) - HTTP 200 but login/signup form with username and password fields.
- **Sketchful.io** (https://sketchful.io/) - name entry exists, but a "Sign in with Google to play" gate appeared for lobby joining. Not reliably guest-playable.
- **Florr.io** (https://florr.io/) and **Digdig.io** (https://digdig.io/) - HTTP 200, no login UI, but both stayed on "Loading..." in testing (likely WebGL/load-time related). Re-test before adding.
- **Nebulous.io** (https://nebulous.io/) - DNS does not resolve.

Count: 9 candidates. Top picks: Miniblox, Our World of Pixels, Territorial.io.

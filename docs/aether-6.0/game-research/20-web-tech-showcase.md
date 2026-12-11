# 20 - Web-Tech Showcase & Experimental Browser Games

**Beat:** modern web-tech showcases and experimental browser games - WebGL/WebGPU demos that are actually games, generative art toys, AI-free experiments, quirky one-mechanic games.

**Rules applied:** free, browser-only, no install, no account, no adult content, no pirated ROMs. Checked against all 246 entries in `data/games.json` - no duplicates.

All URLs were fetched directly on 2026-12-10; statuses below are from that check.

## Candidates

| # | Name | URL | Category | Kind | Description | Launch | Risk notes | Status |
|---|------|-----|----------|------|-------------|--------|------------|--------|
| 1 | The Password Game | https://neal.fun/password-game/ | Puzzle | game | Craft a password that keeps satisfying increasingly ridiculous rules. | Proxy through Aether | DOM-only; some rules load external embeds (video, map) that may fail behind a proxy; long passwords are awkward on mobile keyboards. | 200 OK |
| 2 | Sandboxels | https://neal.fun/sandboxels/ | Sandbox | app | Drop, mix and ignite hundreds of simulated elements on a pixel grid. | Proxy through Aether | CPU-heavy pixel simulation; touch UI exists on mobile but controls are small; no login. | 200 OK |
| 3 | Line Rider | https://www.linerider.com/ | Skill | game | Draw a sled track and watch a rider tumble through it. | Proxy through Aether | Canvas SPA; basic play needs no account; large tracks can lag low-end devices. | 200 OK |
| 4 | QWOP | https://www.foddy.net/Athletics.html | Sports | game | Flail four limbs with four keys to make a sprinter run 100 meters. | Proxy through Aether | Keyboard only - no touch controls, desktop only; extremely light page, proxy-friendly. | 200 OK |
| 5 | Patatap | https://www.patatap.com/ | Arcade | app | Tap keys to trigger shapes and sounds in a portable animation kit. | Proxy through Aether | Keyboard-driven (desktop); flashing-images warning on site; audio required. | 200 OK |
| 6 | Silk | https://weavesilk.com/ | Sandbox | app | Draw glowing mirrored ribbons of color. | Proxy through Aether | Mouse or touch canvas; sharing is optional, no login; audio. | 200 OK |
| 7 | Zoomquilt | https://zoomquilt.org/ | Arcade | app | Zoom forever into a collaborative, infinitely nested painting. | Proxy through Aether | Very light; motion-heavy visuals; no interaction beyond scrolling/fullscreen. | 200 OK |
| 8 | Orb.farm | https://orb.farm/ | Simulation | app | Tend a sealed orb ecosystem of plants, fish and microbes. | Proxy through Aether | Mouse-driven, small UI; no account; light 3D load. | 200 OK |
| 9 | Bitburner | https://danielyxie.github.io/bitburner/ | Strategy | game | Write scripts to hack servers and grow an idle programming empire. | Proxy through Aether (static GitHub Pages) | Desktop-oriented code UI; steep learning curve; saves locally in the browser. | 200 OK |
| 10 | Brick Block | https://oskarstalberg.com/game/house/index.html | Sandbox | app | Build little houses from bricks in a procedural WebGL toy. | Direct launch (Unity WebGL) | Heavy WebGL and first-load download; mouse and desktop recommended; proxy may not handle the Unity loader. | 200 OK |
| 11 | Space Pirates | https://spacepirates.babylonjs.com/ | Adventure | game | A playable 3D pirate showcase built with Babylon.js. | Direct launch (WebGL) | WebGL and pointer lock; direct launch recommended; proxy may break input or rendering. | 200 OK |
| 12 | Bemuse | https://bemuse.ninja/ | Arcade | game | Hit notes to the beat in a browser rhythm game. | Proxy through Aether | Audio must be enabled; song library streams on demand; keyboard or touch. | 200 OK |

## Top 3 picks

### 1. The Password Game
The strongest hook in the batch: one absurd mechanic that escalates rule by rule, endlessly shareable, and pure DOM/JS so it proxies well. Its only weak point is the external embeds a few rules depend on.

### 2. Line Rider
An evergreen creative sandbox with instant appeal and deep replay value. Lightweight canvas tech, no account needed for basic play, and it fills a "make your own fun" slot that is not another io shooter.

### 3. Space Pirates
The best pure WebGL showcase here: an actual playable Babylon.js game that shows off modern browser 3D. Direct launch is recommended, and it sits naturally next to the existing HexGL/Astray entries.

## Verification notes

- Also reachable but not shortlisted: shapez.io (free demo, not the full game), Incredibox demo, The Deep Sea, Sandspiel, Typatone, Parable of the Polygons, Moon Rider (VR headset needed for intended play).
- Rejected: quakejs.com (HTTP 526 origin error), Doodle Champion Island (404 at tested archive slugs), Celeste Classic 2 itch page (404 at tested slug).

count: 12 candidates | top picks: The Password Game, Line Rider, Space Pirates

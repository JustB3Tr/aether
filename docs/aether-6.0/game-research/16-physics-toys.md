# 16 - Physics Toys, Simulators and Experiments

Research beat: sandbox physics, particle toys, destructible worlds and simulation games.
Constraints applied: free browser play, no install, no login required to play, no paid access, no adult content.

Duplicate check: all 246 names in `data/games.json` were reviewed. None of the candidates below appear in the catalog. Adjacent existing entries (e.g. Minecraft Classic, Bloxd.io, Slow Roads, Hole.io, Drive Mad, Ragdoll Hit) are different products and were not reused.

Verification: each URL was checked with the fetch tool on 2026-12-10. Web search was unavailable in this subagent session (the search integration returned HTTP 402), so verification is based on direct fetches of the listed URLs. Status codes below are the observed responses.

## Candidates

| # | Name | URL | Category | Kind | Description | Launch method | Risk notes | Status |
|---|------|-----|----------|------|-------------|---------------|------------|--------|
| 1 | Sandboxels | https://neal.fun/sandboxels/ | Sandbox | game | Falling-sand chemistry toy with 500+ materials, heat, electricity, density and reactions. | Proxy through Aether | No login; fully client-side JS/canvas; touch controls for mobile; `sandboxels.r74n.com` redirects here, so use the neal.fun URL. | 200 |
| 2 | The Powder Toy | https://powdertoy.co.uk/Wasm.html | Sandbox | game | Deep physics sandbox simulating air pressure, heat, gravity and hundreds of elements and machines. | Proxy through Aether | WebAssembly build with large assets and slow first load; account only needed to save/upload; homepage returned a transient 502 once, then 200. | 200 |
| 3 | PhET Interactive Simulations | https://phet.colorado.edu/ | Simulation | app | University of Colorado's library of hundreds of free physics, chemistry, biology and math sims. | Proxy through Aether | Sims play without an account; a free account is only for teacher dashboards/activities; some sims are heavy WebGL; individual sims support iframe embedding. | 200 |
| 4 | Sandspiel | https://sandspiel.club/ | Sandbox | game | Minimal falling-sand playground with wind, water, fire, plants and other interacting elements. | Proxy through Aether | No login; small open-source project (Max Bittker) so long-term host stability is weaker; light static page proxies well. | 200 |
| 5 | Powder Game | https://dan-ball.jp/en/javagame/dust/ | Sandbox | game | DAN-BALL's classic powder toy with fire, water, magma, lasers, wind and a playable stickman. | Proxy through Aether | Ad-supported Japanese portal; no account to play (registration only for uploading saves); English page available; limited mobile support. | 200 |
| 6 | Physion | https://physion.net/ | Simulation | app | Browser 2D physics sandbox for drawing bodies, joints, springs, liquids and soft bodies in real time. | Proxy through Aether | Free to use with no sign-up to start; account only to save scenes; free tier has ads; drawing tools are disabled on phones/tablets (view-only). | 200 |
| 7 | Falstad Circuit Simulator | https://www.falstad.com/circuit/ | Simulation | app | Animated electronic circuit simulator with voltage/current visualization and dozens of sample circuits. | Proxy through Aether | No account; legacy page still mentions a Java applet, use the JavaScript version; ad-free educational host. | 200 |
| 8 | oPhysics | https://ophysics.com/ | Simulation | app | Collection of interactive GeoGebra-based physics simulations across mechanics, waves, optics and E&M. | Proxy through Aether | No account; GeoGebra embeds may be heavy on low-end devices; ad-free personal educational site. | 200 |
| 9 | The Physics Classroom Interactives | https://www.physicsclassroom.com/Physics-Interactives | Simulation | app | Large set of interactive physics concept checkers and simulations organized by topic. | Proxy through Aether | Many interactives are free, but some sit in paid packs or use the Task Tracker account system; no install required. | 200 |
| 10 | Line Rider | https://www.linerider.com/ | Sandbox | game | Classic sandbox toy where you draw a track and watch a sledder ride it with real physics. | Proxy through Aether | Free to play; no install; saving/sharing tracks may involve an account; modern JS app with a large asset bundle. | 200 |
| 11 | NASA Eyes on the Solar System | https://eyes.nasa.gov/apps/solar-system/ | Simulation | app | NASA/JPL's 3D interactive solar-system and mission visualization with real ephemeris data. | Proxy through Aether | No account; WebGL-heavy and better on desktop; NASA-host, very stable but slow to load on weak hardware. | 200 |
| 12 | Matter.js Demo | https://brm.io/matter-js/demo/ | Simulation | app | Playground of 2D rigid-body demos (mixed bodies, car, Newton's cradle, sleeping, compound bodies). | Proxy through Aether | No account; developer demo rather than a curated game; static GitHub Pages host, very light. | 200 |

Notes on exclusions checked during research:
- Free Rider HD (`https://www.freeriderhd.com/`) responded with an AWS WAF JavaScript challenge, so it cannot be reliably proxied or embedded; excluded.
- Solar System Scope (`https://www.solarsystemscope.com/`) is free but the online model is desktop-only with WebGL, and the page is dated; left out in favor of NASA Eyes.
- The Physics Aviary returned 403 (bot protection); Fantastic Contraption now only links to Steam; QWOP's old URL returned 404.

## Top 3 picks

1. **Sandboxels** - the best instant-play physics toy: no login, 500+ materials, heat/electricity/chemistry, touch support, and a light static site that should proxy cleanly. It is also the most "destructible world" in spirit while staying family-friendly.
2. **The Powder Toy** - the deepest simulation of the set, with air pressure, heat, gravity and community saves. The WASM build is heavier, but it is the strongest long-session sandbox and needs an account only for saving.
3. **PhET Interactive Simulations** - the broadest and most reputable educational option: hundreds of polished HTML5 sims, no account needed to play, and University of Colorado backing makes it a stable long-term catalog entry.

Count: 12 candidates. Top picks: Sandboxels, The Powder Toy, PhET Interactive Simulations.

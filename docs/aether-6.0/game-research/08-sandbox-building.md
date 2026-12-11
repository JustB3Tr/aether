# Sandbox / Building / Creative Games

Research beat: construction games, world builders, physics sandboxes, drawing toys and creative web apps.
Date verified: 2026-12-10. Catalog cross-check: none of these 12 candidates appear in `data/games.json`
(Minecraft Classic and Bloxd.io are the closest existing entries and are excluded here).

Status notes: every URL below returned HTTP 200 to a direct request with a desktop browser user agent,
unless stated otherwise. Embed columns come from live `X-Frame-Options` / `Content-Security-Policy`
headers: sites with no frame restriction can be embedded directly; sites with `frame-ancestors 'self'`
must be proxied through Aether.

## Candidates

| # | Name | URL | Category | Kind | Description | Launch method | Risk notes | Status |
|---|------|-----|----------|------|-------------|---------------|------------|--------|
| 1 | The Powder Toy | https://powdertoy.co.uk/ | Sandbox | game | Free physics sandbox with heat, air pressure and hundreds of elements for building machines, terrains and explosions. | Proxy through Aether | No bot protection observed. Login only needed to upload saves; the on-site save browser and community works are viewable while playing. Desktop-oriented (keyboard shortcuts), ads-free. | HTTP 200 |
| 2 | Sandboxels | https://sandboxels.r74n.com/ | Sandbox | game | Falling-sand chemistry sandbox with 500+ elements, heat, electricity, cooking and ecology interactions. | Direct embed (no XFO/CSP frame block) | No bot protection, no login. Touch controls available; newsletter/ad footer on page. Stable long-running R74n project. | HTTP 200 |
| 3 | Sandspiel | https://sandspiel.club/ | Sandbox | game | Minimal falling-sand sandbox with a small palette of interacting elements and a calm, toy-like feel. | Direct embed (no XFO/CSP frame block) | No bot protection, no login. Small indie host; page is a bare JS canvas, so touch/mobile support is unverified. | HTTP 200 |
| 4 | Powder Game | https://dan-ball.jp/en/javagame/dust/ | Sandbox | game | Long-running Japanese falling-sand toy with powder, water, fire, wind, stickmen and dozens of other elements. | Direct embed (no XFO/CSP frame block) | No bot protection. Registration is required only for uploading works; playing and downloading are unlimited. Ads and site chrome; mobile touch is partial. | HTTP 200 |
| 5 | Line Rider | https://www.linerider.com/ | Construction | game | Classic sandbox where you draw a sled track, then send a rider down it under gravity. | Proxy through Aether | No bot protection observed. JS single-page app; an optional account is used for saving/sharing tracks online, playing needs none. Desktop mouse recommended; mobile support limited. | HTTP 200 |
| 6 | Silk | https://weavesilk.com/ | Drawing toy | app | Generative art toy where dragged light produces mirrored, silky patterns you can save as an image. | Direct embed (no XFO/CSP frame block) | No bot protection, no login. Touch-friendly; saving works by right-clicking the thumbnail (desktop) so proxy/embed should keep full page chrome. | HTTP 200 |
| 7 | Jackson Pollock | https://jacksonpollock.org/ | Drawing toy | app | Famous splatter-painting toy that turns mouse or finger movements into drips of paint. | Direct embed (no XFO/CSP frame block) | No bot protection, no login. Very small JS canvas; works with touch. Long-lived art project. | HTTP 200 |
| 8 | Fluid Paint | https://david.li/paint/ | Drawing toy | app | WebGL fluid-simulation painting toy with swirling, mixing colors. | Direct embed (no XFO/CSP frame block) | No bot protection, no login. Requires WebGL and a GPU; mouse is best, touch support unverified. | HTTP 200 |
| 9 | AutoDraw | https://www.autodraw.com/ | Drawing toy | app | Fast drawing tool that suggests polished clip-art shapes matching your rough strokes. | Direct embed (no XFO/CSP frame block) | No bot protection, no login. Google-hosted and stable; touch-friendly; drawings can be downloaded. | HTTP 200 |
| 10 | Excalidraw | https://excalidraw.com/ | Whiteboard | app | Hand-drawn-style virtual whiteboard for sketching diagrams, mockups and collaborative boards. | Direct embed (no XFO/CSP frame block) | No bot protection, no login needed for local use; account only for cloud collaboration. Mobile-friendly; local-first autosave. | HTTP 200 |
| 11 | SculptGL | https://stephaneginier.com/sculptgl/ | 3D modeling | app | WebGL digital sculpting app: brush, inflate, smooth and paint on a 3D mesh, then export OBJ. | Direct embed (no XFO/CSP frame block) | No bot protection, no login. Requires WebGL; desktop mouse strongly recommended, touch pen support exists. | HTTP 200 |
| 12 | Kleki | https://kleki.com/ | Drawing toy | app | Full-featured browser paint tool with layers, brushes and pressure support. | Proxy through Aether | No bot protection, no login. CSP sets `frame-ancestors 'self'`, so it cannot be embedded directly. Touch and pen friendly. | HTTP 200 |

Alternates checked but left out of the table (also HTTP 200): Lospec Pixel Editor (https://apps.lospec.com/pixel-editor/),
Bomomo (https://bomomo.com/). neal.fun Infinite Craft returned 403 bot protection to a direct request,
so it is excluded despite being a good creative sandbox.

## Top 3 picks

1. **Sandboxels** (https://sandboxels.r74n.com/) - The strongest fit for the sandbox beat: 500+ elements,
   real heat/electricity/chemistry simulation, no login, mobile touch support, and a clean single-canvas
   page that embeds directly. It is also genuinely educational, which broadens the catalog's audience
   beyond pure games.
2. **The Powder Toy** (https://powdertoy.co.uk/) - The deepest and most reputable physics sandbox in the
   list, backed by a long-running open-source community and thousands of shareable saves. Play is free
   with no account; only uploading creations needs one. Best proxied so the save browser and community
   pages keep working.
3. **Silk** (https://weavesilk.com/) - The best pure drawing toy: zero friction (no login, no install),
   beautiful generative results, touch-friendly, and it embeds directly. It gives the catalog a
   non-game creative option that works equally well on desktop and mobile.

Count: 12 candidates · Top picks: Sandboxels, The Powder Toy, Silk

# Local game copies

Aether can serve games from disk instead of proxying the publisher. Everything here
sits on top of the existing proxy, not beside it: the proxy stays the path for every
title without a local copy, and the browser stack is untouched.

## How a title becomes local

1. `data/games.json` gains an entry (normally via `tools/import-portals.mjs` and
   `tools/merge-catalog.mjs`). New entries default to `launch: "proxy"`.
2. `tools/mirror-games.mjs` pulls the game into `aether/local/games/<id>/`.
3. `server/catalog.js` scans that directory at startup. An id with a `manifest.json`
   is marked `availability: "local"`, gets `canLocal: true` and a `localPath`.
4. The player prefers the local copy: `startLocalLaunch()` frames
   `/local-games/<id>/` directly. Proxy and "source site" stay available.

A directory without a manifest is invisible, so a half-finished download is never
offered. Deleting the directory reverts the title to proxied.

## Serving

`server/app.js` mounts `/local-games` before the SPA:

- `GET /local-games/:id` → 301 to the trailing-slash form.
- Headers first, then auth, then `express.static`. Setting the CSP before the auth
  check keeps a 401 framable; the shell CSP's `frame-ancestors 'none'` would
  otherwise block it.
- `aether/local/games` is the static root, `index.html` is the index.
- A miss resolves by basename inside the game directory and one level of its
  sub-directories, because Unity builds compose paths by concatenation
  (`"Build" + "_root_root/x"`) and no single rewrite covers every layout.
- Only then a 404 text, never the SPA shell — otherwise scripts were served as
  `text/html` and rejected under `nosniff`.
- `.js.br` is labelled `text/javascript`, other `.br` as `application/octet-stream`;
  the Unity loader decompresses them.

A local title also keeps the proxy: the panel offers "Use the proxy instead" next to
"Play local copy", so a partial copy is never a dead end. `canProxy` is now true for
local entries for that reason.

CSP for mirrors allows inline script/style, `eval`, `data:`/`blob:` and `https:`
outbound (Unity telemetry, CDNs). `object-src`, `base-uri` and `form-action` stay
restricted. Hosted deployments gate the route with the same `requireAuth` as the
proxy, so anonymous requests get 401 and signed-in users get the game.

## File layout and traps

`manifest.json` per game records every file, its source URL and the failures. Two
host quirks are handled explicitly:

- Unity builds concatenate the build directory with `_root` (`"Build" + "_root/x"`),
  so payloads are pulled into `Build/` and a `Build_root` junction is created.
- Same-origin absolute references (`/js/main.js`) are rewritten to `_root/<path>` so
  they resolve locally instead of hitting the app root.
- Some upstreams name the entry page after an id (`889.html`); it is copied to
  `index.html` because the viewer always loads the directory.

The catalog reads the mirror directory at startup, so **restart the server after a
mirror run** for new copies to appear as local.

`tools/fix-mirror-paths.mjs` re-applies the rewrite to existing copies;
`tools/repair-mirror-failures.mjs` retries assets that failed during a crawl.

## Verification

`npm test` covers the catalog. To check a copy by hand: sign in, open
`#play/<id>`, and confirm the panel offers **Play local copy** and the frame renders.
`race-survival-arena-king-c91928` and `gun-spin-8b05ed` are known-good samples
(both create a Unity canvas).

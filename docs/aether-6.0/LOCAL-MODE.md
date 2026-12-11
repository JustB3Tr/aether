# Local deployment mode - end-to-end verification

Date: 2026-12-10
Mode: `AETHER_DEPLOYMENT` unset (development defaults to `local`)
Data directory: `.aether-6.0/local-userdata`
Server instance used for this verification: port `15102` (the hosted instance on `15101` was not touched)

Local mode is the single-origin, full-stack deployment: the app, the browser
proxy and the WebSocket transports are served by one `node server.js`. It is
*not* an unauthenticated mode - guests can browse the library, while the proxy
browser, profile sync and launch events are account features (README:
"local (default in development) | Authenticated proxy browser"). What local
mode removes is the global sign-in gate: in a hosted deployment every route
except `#auth` renders the sign-in view, while local mode renders the app.

## Commands

Manual instance (PowerShell, from the repository root):

```powershell
$env:PORT='15102'
$env:USERS_DIR='.aether-6.0/local-userdata'
$env:AETHER_ADMIN_EMAIL='local@example.test'
node server.js *> .aether-6.0/local-mode-server.log
```

Automated end-to-end check (starts, restarts and stops its own server on
`15102`, reuses the same `USERS_DIR`):

```powershell
node tools/local-mode-check.mjs
# optional overrides:
#   AETHER_CHECK_PORT=15102
#   AETHER_CHECK_USERS_DIR=.aether-6.0/local-userdata
#   AETHER_CHECK_EMAIL=local@example.test
#   AETHER_CHECK_PASSWORD='Local mode check passphrase 1!'
```

`tools/local-mode-check.mjs` was syntax-checked with `node --check` and passed
two consecutive full runs. It never starts a hosted instance and it stops its
server in a `finally` block, so no process is left behind.

## Results

| # | Check | Result | Evidence (run output) |
|---|-------|--------|-----------------------|
| 1 | No sign-in gate for pages and public APIs | **Pass** | `/`, `/#games`, `/#browser`, `/#tools` render for a guest (no auth view); `/health`, `/aether-config.js`, `/api/games`, `/api/games/2048` return 200. `/api/profile` without a session returns 401 - expected, it is an account API. |
| 2 | Browser proxy of `https://example.com` | **Pass** | `#browser` opens `/proxy-viewer?engine=uv&url=https%3A%2F%2Fexample.com%2F`; the proxied frame (`/service/...`) reports title `Example Domain` and the example.com body text. |
| 3 | Archived 5.x features absent | **Pass** | `/focus`, `/apps`, `/multiplayer`, `/shell`, `/shell/app.js` all return HTTP 404; hash routes `#focus`, `#apps`, `#multiplayer` render "Page not found". 5.x was a hash SPA (`#home`, `#apps`, `#focus`, `#multiplayer`, `#proxies`, ...), so both the old paths and hash names were probed. |
| 4 | Remote game route choice and proxy launch | **Pass** | `2048` (`launch: proxy`, `canProxy: true`): the launch panel offers Ultraviolet / Scramjet / Rammerhead, explains "Runs in the Aether Browser...", has a Play button and an "Open source site" link. Play sets `#playerFrame` to `/proxy-viewer?...url=https%3A%2F%2Fplay2048.co%2F`, and the inner `/service/...` frame navigates. |
| 5 | Save persistence across a server restart | **Pass** | A `2048` save (`{board, score, at}`) is written through `POST /api/profile/sync` (200, `applied: ["2048"]`) and read back from `/api/profile`. The server is stopped and restarted on the same `USERS_DIR`; `GET /api/profile` with the pre-restart session returns 200 and the save is byte-identical. |
| 6 | Launch event recorded in analytics | **Pass** | `POST /api/events/launch {gameId:"2048"}` returns 200; `system/analytics.json` `launches["2048"]` goes 8 -> 9 and `/api/admin/analytics` shows the matching in-memory count. |

No app code or existing documentation was modified for this verification; the
only additions are this document and `tools/local-mode-check.mjs`.

## Caveats

- **Local mode still authenticates some things.** Pages and public catalog APIs
  are open, but the browser proxy, `/api/profile*`, `/api/events/launch` and
  reports require a session in both deployments. The check registers or signs in
  `local@example.test` (which also becomes the bootstrapped administrator because
  `AETHER_ADMIN_EMAIL` is set and no administrator exists yet).
- **example.com changed.** The live page no longer shows the "Example Domain"
  heading; it keeps `<title>Example Domain</title>` and the body "This domain is
  for use in documentation examples...". The check accepts either marker.
- **The proxy needs a secure context.** Ultraviolet and Scramjet use service
  workers, so use `https://` or `localhost`. `http://localhost:15102` works;
  plain HTTP on a LAN IP does not.
- **2048's own in-game save is not the Aether profile save.** The game runs on
  `play2048.co` inside the proxied iframe, so its localStorage belongs to the
  proxy origin. Check 5 exercises the profile save path (the same
  `/api/profile/sync` the UI uses for "supported game saves") keyed `2048`, which
  is what `USERS_DIR` persistence actually covers.
- **Analytics flush is debounced (30 s).** The first counter bump after a server
  start flushes immediately; later bumps are written on the next bump after the
  window, or by a graceful shutdown (`SIGINT`/`SIGTERM`). The check triggers the
  event right after the restart and also reports the in-memory admin count, so a
  file/in-memory mismatch is visible. On Windows a forced kill does not run the
  graceful shutdown handler, but accounts, sessions and profiles are written
  eagerly and survived the restart.
- **Proxy launch proves navigation, not playability.** The 2048 frame navigated
  through the proxy, but the site's own ads/scripts produced console errors
  (404/403, JSON parse). That is third-party site behaviour, outside this check.
- The hosted server already running on port `15101` was never contacted,
  restarted or stopped; all traffic went to the instance on `15102`.

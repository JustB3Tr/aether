# Aether 6.0 HTTP headers audit

Scope: the running instance at `http://127.0.0.1:15101` (Aether `6.0.0`, `deployment=hosted`,
plain HTTP on loopback), cross-checked against the code that sets each header. This is a
header/CSP/cookie/CORS audit, not a penetration test.

Tool: `node tools/headers-audit.mjs [--base=http://127.0.0.1:15101]`. The tool signs in as
`verify@example.test` (override with `AETHER_AUDIT_EMAIL` / `AETHER_AUDIT_PASSWORD`) to inspect
`Set-Cookie` and the authenticated proxy viewer, then revokes that one session. It is read-only
apart from that sign-in/sign-out.

## 1. Method

1. Capture status and headers with `curl -D -` and with the audit tool for `/`, `/app.js`,
   `/api/games`, `/api/auth/status`, `/health`, `/proxy-viewer` (anonymous and signed in),
   `/proxy-viewer.js`, `/aether-proxy-config.js`.
2. Sign in over HTTP and inspect `Set-Cookie`. The HTTPS branch was checked by re-running the
   login with `X-Forwarded-Proto: https` from the trusted loopback peer (the only way to make
   `requestOrigin` report `https:` on this instance) and by reading `server/auth.js`.
3. Probe CORS: `OPTIONS /api/games` with and without a foreign `Origin`.
4. Probe error bodies: 400 (bad JSON, missing artwork URL), 401 (anonymous API and login),
   403 (foreign origin), 404 (unknown API and unknown page).
5. Read `server/app.js`, `server/static.js`, `server/proxy.js`, `server/auth.js`, `server.js`
   and compare each observed header with the code path that emits it.

## 2. Header matrix

`CSP` is `shell` (full document policy), `frame-ancestors` (proxy viewer) or `none`.
`X-Frame-Options` is never sent (see finding F9).

| Endpoint | Status | CSP | XCTO | Referrer | Permissions | HSTS | COOP | CORP | Cache-Control |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `GET /` | 200 | shell | nosniff | same-origin | yes | no | same-origin | same-origin | `no-cache` |
| `GET /app.js` | 200 | none | nosniff | same-origin | yes | no | same-origin | same-origin | `public, max-age=3600, stale-while-revalidate=86400` |
| `GET /api/games` | 200 | none | nosniff | same-origin | yes | no | same-origin | same-origin | `public, max-age=60, stale-while-revalidate=600` |
| `GET /api/auth/status` | 200 | none | nosniff | same-origin | yes | no | same-origin | same-origin | `no-store` |
| `GET /health` | 200 | none | nosniff | same-origin | yes | no | same-origin | same-origin | `no-store` |
| `GET /proxy-viewer` (anonymous) | 401 | none | **missing** | **missing** | **missing** | no | **missing** | **missing** | `no-store` |
| `GET /proxy-viewer` (signed in) | 200 | frame-ancestors `'self'` | nosniff | same-origin | yes | no | same-origin | `cross-origin` | `no-store` |
| `GET /proxy-viewer.js` | 200 | none | nosniff | same-origin | yes | no | same-origin | same-origin | `public, max-age=3600, stale-while-revalidate=86400` |
| `GET /aether-proxy-config.js` | 200 | none | nosniff | same-origin | yes | no | same-origin | same-origin | `no-store` |
| `GET /api/profile` (anonymous) | 401 | none | nosniff | same-origin | yes | no | same-origin | same-origin | `no-store` |
| `GET /api/nope` | 404 | none | nosniff | same-origin | yes | no | same-origin | same-origin | `no-store` |
| `GET /api/artwork` (no URL) | 400 | none | nosniff | same-origin | yes | no | same-origin | same-origin | `no-store` |
| `POST /api/auth/login` (bad JSON) | 400 | none | nosniff | same-origin | yes | no | same-origin | same-origin | `no-store` |
| `OPTIONS /api/games` (foreign Origin) | 403 | none | nosniff | same-origin | yes | no | same-origin | same-origin | `no-store` |
| `GET /` + `X-Forwarded-Proto: https` | 200 | shell | nosniff | same-origin | yes | **no** | same-origin | same-origin | `no-cache` |
| `POST /api/auth/login` (valid) | 200 | none | nosniff | same-origin | yes | no | same-origin | same-origin | `no-store` |
| `POST /api/auth/logout` | 200 | none | nosniff | same-origin | yes | no | same-origin | same-origin | `no-store` |

No `Server` or `X-Powered-By` banner is sent (`app.disable('x-powered-by')`, `server/app.js:82`).

### Shell CSP (`GET /`)

```
default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline';
img-src 'self' https: http: data: blob:; font-src 'self'; connect-src 'self';
frame-src 'self' https: http: blob:; media-src 'self' https: http:;
worker-src 'self' blob:; object-src 'none'; base-uri 'none';
form-action 'self'; frame-ancestors 'none'
```

What it allows:

- Scripts only from this origin, no `unsafe-inline`, no `unsafe-eval`. `public/index.html` has no
  inline scripts (three external `<script src>` tags), so this is coherent.
- Inline **styles** are allowed. This is currently required: `public/app.js` renders many
  `style="..."` attributes, and the server-rendered maintenance and 404 pages use inline style
  attributes/blocks. There are no inline scripts.
- Images may come from any `http:`/`https:` host (game logos), frames may embed `http:`/`https:`
  game pages, media may come from `http:`/`https:`.
- `object-src 'none'`, `base-uri 'none'`, `form-action 'self'`, `frame-ancestors 'none'` close the
  usual injection sinks. `worker-src 'self' blob:` supports blob workers.

The shell CSP is only attached to HTML documents (`GET`, accepts HTML, path without a dot, not
`/api/` or `/health`) at `server/app.js:93-100`. Static JS, JSON and API responses deliberately do
not get it; proxy engine workers enforce their own response policy and legitimately need `eval`
(comment at `server/app.js:95-98`).

## 3. Cookies

Sign-in over HTTP (`POST /api/auth/login`, `verify@example.test`):

```
Set-Cookie: aether_session=<token>; Max-Age=2592000; Path=/; Expires=...;
            HttpOnly; SameSite=Lax
```

| Attribute | HTTP (observed) | HTTPS (code + forwarded-proto probe) |
| --- | --- | --- |
| Name | `aether_session` | `__Host-aether_session` |
| HttpOnly | yes | yes |
| SameSite | Lax | Lax |
| Secure | absent | present |
| Path | `/` | `/` |
| Domain | absent | absent |
| Max-Age | 30 days (`sessionDays`) | 30 days |

This matches `server/auth.js:19-20` and `:58-75`: `isSecure(req)` is true only when
`requestOrigin(req).protocol === 'https:'`, then the `__Host-` name and `Secure` are used. A
`__Host-` cookie is only valid with `Secure`, `Path=/` and no `Domain`, which the code satisfies.
The `Max-Age`/`Expires` pair is a persistent session cookie, not a browser-session cookie.

`SameSite=Lax` still sends the cookie on top-level cross-site GET navigations. The API gate
(`server/app.js:192-195`) plus `sameOrigin()` (`server/auth.js:77-81`) and the CSRF header check
(`server/auth.js:114-119`) cover the mutating endpoints.

## 4. CORS

- No `Access-Control-Allow-Origin` (or any `Access-Control-*`) header appears on any probed
  response. The 6.0 server has no CORS middleware (only the archived 5.x file does).
- `OPTIONS /api/games` without an `Origin` returns `204` with
  `Allow: GET,HEAD,POST,PATCH,DELETE,OPTIONS`.
- `OPTIONS /api/games` with `Origin: https://evil.example` returns `403`
  `{"error":"API requests must come from this Aether origin"}`.
- `GET /api/games` with the same foreign Origin also returns `403`.

So the API is same-origin only by construction; there is no wildcard and no
`Access-Control-Allow-Credentials`. Cross-origin JS cannot read responses.

## 5. Error responses

| Probe | Status | Body |
| --- | --- | --- |
| `GET /proxy-viewer` anonymous | 401 | `Sign in to use the Aether Browser` (text, no Content-Type) |
| `GET /api/profile` anonymous | 401 | `{"error":"Sign in to continue"}` |
| `POST /api/auth/login` wrong password | 401 | `{"error":"Email or password is incorrect"}` |
| `GET /api/nope` | 404 | `{"error":"Unknown API route"}` |
| `GET /api/artwork` no URL | 400 | `{"error":"Catalog artwork URL is required"}` |
| `POST /api/auth/login` bad JSON | 400 | `{"error":"Request body must contain valid JSON"}` |
| `GET /nope` | 404 | static HTML "Not found" page |

No stack trace, filesystem path, module name, SQL/JSON internals, session token or password hash
was observed. The error handler (`server/app.js:341-351`) only exposes `error.expose` messages,
maps parser errors to fixed text, logs 500s server-side and returns
`{"error":"The request could not be completed"}` otherwise. The 500 branch was not reachable in a
read-only audit; it was reviewed in code. 429 was not forced deliberately (it would burn the
instance's shared rate-limit budget).

## 6. Proxy viewer (third-party content)

The viewer is served at `/proxy-viewer` only after a session check
(`server/proxy.js:154-168`). Headers when authenticated:

```
Content-Security-Policy: frame-ancestors 'self'
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Resource-Policy: cross-origin
Cache-Control: no-store
X-Content-Type-Options: nosniff
Referrer-Policy: same-origin
Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=(), usb=()
```

- There is **no COEP** here, deliberately: `server/proxy.js:173-175` explains that
  `require-corp` blocks the nested Ultraviolet/Scramjet frame in current Chromium and the default
  transports do not need `SharedArrayBuffer` isolation.
- The CSP only restricts framing. It has no `default-src`, `script-src`, `object-src` or
  `base-uri`; this is the one document where the shell CSP is replaced
  (`server/proxy.js:177`).
- The proxied site is loaded in
  `<iframe sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals
  allow-downloads allow-pointer-lock" allow="fullscreen; autoplay; clipboard-read;
  clipboard-write; gamepad">` (`public/proxy-viewer.html:14`). `allow-scripts` plus
  `allow-same-origin` is the documented sandbox-escape combination for same-origin content; here
  the proxied content is intentionally same-origin with the app on a hosted deployment. The
  sandbox is defense-in-depth, not an origin boundary. The `allow` attribute grants clipboard
  read/write and gamepad, which the `Permissions-Policy` header does not revoke (the header only
  covers camera, microphone, geolocation, payment, USB).
- `CORP: cross-origin` lets other origins load this document as a subresource; framing is still
  blocked by `frame-ancestors 'self'` (plus the configured app origin when `AETHER_APP_ORIGIN`
  is set; it is not set on this instance).

This matches the accepted risk in `docs/aether-6.0/SECURITY.md` (proxy shares the app origin:
proxied content can read same-origin GET responses and the CSRF value, but not the HttpOnly
cookie, and mutations need the CSRF header).

## 7. Findings

Ranked by risk; none is a confirmed exploitable vulnerability in the HTTP layer.

| # | Severity | Finding | Evidence | Recommendation |
| --- | --- | --- | --- | --- |
| F1 | Medium | Anonymous proxy requests bypass **all** Express security headers. `server.js:24-29` rejects `/proxy-viewer`, engine and bare paths on the raw `http` response before `aether.app` runs, so the 401 has only `Cache-Control`, `Date`, `Connection`, `Content-Length` and no `Content-Type`. | `curl -D - /proxy-viewer` vs `server/app.js:87-105` | Set the baseline headers (or at least `nosniff`, `Referrer-Policy`, `Content-Type: text/plain; charset=utf-8`) in the raw-server 401 branch, or let Express handle the gate. |
| F2 | Medium | The proxy viewer CSP is `frame-ancestors` only. A privileged document that loads proxy engine code has no `default-src`/`script-src`/`object-src`/`base-uri` restriction. | `server/proxy.js:177`; authenticated `GET /proxy-viewer` | Add a narrow policy that still allows the engines (`script-src 'self' blob:`, `worker-src 'self' blob:`, `connect-src 'self'`, `object-src 'none'`, `base-uri 'none'`) or record an explicit threat-model justification. |
| F3 | Low | HSTS is gated on `config.production` (`NODE_ENV === 'production'`), not on the request being HTTPS. A hosted HTTPS deployment that forgets `NODE_ENV=production` gets no HSTS. This instance is `deployment=hosted` but shows no HSTS even with `X-Forwarded-Proto: https`, so production mode is off. | `server/app.js:101-103`, `server/config.js:22-36`; forwarded-proto probe | Key HSTS on `req.socket.encrypted \|\| trusted x-forwarded-proto === https` regardless of `NODE_ENV`, or assert production mode for hosted HTTPS. Consider `preload` only after confirming every subdomain is HTTPS. |
| F4 | Low | `style-src 'unsafe-inline'` is broader than necessary in CSP3 terms: only style **attributes** are needed, not inline `<style>` elements. | `server/app.js:99`; style attributes in `public/app.js`; maintenance page inline `<style>` | Split into `style-src 'self'; style-src-attr 'unsafe-inline'` (or nonce the maintenance page) once the maintenance page is the only inline `<style>`. |
| F5 | Low | The shell CSP allows `http:` sources for images, frames and media. On an HTTPS deployment this permits insecure subresources (browsers block/upgrade mixed active content, but it weakens the policy and leaks requests). | `server/app.js:99` | Use `https:` only in production, keep `http:` for local development. |
| F6 | Info | The proxy iframe sandbox includes both `allow-scripts` and `allow-same-origin`, so it is not an isolation boundary for same-origin proxied content; it also grants popups, modals, downloads and clipboard. | `public/proxy-viewer.html:14` | Document the threat model; consider removing `allow-same-origin` only if the engine can still function (it likely cannot). |
| F7 | Info | HTML 404 responses for paths containing a dot (for example `/nope.txt`) do not get the shell CSP because the middleware skips paths with a dot. The page has no scripts, so impact is minimal. | `server/app.js:93-94`; `curl -D - /nope.txt` | Apply CSP to every response with an HTML content type, or accept as-is. |
| F8 | Info | `Cross-Origin-Resource-Policy: cross-origin` on the viewer document allows cross-origin subresource embedding (framing is separately blocked). | `server/proxy.js:176` | Confirm this is required; `same-origin` would be tighter if nothing cross-origin consumes the document. |
| F9 | Info | No `X-Frame-Options` is sent anywhere. This is fine for modern browsers because `frame-ancestors` is set, but legacy clients (IE11) ignore CSP. | all responses | Optional: add `X-Frame-Options: DENY` (or `SAMEORIGIN` for the viewer) if legacy support matters. |

### Verified good

- `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`,
  `Permissions-Policy` and `Cross-Origin-Opener-Policy: same-origin` on every Express response.
- HSTS **absent** on `http://` (correct; browsers ignore it on HTTP anyway), and no
  `includeSubDomains` risk on this instance.
- No CORS wildcard; foreign-origin API requests are rejected 403 before routing.
- Session cookie is HttpOnly, SameSite=Lax, Path=/, no Domain, Secure only on HTTPS with the
  `__Host-` prefix.
- Cache-Control is coherent: HTML `no-cache`, API `no-store` (with the public catalog explicitly
  `max-age=60`), immutable-ish static assets 1 hour with `stale-while-revalidate` and `?v=`
  downgraded to `no-cache`. There are no content-hashed asset filenames, so nothing is cached
  forever.
- Error bodies do not leak stack traces, paths or secrets.
- Artwork proxy responses add `Content-Security-Policy: sandbox; default-src 'none';
  style-src 'unsafe-inline'` (`server/artwork.js:147-149`).

## 8. Code cross-reference

| Header | Code |
| --- | --- |
| `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, COOP, CORP | `server/app.js:87-92` |
| Shell CSP + the HTML-only condition | `server/app.js:93-100` |
| HSTS | `server/app.js:101-103` |
| Proxy viewer CSP/COOP/CORP | `server/proxy.js:170-179` |
| Anonymous proxy 401 (headers bypassed) | `server.js:24-29` |
| `Set-Cookie` names/flags | `server/auth.js:19-20`, `:58-75`; login `:260-271`; logout `:273-278` |
| API `Cache-Control: no-store` and origin gate | `server/app.js:192-204` |
| `/api/games` public cache | `server/app.js:209-213` |
| HTML/static cache policy | `server/static.js:29-38` |
| 404 and error handler | `server/app.js:325-351` |
| Artwork response CSP | `server/artwork.js:147-149` |
| COEP on Rammerhead responses | `server.js:36` |

## 9. Caveats

- The instance runs plain HTTP on loopback. HSTS and the `Secure`/`__Host-` cookie branch were not
  observed over real TLS; they were checked in code and with one `X-Forwarded-Proto: https`
  request from the trusted loopback peer (which returned
  `__Host-aether_session=...; Secure; HttpOnly; SameSite=Lax; Path=/`).
- HSTS did not appear even with the forwarded proto header, which implies `NODE_ENV` is not
  `production` on this process. That is a deployment-mode observation, not a header bug on HTTP.
- The 429 and 500 branches were not forced (shared rate-limit budget; no read-only trigger).
  Their code paths were reviewed instead.
- Header values such as `ETag`, `Last-Modified`, `Date` and `Content-Length` vary per run and are
  omitted from the analysis except where relevant.
- A CDN or reverse proxy in front of a real deployment can add or strip headers (for example
  HSTS or `Server`); this audit covers only what the Aether process emits.

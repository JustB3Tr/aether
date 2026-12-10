# Aether 6.0 optimization audit

Status: **in progress**. This document records measured baselines, concrete fixes and the
evidence for each one. It is intentionally updated over multiple passes rather than claiming a
one-shot review of every line.

## 1. Method

1. Inventory every JavaScript module and line count.
2. Record a green test baseline, dependency audit and coverage report.
3. Review low-coverage or high-risk modules first: storage, static delivery, artwork, reports,
   proxy upgrade handling.
4. Fix only issues with a clear correctness, security or efficiency benefit.
5. Add a regression test or a measured before/after for every change.
6. Re-run the full suite and coverage report.
7. Defer a Rust rewrite until the Node baseline shows a real bottleneck.

## 2. Baseline (start of the pass)

| Metric | Value |
| --- | --- |
| JS/MJS modules | 52 |
| Source lines | 6,498 |
| Tests | 43 passing |
| Line coverage | 74.50% |
| Branch coverage | 71.76% |
| Function coverage | 66.94% |
| Hosted dependency audit (`npm audit --omit=optional`) | 0 vulnerabilities |

Lowest line coverage: artwork 20.00%, static delivery 44.44%, reports 44.44%, auth 62.59%,
proxy 72.95%.

## 3. Fixes in this pass

### 3.1 Proxy WebSocket upgrades now enforce the same policy as HTTP

The HTTP proxy routes checked the account session, the admin browser flag and the expected
origin. WebSocket upgrades bypass Express middleware and only checked the session. A signed-in
user could still upgrade to Wisp/Bare/Rammerhead after an administrator disabled the browser, or
from an unexpected origin.

- Added `security/upgrade-guard.js` with a pure authorization decision.
- `server/proxy.js` applies it before Wisp, Bare or Rammerhead upgrades.
- Added unit tests and an HTTP integration test (anonymous `401`, disabled browser `403`).

Commit: `16d109d`.

### 3.2 Storage layer

- Removed an unused `queues` map and a per-call dynamic import from `server/store.js`.
- `server/profile.js` startup now scans up to 10,000 profile files with a bounded 32-worker pool
  instead of one blocking `stat` at a time. Missing files are skipped safely.
- A sync where every key is rejected as stale no longer rewrites the profile file. This makes
  retries genuinely idempotent and avoids unnecessary disk I/O.

Regression tests cover 80 indexed profiles, indexed byte totals, and an unchanged file mtime
after a fully rejected sync.

### 3.3 Artwork service

- Removed a second, hand-written IP classifier and reused the hardened `publicAddress` from
  `security/public-guard.js`. The two implementations had already diverged in scope, and two
  security classifiers are one too many.
- Injected the image fetcher and clock so cache expiry, failure backoff and request coalescing
  are testable without network access.
- Added tests for URL validation, allowlisting, gzip-independent cache hits, conditional `304`,
  24-hour expiry, 60-second failure backoff, and one upstream request for concurrent callers.

Coverage moved from 20.00% to 54.49% line / 86.36% branch.

### 3.4 Reports

- Repaired `nextId` when a stored document is legacy or partially written, preventing `NaN` ids.
- Added tests for persistence, newest-first pagination and clamping, status resolution, the
  `404` path, control-character sanitization, field truncation, and the 5,000-report cap.

Coverage moved from 44.44% to 100.00% line.

### 3.5 Static delivery verification

Added tests for Brotli and gzip negotiation, ETag/304 handling, HEAD requests, immutable cache
policy, small-file fallback, range fallback, non-GET fallback, and encoded path traversal.

Coverage moved from 44.44% to 95.56% line.

### 3.6 Honest load test

`tools/load-test.mjs` used to request the account-gated `/api/games` without a session, so most
API requests were expected 401s counted as errors. The API path is now included only when
`AETHER_LOAD_COOKIE` is supplied.

### 3.7 Authentication review

Reviewed `server/auth.js` end to end and fixed:

- Registration scheduled verification mail **after** sending the 201 response but still inside
  the route's try/catch. A late failure could call `next(error)` on a finished response. The mail
  work is now isolated in its own async block with its own catch.
- `/api/auth/recovery` consumed the single-use recovery code before validating the new password.
  A weak password burned the code. Password policy is now checked first.
- The Google OIDC callback discarded the result of `applyConfiguredRoles`, so a newly promoted
  admin could receive a session built from the stale account object. The updated account is now
  used.
- Passkey login options included stored credentials for any existing email, even one outside the
  invite list, leaking account/passkey existence. Only an eligible account contributes
  `allowCredentials` or a challenge account id.
- Google linking checked only the client id (not the secret), re-created `createHash` with a
  dynamic import, and did not prune expired OIDC states. All three are corrected.
- Removed the unused `accountSummary` helper.

Added `test/auth.test.mjs` for session listing/revocation/logout-all, recovery-code retention,
password-change reauthentication and session rotation, OIDC PKCE start plus fail-closed callbacks,
and passkey RP-ID rejection on an IP origin.

Auth coverage moved from 62.59% to 71.96% line (68.79% branch, 74.07% functions).

### 3.8 OIDC and email callbacks were blocked by the API origin gate

The API gate is mounted at `/api`, so Express strips that prefix from `req.path`. The cross-site
exemption compared `req.path` to `/api/auth/oidc/google/callback`, which could never match. A
top-level Google sign-in callback was therefore rejected with
`API requests must come from this Aether origin` before the OIDC handler ran. The exemption now
uses `req.originalUrl`, and a regression test proves the callback and email-verification links
reach their own token/state checks while a cross-site request to `/api/games` is still blocked.

### 3.9 SPA fallback narrowed

Live Caddy logs showed scanner probes such as `/server`, `/about` and `/console/` receiving the
SPA shell with HTTP 200. The client uses hash routing, so only `/` and `/index.html` need the
shell. Every other unknown path now reaches the 404 handler. This reduces misleading 200
responses and wasted bandwidth. Regression assertions were added to `test/http.test.mjs`.

### 3.10 The hosted browser became a real, session-gated proxy browser

The live instance reported `proxyEnabled:false`, so the Browser page was a wall of direct links
and games could not play in-app. The proxy packages were also excluded from the published image.
That contradicted the product: a browser should open any address inside the app.

- `server.js` imports the proxy in a guarded dynamic import for every deployment; a slim image
  without the packages still boots and logs why.
- `server/app.js` mounts the router without the `!config.hosted` guard, enforces the app origin
  when no separate proxy origin exists, and fails closed on viewer paths only when the proxy is
  absent. `config.proxyEnabled` now reflects the mount.
- `server/catalog.js` derives `canProxy` from the installed proxy instead of the deployment name,
  so all 205 remote titles play in the browser while the 26 Originals stay archived.
- `Dockerfile` and `publish-image.yml` build with `AETHER_INCLUDE_PROXY=1`.
- The client Browser view gained back/forward/reload/home, an address bar that accepts a URL or a
  search, engine selection, persisted history, `Ctrl+L`, `Alt+Arrow` and a start page.
- Game pages no longer auto-embed a third-party page; they offer Play in the browser, the
  original source and copy-link.
- The viewer, engine assets and upgrades still return `401` without a session; tests assert both
  the anonymous and signed-in states.

Residual risk S7 (same-origin proxied content) is documented in `SECURITY.md`.

## 4. Verification after this pass

| Check | Result |
| --- | --- |
| `npm test` | **60 pass, 0 fail** |
| Line coverage | **81.77%** (from 74.50%) |
| Branch coverage | **73.31%** (from 71.76%) |
| Function coverage | **75.41%** (from 66.94%) |
| `npm audit --omit=optional` | 0 vulnerabilities |
| Reports | 100.00% line |
| Static delivery | 95.56% line |
| Artwork | 54.49% line |
| Authentication | 71.96% line |
| Accounts | 88.26% line |
| App shell/routes | 82.30% line |
| Upgrade guard | 100.00% line / branch / functions |

### Node memory baseline (for the Rust question)

Measured with `tools/load-test.mjs` against a local hosted instance, 20 concurrent synthetic
clients for 10 seconds, public shell assets only:

```text
Requests 41172, throughput 4116.8 req/s
/                n=13899 p50=1.5ms p95=3.7ms  p99=6.1ms  errors=0
/styles/app.css  n=13698 p50=4.0ms p95=10.2ms p99=15.6ms errors=0
/app.js          n=13575 p50=6.2ms p95=15.5ms p99=22.6ms errors=0
RSS before load: 81.7 MB
RSS after load:  98.0 MB
```

## 5. Rust experiment decision

**Not now.** The measured Node process uses about 98 MB RSS after a 10-second, 20-client load
and serves roughly 4,100 requests/second with single-digit-to-low-double-digit p95 latency. A
Rust rewrite would trade a working, tested auth/storage/product surface for a possible memory
reduction that is not yet the bottleneck.

A Rust spike becomes worth doing only if one of these is observed:

- sustained RSS above roughly 300 MB under the intended 4-user load, or
- a CPU-bound p95 above 100 ms after storage and rendering optimizations, or
- a single-core saturation that limits concurrent game/proxy sessions.

The first experiment should then be a narrow benchmark or one hot component, not a full port.

## 6. Remaining targets

- `server/auth.js` remaining uncovered branches: real passkey registration/authentication
  ceremonies, the Google token-exchange half of the OIDC callback, and account export/deletion.
- `server/proxy.js` engine-specific paths and Rammerhead/Wisp integration.
- `server/admin.js` uncovered error paths (accounts is now 88.26% line).
- Frontend `public/app.js` render cost and event-listener hygiene.
- Artwork network path (`fetchArtwork`) with an injected DNS/HTTP layer.
- A real ARM64 run once Oracle A1 capacity is available.

## 7. Reproduce

```powershell
npm test
node --test --test-force-exit --experimental-test-coverage test/*.test.mjs security/*.test.mjs
npm audit --omit=optional
```

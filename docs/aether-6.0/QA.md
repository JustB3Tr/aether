# Aether 6.0 QA evidence

All results below were produced in this repository. Screenshots are local evidence in
`.aether-6.0/shots/` (git-ignored) unless copied into a release packet.

## 1. Automated suites

| Suite | Command | Result |
| --- | --- | --- |
| 6.0 tests | `npm test` (`node --test --test-force-exit test/*.test.mjs security/*.test.mjs`) | **32 tests, 32 pass, 0 fail** |
| 5.x baseline (before archive) | `node --test public/arcade/tests/*.test.mjs public/tests/*.test.mjs` | 70 tests, 70 pass, 0 fail |
| Updater (before archive) | `python tools/test-updater.py` | 30 tests, OK |
| Syntax | `node --check server.js`, `node --check public/app.js` | pass |

6.0 coverage: password hashing/policy, account creation, duplicate email, session
validation/rotation/revocation/expiry, single-use recovery codes, passkey add/remove, role
change, legacy profile read without rewrite, per-key LWW conflicts, legacy import dry-run and
idempotency and cross-account rejection, save limits, catalog quarantine/dedupe/overrides,
hosted auth gate and CSRF, admin authorization, cross-account isolation, hosted fail-closed
routes, config validation for hosted/local production modes, trusted-proxy origin and IP
resolution, local proxy mounting, destination-guard rules, Google OIDC request wiring and
forged-state rejection, and the backup/restore drill.

## 2. Real-browser journeys

### Automated cross-browser harness (`tools/browser-check.mjs`, Playwright)

Run on 2026-12-09 against an in-process hosted 6.0 server with a fresh userdata directory:

| Engine | Console errors | axe WCAG A/AA violations | Overflow at 390/360/320 px | 200% text reflow | Reduced motion |
| --- | --- | --- | --- | --- | --- |
| Chromium 159 | 0 | 0 | 0 | pass | pass |
| Firefox 159 | 0 | 0 | 0 | pass | pass |
| WebKit 27.2 | 0 | 0 | 0 | pass | pass |

The harness registers an account through the UI, checks the three primary nav links, confirms
the games grid renders, scans Home, Games, Auth and Settings for WCAG A/AA (axe-core), and
checks Profile/Settings/Home/Games at 390, 360 and 320 px for horizontal overflow. A first run
found a real Firefox-only overflow on Profile at 320 px (long email in `.identity-row`); the
flex item now shrinks and wraps, and all three engines pass.

**Passkey ceremony (Chromium, CDP virtual authenticator): PASS** - add a passkey while signed
in, sign out, sign back in with "Use a passkey" (discoverable credential), reach Home.

### Manual checks (Brave/Chromium via the browse relay)

Observed on the local hosted instance (`127.0.0.1:15100`) and local proxy instance
(`127.0.0.1:15200`):

- Register through the UI, see ten recovery codes, continue to Home.
- Admin overview renders aggregated counts for an administrator; ordinary users receive 403
  from the API (covered by tests) and the UI shows a not-available state.
- Favorite a game, reload, and see it in the Home favorites rail and Profile counts.
- Switch theme through the account menu (light, dark, OLED) and verify the document theme.
- Keyboard: Tab order goes from the main landmark to the Home search, hero links, first game
  card and its favorite control; `/` opens the search dialog and focuses its input; Escape
  closes it and restores focus.
- Known noise, not app errors: Chrome's "unload is not allowed" permissions-policy deprecation
  warnings and browser-extension messages.
- Local browser: example.com rendered through **Ultraviolet** (visually verified "Example
  Domain"), and navigated through **Scramjet** and **Rammerhead**. The Rammerhead
  storage-listener `TypeError` was found and fixed.
- Representative catalog title `2048` through Ultraviolet: viewer reached the proxied
  document but no playable board appeared; recorded as unverified in the matrix.

### Catalog sampling in the local proxy (Playwright Chromium)

A first sampling run reported empty documents. Investigation with Playwright's frame API showed the real cause: the nested frame ended at `chrome-error://chromewebdata/` with `net::ERR_BLOCKED_BY_RESPONSE`, because `/proxy-viewer` sent `Cross-Origin-Embedder-Policy: require-corp` and current Chromium blocks the nested Ultraviolet frame under it. The COEP header was removed (the default Libcurl/Wisp transport does not need SharedArrayBuffer isolation), and example.com then rendered inside the proxy with real content ("Example Domain", title, ~2 KB of HTML). The viewer also no longer treats a Chrome error page as a successful document load; it shows a clear failure message.

Two earlier harness bugs were also found and fixed: reading `contentDocument` from the parent cannot see cross-origin frames (Playwright's frame API is used instead), and the new shell CSP was initially attached to worker scripts, blocking `/baremux/worker.js` (CSP is now limited to HTML documents).

Results of the re-run over the broader sample are recorded in `matrix-observations.json` and summarized in the release packet. Games that fail or cannot be inspected stay `unverified`; none is claimed playable.

Screenshots: `6-auth-desktop`, `6-recovery-codes`, `6-home-desktop`, `6-games-desktop`,
`6-player-desktop`, `6-browser-desktop`, `6-profile-desktop`, `6-settings-desktop`,
`6-admin-overview`, `6-browser-local-loaded`, `6-home-mobile`, `6-games-mobile`, plus the
16 `baseline/` 5.5.2 captures.

## 3. Responsive layout

Measured programmatically in Chromium, Firefox and WebKit at 1440x900 (desktop) and at
390x844, 360x800 and 320x800 (mobile) for Home, Games, Profile, Settings and Browser:
`document.documentElement.scrollWidth === innerWidth` on every route after the Profile fix,
mobile bottom navigation visible. Desktop checked at 1280x800 as well.

## 4. Accessibility

- axe-core WCAG 2.0/2.1/2.2 A and AA scans of Home, Games, Auth and Settings: **zero
  violations in Chromium, Firefox and WebKit**.
- Contrast audit of token pairs: text pairs pass WCAG AA (text 16.4:1, secondary 6.9:1, muted
  5.3:1 light; 16.6/7.8/5.4 dark; OLED similar). The muted tone was darkened after the first
  audit found 3.4-4.0:1 values.
- Landmarks (`header`, `nav`, `main`), skip link, visible focus ring, labelled controls,
  `aria-current`, `aria-pressed`, `role="switch"`, dialog semantics and an
  `aria-activedescendant` search combobox.
- 200% text size reflow passes in all three engines. A real screen-reader session was not
  performed; axe is automated evidence, not a substitute.

## 5. Performance (local machine, hosted shell)

Navigation timing on Home: DOMContentLoaded 105 ms, load 141 ms, FCP 116 ms, **LCP 284 ms**,
**CLS 0.001**. Targets are LCP <= 2.5 s and CLS <= 0.1; both pass locally. **INP was not
measured** (no field interaction data) and mobile-throttled conditions were not emulated.

Bundle: 140.8 KB raw / **34.7 KB gzip** for the entire shell (HTML, app JS, three CSS files,
theme init). No runtime framework or third-party client dependency.

## 6. Controlled load test

`node tools/load-test.mjs http://127.0.0.1:15100 20 12` - synthetic clients against Aether's
own shell/API only, no upstream games:

- 57,398 requests in 12 s (~4,783 req/s).
- `/` p50 2.5 ms, p95 5.4 ms, p99 14.3 ms, 0 errors.
- `/styles/app.css` p95 8.5 ms; `/app.js` p95 12.1 ms; 0 errors.
- `/api/games` p95 2.9 ms but **13,890 of 14,429 requests returned 429**: the per-IP API token
  bucket (300 burst, 20/s) intentionally throttles a single-IP flood. This measures the
  limiter, not multi-IP capacity. No upstream load testing was performed.

## 7. Hosted artifact separation

Docker (amd64, hosted): the image built from the 6.0 Dockerfile and ran as the unprivileged
`node` user. `/health` returned `{"ok":true,"version":"6.0.0","deployment":"hosted"}`,
`/api/games` returned 200, and `/proxy-viewer` returned 404.

Docker (arm64, hosted, QEMU emulation): image architecture `linux/arm64`; container `uname -m`
= `aarch64`, uid 1000 `node`; `/health` 200, `/api/games` 200, `/proxy-viewer` 404. Native
ARM64 hardware was not available, so this is preliminary evidence.

Docker (arm64, local, QEMU emulation): proxy stack included (`bufferutil` compiled for arm64);
`/health` 200 with `deployment: local`, and `/aether-config.js` reports `proxyEnabled: true`.

A clean install with `npm ci --omit=dev --omit=optional` (outside the project tree) contained
**0 `@mercuryworkshop` packages and no `ws`**, and booted: `/health` 200, `/api/games` 200,
`/proxy-viewer` 404, `/uv/sw.js` 404. The in-repo HTTP tests also assert 404 for
`/aether-proxy-config.js`, `/bare/`, `/wisp/`, `/rammerhead.js`, `/scramjet-sw.js`,
`/arcade/index.html` and `/tools/index.html`.

## 8. Backup/restore drill

Automated in `test/backup.test.mjs`: create a snapshot through the admin API, restore it
offline into a fresh directory, verify profile content, then tamper with a file and confirm
the restore aborts with `Checksum mismatch` and leaves the target unchanged. Measured drill
RTO for the small fixture: under one second. This is a synthetic drill, not a production
volume measurement.

## 9. Not verified (explicit)

- Full catalog playability (964 matrix rows; none verified playable end-to-end).
- Google OIDC with real Google credentials (no credentials provided).
- Real mobile devices and a real screen-reader session.
- Native ARM64 hardware (emulated arm64 images build and run).
- Multi-instance deployment, production traffic, and production backup volume.

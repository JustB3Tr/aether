# Aether 6.0 task checklist

Status: `[ ]` todo, `[~]` in progress, `[x]` done, `[!]` blocked/unverified, `[-]` not applicable.

## Phase 0 - facts and audit
- [x] Verify git status, branch, HEAD SHA, version
- [x] Create `aether-6.0` branch, preserve clean baseline
- [x] Read the Gigaprompt; record agent instructions
- [x] Validate Unslop provenance and instructions
- [x] Baseline checks: 70 JS tests and 30 updater tests passed
- [x] Baseline screenshots: 8 routes x desktop/mobile
- [x] Inventory routes, API, storage keys, catalog, dependencies
- [x] Persistent plan, checklist, baseline and log

## Phase 1 - foundation and archiving
- [x] Archive Originals, Focus, tools, old shell, legacy logos to `archive/5.x/`
- [x] Version 6.0.0; server module structure; atomic JSON store
- [x] Legacy profile preservation (additive schema 3, no rewrite on read) with fixtures
- [x] Proxy packages moved to optionalDependencies; hosted install boots with none

## Phase 2 - identity
- [x] Accounts: email/password (scrypt), recovery codes, session rotation/revocation/expiry
- [x] Passkey endpoints with exact origin/RP-ID validation and counter updates
- [x] Google OIDC: PKCE, state bound to browser cookie, nonce, JWKS issuer/audience checks
- [x] CSRF tokens, rate limits, generic errors, no token logging
- [x] OIDC linking rules; reauthentication for sensitive changes
- [x] Automated tests: login, rotation, recovery, expiry, passkeys, roles, isolation
- [!] Live passkey ceremony and Google OIDC with real credentials (not exercised)
  - Passkey ceremony now exercised end-to-end in Chromium with a CDP virtual authenticator (register, sign out, sign in, cleanup: `node tools/passkey-smoke.mjs --base http://localhost:15101`, 11/11 checks). A physical authenticator is still unverified.
  - Google OIDC was confirmed working on the live instance by the owner (2026-12-10).

## Phase 3 - data and API
- [x] Profile sync: schema version, saveMeta, documented LWW conflict rule, offline journal
- [x] Favorites, recents, settings, bookmarks, opt-in history, export/delete
- [x] Catalog quarantine/provenance/dedupe/admin overrides without deleting source
- [x] Broken-game reports
- [x] Admin API: roles, catalog, analytics, health, audit, flags, reports, backup
- [x] Local game copies and serving (2026-12-11): mirror tool, `/local-games` route behind the same auth as the proxy, catalog marks a title local only once its manifest exists, player prefers the copy and keeps the proxy as an escape hatch; credits in `GAME-CREDITS.md`, design in `LOCAL-GAMES.md`
- [x] Catalog scaled to 2,171 entries (1,922 served locally); `velara` dropped after repeated host outages (`tools/drop-source.mjs`)
  - 2026-12-10 admin browser journey (`tools/admin-journey.mjs`, isolated instance): 8/8 screens and 50/50 checks pass - roles, catalog quarantine/restore, report resolve, maintenance flag, backup checksum, audit trail, ordinary-user 403. See `ADMIN-JOURNEY.md`.
- [ ] Admin UI polish (found 2026-12-10): add a users search control (the API supports `?q=`) and make the catalog filter cover all 246 entries, not just the 120 rendered rows
- [x] Admin authorization tests (ordinary user 403; self-demotion blocked)
- [x] Catalog data audit (2026-12-10): 246 entries validated against the server semantics and both matrix CSVs; no high-severity issues (`CATALOG-DATA.md`)
- [ ] Catalog data hygiene: 30 apps lack explicit ids, `agar-io` returns 403 but stays listed, 29 stale ids in `game-matrix.csv`, missing `httpStatus`/`logoSource` metadata

## Phase 4 - frontend
- [x] Tokens: light, dark, OLED; system preference plus explicit override
- [x] Shell: Home/Games/Browser nav, account menu, mobile bottom nav
- [x] Home hero, search, continue/favorites rails, browser shortcut, empty states
- [x] Games grid, search, categories, sort, favorites, apps toggle, availability states
- [x] Player chrome, sandboxed direct embeds, launch panels, route choice, report
- [x] Browser: authenticated proxy browser on hosted and local, with back/forward/reload/home, address-or-search, engine choice and open-original (2026-12-10)
- [x] Profile and Settings (theme, motion, privacy, security, sessions, data)
- [x] Auth screens incl. recovery codes
- [x] Admin screens (overview, users, catalog, reports, flags, audit, backup)
- [x] Tools grid and Meme Soundboard (14 bundled original WAV clips, filters, recents,
      low default volume, Stop All, retrigger, 6-voice cap, stops on route change)
- [x] Private owner-only sound overlay (gitignored, excluded from images, empty in hosted)
- [x] Motion layer with reduced-motion support
- [~] Accessibility: axe WCAG A/AA scans pass in Chromium/Firefox/WebKit at 200% text and mobile widths; a real screen-reader session is untested
  - 2026-12-10 audit (`tools/visual-audit.mjs`, axe-core 4.14.1): 9 routes x 2 viewports x 3 themes plus 200% text, Firefox and WebKit spot checks. Four label-in-name (WCAG 2.5.3) patterns found and fixed in the app; re-run is **0 violations / 0 nodes** in every run (see `VISUAL-AUDIT.md`).
  - 2026-12-10 keyboard/semantics audit (`tools/a11y-keyboard.mjs`): 278 Tab stops, 0 without a focus indicator, 0 traps, reduced motion and 320 px reflow pass. Found and fixed a critical skip-link bug (the router destroyed the page on `#main`), missing h1s, a heading-level skip, low-contrast hero links and a weak address-bar focus cue. See `A11Y-KEYBOARD.md`.

## Phase 5 - proxy deployment
- [x] Deployment mode split; both modes mount the authenticated proxy when its packages are installed
- [x] Session-gated viewer/engine/upgrade paths covered by tests; slim install boots and fails closed
- [x] Hosted image includes proxy packages by default (`AETHER_INCLUDE_PROXY=1`); `0` keeps a slim artifact
- [x] Browser request audit: documented existing dedupe/session reuse/guards in `SECURITY.md` section 4b; no upstream
      CAPTCHA or traffic measurement performed
- [x] No CAPTCHA automation, identity rotation or fingerprint spoofing
- [x] Security headers audit (2026-12-10): 13 pass / 4 warn / 0 fail (`HEADERS-AUDIT.md`); fixed the anonymous proxy 401 header bypass, the proxy-viewer CSP (now full policy, not just frame-ancestors) and HSTS transport gating
- [ ] Accepted low header items: CSP `style-src-attr` split and https-only img/frame/media schemes in the production shell CSP

## Phase 6 - QA
- [x] Unit/integration tests (114 passing: 60 original + 54 added 2026-12-10 across 11 coverage files; see `TEST-COVERAGE.md`)
- [x] Hosted local smoke test
- [x] Local-mode verification (2026-12-10): guest browsing without a gate, proxy launch, archived 5.x 404s, route choice, save survives restart, launch analytics - 6/6 twice (`tools/local-mode-check.mjs`, `LOCAL-MODE.md`)
- [x] Restart persistence: automated drill re-boots on the same data directory and proves the saved profile and session survive (`test/persistence.test.mjs`)
- [x] Restore drill with checksum and tamper refusal
- [~] Browser journeys: desktop flows and all three engines observed; passkey/OIDC/Firefox/WebKit
      and real devices untested
- [~] Catalog matrix generated (1,346 rows); 182 entries sampled, 17 with an observed input
      effect, no game verified playable end-to-end
  - 2026-12-10 full sweep (`tools/playability-sweep.mjs`, serial run): all 246 entries probed through the proxy; 245 delivered a document, 1 blocked-or-empty. Of the 245: 12 bot challenges, 4 Google sign-in walls, 3 Ultraviolet error pages, 69 canvas/script shells with no body text. A frame load is not a gameplay verdict - see `PLAYABILITY-REPORT.md`.
- [x] Performance: LCP 284 ms, CLS 0.001 locally; INP unmeasured
- [x] Asset integrity (2026-12-10): 10,137 references checked, 0 failures - 118 local SVG covers, 128 remote logos, 26 icon-sprite refs, 14 bundled WAVs, fonts, CSS `url()`, favicon (`tools/asset-audit.mjs`, `ASSET-AUDIT.md`)
- [ ] Cleanup (found 2026-12-10): remove the 7 unused symbols from the icon sprite; the meme/private packs are MP4/M4A containers named `.mp3` (playback works, names are misleading)
- [x] Controlled load test with synthetic users
- [x] Screenshot index: 54 captures (9 routes x 2 viewports x light/dark/OLED) regenerated by `tools/visual-audit.mjs` in `.aether-6.0/shots-6.0/`

## Phase 7 - deployment readiness (no provisioning)
- [x] Oracle Always Free documentation fetched and quoted with date/URLs
- [x] Itemized $0 resource plan and risk analysis
- [x] ARM64 dependency analysis (bufferutil compiles; supported by the Dockerfile)
- [!] ARM64 image build/start (Docker daemon unavailable)
- [x] TLS/ACME, DNS, ingress, secret injection, least-privilege runbook
- [x] Backup/restore/rollback runbook and synthetic drill
- [x] License and dependency inventory (2026-12-10): 20 direct deps, 222 locked packages, 12 copyleft/reciprocal (optional proxy chain + MPL-2.0 axe-core), hosted audit 0 (`LICENSES.md`)
- [ ] Owner decision: add a software license and third-party notices - the repo currently ships only the sound-pack license

## Phase 8 - review and release candidate
- [x] Independent subagent review of diff, security, data, UX and tests
- [x] Fix critical/high/medium findings and rerun the suites (30/30 pass)
- [x] Final packet written (`RELEASE-CANDIDATE.md`), verdict NOT READY with gate table
- [x] Docs and runbook verification (2026-12-10): README quickstart ran end-to-end in a scratch copy, restore drill and slim install re-verified, `DEPLOYMENT.md`/`MIGRATION.md` corrections applied - see `RUNBOOK-REVIEW.md`
- [!] Native ARM64 hardware validation, full catalog playability, cross-browser/screen-reader checks; dependency-advisory disposition is done (`SECURITY.md` 4a, hosted audit 0)

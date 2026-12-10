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

## Phase 3 - data and API
- [x] Profile sync: schema version, saveMeta, documented LWW conflict rule, offline journal
- [x] Favorites, recents, settings, bookmarks, opt-in history, export/delete
- [x] Catalog quarantine/provenance/dedupe/admin overrides without deleting source
- [x] Broken-game reports
- [x] Admin API: roles, catalog, analytics, health, audit, flags, reports, backup
- [x] Admin authorization tests (ordinary user 403; self-demotion blocked)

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

## Phase 5 - proxy deployment
- [x] Deployment mode split; both modes mount the authenticated proxy when its packages are installed
- [x] Session-gated viewer/engine/upgrade paths covered by tests; slim install boots and fails closed
- [x] Hosted image includes proxy packages by default (`AETHER_INCLUDE_PROXY=1`); `0` keeps a slim artifact
- [~] Browser request audit: documented existing dedupe/session reuse/guards; no upstream
      CAPTCHA or traffic measurement performed
- [x] No CAPTCHA automation, identity rotation or fingerprint spoofing

## Phase 6 - QA
- [x] Unit/integration tests (15 passing)
- [x] Hosted local smoke test
- [x] Restart persistence: automated drill re-boots on the same data directory and proves the saved profile and session survive (`test/persistence.test.mjs`)
- [x] Restore drill with checksum and tamper refusal
- [~] Browser journeys: desktop flows and all three engines observed; passkey/OIDC/Firefox/WebKit
      and real devices untested
- [~] Catalog matrix generated (1,346 rows); 182 entries sampled, 17 with an observed input
      effect, no game verified playable end-to-end
- [x] Performance: LCP 284 ms, CLS 0.001 locally; INP unmeasured
- [x] Controlled load test with synthetic users
- [~] Screenshot index: desktop + mobile 6.0 captures; light/OLED screenshots partial

## Phase 7 - deployment readiness (no provisioning)
- [x] Oracle Always Free documentation fetched and quoted with date/URLs
- [x] Itemized $0 resource plan and risk analysis
- [x] ARM64 dependency analysis (bufferutil compiles; supported by the Dockerfile)
- [!] ARM64 image build/start (Docker daemon unavailable)
- [x] TLS/ACME, DNS, ingress, secret injection, least-privilege runbook
- [x] Backup/restore/rollback runbook and synthetic drill

## Phase 8 - review and release candidate
- [x] Independent subagent review of diff, security, data, UX and tests
- [x] Fix critical/high/medium findings and rerun the suites (30/30 pass)
- [x] Final packet written (`RELEASE-CANDIDATE.md`), verdict NOT READY with gate table
- [!] Native ARM64 hardware validation, full catalog playability, cross-browser/screen-reader checks, dependency-advisory disposition

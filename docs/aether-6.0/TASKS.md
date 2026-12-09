# Aether 6.0 task checklist

Status: `[ ]` todo, `[~]` in progress, `[x]` done, `[!]` blocked, `[-]` not applicable.
Update this file as work completes so an interrupted session can resume.

## Phase 0 - facts and audit
- [x] Verify git status, branch, HEAD SHA, version
- [x] Preserve clean baseline; create `aether-6.0` branch
- [x] Locate and read the Gigaprompt; record agent instructions
- [x] Validate the Unslop skill provenance and instructions
- [x] Run baseline checks (70 JS tests, 30 updater tests pass)
- [x] Capture baseline screenshots for all eight shell routes (desktop + mobile)
- [x] Inventory routes, API, storage keys, catalog, dependencies
- [x] Establish persistent plan, checklist and implementation log

## Phase 1 - foundation and archiving
- [ ] Archive Originals, Focus, tools and old shell under `archive/5.x/` with restoration notes
- [ ] Version 6.0.0; server module structure; JSON store with atomic writes and schema versions
- [ ] Legacy profile preservation and reversible migration with fixtures

## Phase 2 - identity
- [ ] Accounts: email/password (scrypt), recovery codes, session rotation/revocation
- [ ] Passkeys (WebAuthn) with origin/RP-ID validation
- [ ] Google OIDC (PKCE, state, nonce) when configured
- [ ] CSRF, rate limits, generic errors, no token logging
- [ ] Account-linking rules and reauthentication for sensitive changes
- [ ] Tests: recovery, logout, expiry, deletion, multiple passkeys, cross-account isolation

## Phase 3 - data and API
- [ ] Profile sync with stable IDs, schema version, timestamps, documented conflict rule
- [ ] Favorites, recents, preferences, bookmarks, opt-in browser history, export/delete
- [ ] Catalog service with quarantine, provenance, deduplication, admin overrides
- [ ] Broken-game report endpoint
- [ ] Admin API: roles, catalog, aggregates, health, redacted audit, flags, reports
- [ ] Admin authorization tests (ordinary user cannot reach any admin route)

## Phase 4 - frontend
- [ ] Design tokens: light, dark, OLED; system preference + explicit override
- [ ] Shell: Home, Games, Browser nav; account menu with Profile/Settings/Admin
- [ ] Home: cinematic hero, search, continue/favorites, browser shortcut, empty states
- [ ] Games: grid, search, filters, sort, favorites, availability states, quarantine display
- [ ] Player: immersive chrome, sandboxed embeds, fallback/quarantine, postMessage validation
- [ ] Browser: local proxy mode and hosted direct-link launcher, no bypass endpoints hosted
- [ ] Profile and Settings pages (theme, motion, privacy, security, sessions)
- [ ] Auth screens (sign in, create account, passkey, OIDC, recovery)
- [ ] Admin screens
- [ ] Motion with reduced-motion support; no layout shift; offscreen pause
- [ ] Accessibility: landmarks, labels, focus, contrast, 200% zoom, keyboard flows

## Phase 5 - proxy / hosted split
- [ ] Deployment mode: local keeps proxy stack; hosted mounts none of it
- [ ] Verify former proxy endpoints fail closed in hosted mode
- [ ] Browser request audit: dedupe, backoff, 429 Retry-After handling, cancellation
- [ ] No CAPTCHA automation, no identity rotation, no fingerprint spoofing

## Phase 6 - QA
- [ ] Unit/integration tests for all new modules
- [ ] Hosted-mode smoke test + restart persistence + restore/rollback drill
- [ ] Browser journeys at 1440x900, 1280x800, 390x844, 360x800
- [ ] Themes, reduced motion, keyboard, zoom 200%, WebKit/Firefox where possible
- [ ] Full catalog matrix (one row per game x method x platform), quarantine failures
- [ ] Performance: LCP/CLS/INP on local shell, bundle justification
- [ ] Controlled load test with synthetic users
- [ ] Screenshot index before/after

## Phase 7 - deployment readiness (no provisioning)
- [ ] Fetch current Oracle Always Free documentation and record limits
- [ ] Itemized $0 resource plan
- [ ] ARM64 analysis, multi-arch Dockerfile, native dependency check
- [ ] TLS/ACME, DNS, secret injection, firewall, least privilege runbook
- [ ] Backup/restore/rollback runbook with RPO/RTO drill on synthetic data

## Phase 8 - review and release candidate
- [ ] Independent subagent review of diff, security, UX, data, tests
- [ ] Fix defects and rerun affected suites
- [ ] Final packet: SHAs, inventory, change summary, screenshots, matrix, test output,
      security findings, performance, migration report, ARM64 evidence, Oracle cost plan,
      deployment and backup runbooks, known limitations, approval checklist

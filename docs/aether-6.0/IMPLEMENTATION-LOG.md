# Aether 6.0 implementation log

Append-only record. Each entry: date, phase, what changed, evidence, next step.

## 2026-12-08 - Phase 0 baseline

- Confirmed clean tree at `d13efe8` on `main`, version 5.5.2; created `aether-6.0`.
- Read the Gigaprompt (`C:\Users\brady\Downloads\AETHER_GIGAPROMPT.md`).
- Validated Unslop: local adaptation, upstream CC BY 4.0, pinned `8091f22`.
- `npm ci` succeeded; baseline JS suite 70/70 pass; updater suite 30/30 pass.
- Captured 16 baseline screenshots (8 routes x desktop/mobile) into `.aether-6.0/shots/baseline/`.
- Docker daemon unavailable in this session; ARM64 image build is a documented blocker, not a
  claimed success.
- Wrote `BASELINE.md`, `TASKS.md`, `PLAN.md`.
- Next: Phase 1 archiving and foundation.

## 2026-12-08 - Session checkpoint (owner shutdown)

Completed this session:
- 6.0 foundation: server/config.js, store.js, accounts.js (scrypt, sessions, recovery codes, passkeys, OIDC helpers), profile.js (legacy-compatible schema 3, LWW sync, import), catalog.js (quarantine/provenance/overrides), audit.js, analytics.js, reports.js, flags.js, admin.js, auth.js, proxy.js (local-only), static.js, artwork.js, app.js, new server.js entry.
- 6.0 frontend: public/index.html, app.js, theme-init.js, styles/tokens.css, app.css, motion.css (Home, Games, Player, Browser, Profile, Settings, Auth, Admin).
- 5.x Originals, Focus shell, tools, legacy logos archived to archive/5.x/.
- Proxy dependencies moved to optionalDependencies; hosted install verified to boot with 0 proxy packages and proxy routes returning 404.
- Tests: test/accounts, profile, catalog, http, backup (+helpers); npm test = 15 tests passing (last full run), node:test with --test-force-exit.
- Real-browser evidence: hosted auth/admin/favorites/themes with no console errors; local proxy loaded example.com via UV, Scramjet and Rammerhead (Rammerhead listener TypeError fixed by routing /rammerhead.js to the patched client).
- Docs: BASELINE.md, PLAN.md, TASKS.md, MIGRATION.md, SECURITY.md, DEPLOYMENT.md (Oracle limits verified 2026-12-08, $0 plan, ARM64 analysis), game-matrix.csv (964 rows).
- deploy/: docker-compose.yml, Caddyfile, aether.env.example. Dockerfile 6.0 multi-mode. tools/: catalog-matrix.mjs, load-test.mjs, restore-backup.mjs.

Still pending (resume here):
- Independent subagent review of diff/security/UX/data/tests; fix findings.
- ARM64 image build/start validation (Docker daemon was unavailable).
- Full catalog playability matrix (rows generated, all unverified; only representative engine loads observed).
- QA.md, RELEASE-CANDIDATE.md final packet.
- Optional: address body-parser/qs/ws advisories; passkey end-to-end browser test; OIDC live test.

## 2026-12-09 - Resumed session

- Docker daemon started; built the hosted image for linux/amd64 and linux/arm64.
- amd64 hosted image: runs as node, /health 200, /api/games 200, /proxy-viewer 404.
- arm64 hosted image (QEMU): aarch64, uid 1000 node, /health 200, /api/games 200, /proxy-viewer 404.
- Rejected IP-literal RP IDs for passkeys with a clear 400 (WebAuthn needs a domain or localhost).
- Regenerated the catalog matrix with the single observed 2048 row; wrote QA.md and RELEASE-CANDIDATE.md (verdict NOT READY).
- Apple Mac/ARM native validation still pending; emulation is preliminary only.

## 2026-12-09 - Independent review round

- Reviewer subagent audited the 6.0 diff read-only (no edits).
- Fixed: hosted production config contradiction (critical), single proxy-header/IP resolver + compose pinning, auth rate limits on the real client IP, one-time admin bootstrap + offline CLI, passkey reauth, OIDC link cookie/session check, password-change reauth, sync retry loop, 5.x meta aliases, missing catalog ids, hosted viewer files, admin flags enforcement, main-app CSP, async error paths, legacy import locking, cross-site verify/callback exemption, plus low-risk items.
- npm test now also runs the security suites: 30 tests pass.
- Rebuilt and smoke-tested the amd64 hosted image after the fixes.

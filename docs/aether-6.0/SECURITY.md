# Aether 6.0 security review

Scope: the 6.0 source in this repository, reviewed while implementing it. This is an
engineering review with tests, not an external penetration test.

## 1. Assets and trust boundaries

| Asset | Where | Boundary |
| --- | --- | --- |
| Account credentials, sessions, passkeys | `userdata/accounts`, `userdata/system/sessions.json` | Only the auth API touches them; cookies are HttpOnly |
| Profile saves | `userdata/<uuid>.json` | Every route checks the session account owns the profile |
| Admin controls | `/api/admin/*`, `#admin` | Role checked server-side on every request; UI hiding is not the control |
| Authenticated browser proxy | `server/proxy.js`, mounted wherever its optional packages are installed | Account session required on every viewer, engine and upgrade path; destination guard; admin `browser` flag; never anonymous |
| Third-party game content | iframes from remote origins | Sandboxed, isolated origin, no Aether cookies expected (credentialless where supported) |

## 2. Threat model and controls

| Threat | Control | Evidence |
| --- | --- | --- |
| Credential theft from DB | Memory-hard scrypt (N=65536, r=8, p=1), per-user salt, constant-time compare; no plaintext passwords or tokens stored | `test/accounts.test.mjs` |
| Session hijack/replay | 256-bit random token, only SHA-256 stored, HttpOnly SameSite=Lax cookie (`__Host-` on HTTPS), rotation on login/password change, revocation and session epoch | `test/accounts.test.mjs`, `test/http.test.mjs` |
| CSRF | Per-session token required in `x-aether-csrf` for every authenticated mutation, plus Origin and Sec-Fetch-Site checks and `x-aether-request` for all mutations | `test/http.test.mjs` (missing and wrong token both 403) |
| Account takeover via email linking | OIDC auto-links only when no account has that email; otherwise the user must sign in and link from Settings. Recovery codes are single use. No password recovery email without a verified token. | `server/auth.js` |
| Privilege escalation | Roles are server-side; ordinary users get 403 on every admin route; an admin cannot remove their own admin role | `test/http.test.mjs` |
| Cross-account data access | Profile is always `req.auth.account.profileId`; there is no client-supplied profile id on 6.0 routes | `test/http.test.mjs` (Alice/Bob isolation) |
| XSS in the shell | No `innerHTML` with untrusted values without `esc()`; CSP `script-src 'self'`, `object-src 'none'`, `base-uri 'none'`, no inline scripts | `server/app.js`, `public/app.js` |
| Malicious game embed | iframe `sandbox` without top-navigation or same-origin escape to Aether, `credentialless` for direct embeds, `postMessage` accepted only from the exact viewer window/origin/launch id | `public/app.js` message handler |
| SSRF via artwork | Only catalog URLs accepted; DNS resolved once and pinned; only public unicast addresses; bounded size, redirects and timeout; MIME/signature check | `server/artwork.js` |
| Proxy abuse | Destination guard blocks private/loopback/external-proxy chaining; port 80/443 only; per-IP request, connection and byte budgets; account session required on viewer, engine and WebSocket paths; admin `browser` flag; a slim image omits the proxy entirely | `server/proxy.js`, `security/public-guard.js`, `test/http.test.mjs` |
| Open redirect | OAuth callback is fixed; no user-supplied redirect target | `server/auth.js` |
| Passkey phishing | Exact `expectedOrigin` and RP ID from the configured origin; user verification required; counter checked | `server/auth.js` |
| OAuth forgery | PKCE S256, state, nonce, ID token signature via Google JWKS, issuer and audience checks | `server/auth.js` |
| DoS | Body limit 9 MiB, per-IP token buckets on API/auth/report/proxy paths, bounded queues and caches, timeouts | `server/*.js` |
| Supply chain | Exact dependency versions, lockfile, no secrets in the bundle; proxy packages are optional and omitted from slim installs | `package.json`, `package-lock.json` |

## 3. Findings

Severity reflects exploitability in the 6.0 configuration.

| # | Severity | Finding | Status |
| --- | --- | --- | --- |
| S1 | High (5.5.2) | No account authentication; profile UUID was a bearer capability | **Fixed** in 6.0 (accounts + server-side authorization) |
| S2 | High | Dependency advisories in the proxy chain (`ip` SSRF classification, `uuid` buffer bounds, `glob` ignore bypass via Hammerhead/RH) | **Accepted by the owner (2026-12-10)** - see the disposition in section 4a. The browser is account-gated, destination-guarded and rate-limited on every deployment. A public instance should keep registrations invite-only; the admin `browser` flag is the kill switch. A slim image built with `AETHER_INCLUDE_PROXY=0` omits the proxy and its audit is clean. |
| S3 | High | `body-parser`/`qs` DoS advisories (Express 4) | **Resolved** - the lockfile now resolves body-parser 1.20.9 and qs 6.16.2; `npm audit --omit=optional` reports **0 vulnerabilities**. A full image with the proxy still carries the proxy-chain advisories in S2. |
| S5 | Moderate | Email verification needs SMTP; without it accounts are not email-verified | **Open / documented** - recovery codes provide safe password recovery. A hosted launch that requires verified email must configure SMTP (OCI Email Delivery has a free monthly allowance). |
| S6 | Moderate | Third-party game embeds are unverified; a site can refuse framing or behave maliciously | **Open / by design** - sandbox, credentialless frames, external fallback, no Aether saves exposed to them. Not claimed playable until tested. |
| S7 | Moderate | The proxy shares the app origin: proxied content can read same-origin GET responses and the CSRF value returned by `/api/auth/status`. It cannot read the HttpOnly session cookie, and mutations still require the CSRF header plus Origin/Sec-Fetch-Site checks. | **Open / accepted for the hosted browser** - the owner asked for proxying on the live instance. Keep registrations restricted and use the `browser` flag to disable it. A separate proxy origin remains the durable fix. |
| S8 | Low | In-memory rate limits and sessions reset on restart | **Accepted** - single-instance design; sessions are persisted, rate buckets are not. |
| S9 | Low | Legacy local artwork had unrecorded provenance | **Mitigated** - legacy logos are not served in 6.0; monogram covers are generated instead, files preserved in the archive. |
| S10 | Low | Proxy WebSocket upgrades checked only the account session, not the admin browser flag or request origin | **Fixed** - `security/upgrade-guard.js` now requires a session, an enabled browser flag and the exact expected origin before Wisp/Bare/Rammerhead upgrades; unit tests added |

## 4. Verification performed

- Hosted install (`npm audit --omit=optional`): **0 vulnerabilities** (re-checked 2026-12-10).
- Full install including the optional proxy packages: **8 advisories (3 high, 5 moderate, 0
  critical)**, all inside the Rammerhead/Hammerhead chain; disposition in section 4a.
- Automated tests cover auth, CSRF, admin authorization, cross-account isolation, hosted
  proxy gating (401 anonymous, 200 signed in), config validation, proxy-header trust, proxy
  upgrade authorization and backup checksum/tamper refusal.
- Browser check: the hosted shell has no console errors; the proxy loaded example.com through
  Ultraviolet, Scramjet and Rammerhead.

## 4a. Dependency-advisory disposition (2026-12-10)

`npm audit` (full install) reports 8 advisories, all inherited from the optional Rammerhead
packages. The hosted artifact omits them and is clean. Each advisory and why it is accepted:

| Advisory | Chain | Why it is accepted here |
| --- | --- | --- |
| `ip` SSRF miscategorisation in `isPublic` (high) | `@rubynetwork/rh` -> `sticky-session-custom` -> `ip` | `ip` is used only to hash client addresses for Rammerhead session stickiness. Every proxy destination is instead checked by Aether's own guard (`security/public-guard.js`): DNS resolved fresh, public unicast addresses only, ports 80/443 only, no direct IPs, no UDP. |
| `uuid` missing buffer bounds check (moderate) | `@rubynetwork/rh` -> `uuid` | Requires calling v3/v5/v6 with an attacker-supplied `buf`; Rammerhead only generates ids without a caller-provided buffer. |
| `glob` ignore-pattern bypass (moderate) | `testcafe-hammerhead` -> `@electron/asar` -> `glob` | `@electron/asar` file globbing is packaging tooling; Aether passes no user input to it at runtime. |
| Aggregated `@rubynetwork/rh`, `rammerhead`, `sticky-session-custom`, `testcafe-hammerhead`, `@electron/asar`, `glob`, `ip`, `uuid` rows | - | The same three root advisories counted per dependent package. Upstream has no fixed release; accepted by the owner on 2026-12-10. |

Mitigations on top of the disposition: the whole proxy is behind the account session gate
(401 anonymously), the admin `browser` flag can disable it, and every route is rate-limited
and destination-guarded. Keep registrations restricted while the browser is enabled.

## 4b. Browser request audit (2026-12-10)

Read-only audit of `server/proxy.js`, `security/public-guard.js` and `security/upgrade-guard.js`;
no upstream CAPTCHA or traffic measurement was performed, and no fingerprint spoofing exists.

- **Session gate:** `/proxy-viewer`, engine assets and WebSocket upgrades all require the
  account session; the `browser` flag can return 403; a slim image 404s instead.
- **Rate and size budgets (per IP unless global):** HTTP requests 400 burst / 20 per s (global
  2000 / 200); Rammerhead session creation 6 burst / 10 per min (global 30 / 100);
  upgrades 10 burst / 20 per min; outbound bytes 32 MiB burst / 10 MiB per s (global 128 MiB /
  50 MiB); inbound 16 MiB burst / 4 MiB per s.
- **Connection limits:** at most 16 concurrent proxy upgrades per IP and 256 in total;
  60-minute connection lifetime; 5-minute idle timeout.
- **Destination guard:** private, loopback, link-local and non-public addresses refused;
  ports 80/443 only; UDP streams disabled; 16 streams per host and 64 in total; DNS TTL 0 so
  every connection re-resolves.
- **Session reuse:** the Rammerhead session for Poki is cached in `sessionStorage` for at most
  60 minutes and revalidated with `/sessionexists` before reuse; other sites get a fresh
  session. All proxied pages run in separate session storage from Aether itself.
- **No evasion features:** no CAPTCHA solving, no user-agent spoofing, no identity rotation.

## 5. Independent review round (2026-12-09)

A separate reviewer subagent audited the 6.0 diff read-only. Its findings and dispositions:

| Finding | Severity | Disposition |
| --- | --- | --- |
| Hosted production config was self-contradictory (could never start) | Critical | **Fixed** - validation branches by deployment; regression test added |
| Origin/client-IP resolution duplicated; auth trusted forwarded headers unconditionally; Caddy peers rejected | High | **Fixed** - one resolver shared with auth; compose pins Caddy and sets a trusted proxy IP; test added |
| Auth rate limits keyed to the proxy address (instance-wide lockout) | High | **Fixed** - auth uses the resolved client IP |
| Admin bootstrap could be claimed by the first registrant and repeated after demotion | High | **Fixed** - bootstraps once, only while no admin exists, recorded on disk; `tools/bootstrap-admin.mjs` is the recommended offline path |
| Passkey registration lacked reauthentication | Medium | **Fixed** - `requireReauth` on options and verify; fresh logins count as reauthentication |
| Google linking always failed and did not re-check the session | Medium | **Fixed** - state cookie set; callback requires the same signed-in account |
| Password-change UI never reauthenticated; passwordless accounts had dead ends | Medium | **Fixed** (client calls `/reauth` first, fresh sessions carry `reauthAt`); passkey-based reauth remains future work |
| Rejected sync changes retried forever | Medium | **Fixed** - rejected keys adopt the server value and leave the journal |
| 5.x `__meta__:<name>` keys were imported but inert | Medium | **Fixed** - aliases read and normalized into 6.0 keys |
| 30 app entries had no id (29 dropped, one `#play/undefined`) | Medium | **Fixed** - stable ids synthesized from name + URL hash |
| Hosted served `/proxy-viewer.html/.js/.css` | Medium | **Fixed** - prefix blocked |
| Split-origin local mode was documented but non-functional | Medium | **Fixed by documentation** - 6.0 is single-origin; templates no longer claim otherwise |
| Admin `registrations`/`browser` flags had no effect | Medium | **Fixed** - enforced in auth, proxy and client |
| No CSP on the main app despite the claim | Medium | **Fixed** - document CSP added |
| Async Express handlers without error paths | Medium | **Fixed** |
| Legacy import not serialized; claim race | Medium | **Fixed** - profile lock plus atomic claim document |
| Cross-site gate blocked email verification and OIDC callback | Medium | **Fixed** - narrowly exempted after their own token/state checks |
| Lower-risk items (recovery entropy, stale OIDC index, unused limits, store deadlock, nested checksum, missing restore tool, 429 lockout) | Low | Fixed where cheap; the remainder are documented limitations |

## 6. Launch blockers

1. ~~Address S2/S3 or formally accept them~~ - S2 accepted by the owner on 2026-12-10 for the authenticated browser; S3 resolved. Keep registrations restricted while the browser is enabled.
2. Configure SMTP if verified email is required (S5) - the owner may skip it; recovery codes cover resets.
3. Validate on native ARM64 hardware if the Oracle A1 path is retried (emulated arm64 build/start passed).
4. A real independent review must confirm this table before broad promotion.

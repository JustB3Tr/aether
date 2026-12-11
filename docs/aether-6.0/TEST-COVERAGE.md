# Automated test coverage expansion

Date: 2026-12-10
Baseline: 60 passing tests (`npm test`).
Final: **114 passing tests** (60 existing + 54 new), 0 failures.

No existing test or server file was modified. The new tests live in eleven
`test/<area>.coverage.test.mjs` files and only exercise public module surfaces or
HTTP behavior.

## What was untested before

The existing suites covered the happy paths of auth, accounts, profiles, reports,
catalog, static delivery, artwork caching, backups, email and the public guard. The
following real behavior had no direct test:

- **JSON store (`server/store.js`)** - no test at all: unsafe document ids, corrupt
  document quarantine, atomic writes/temp cleanup, per-path write serialization.
- **Config** - session-day clamping, access-mode validation, team-domain
  normalization, trusted-proxy parsing, admin email normalization, production local
  deployments.
- **Token buckets** - multi-token costs, fractional refill, capacity cap, backwards
  clock, idle-key eviction at `maxKeys`.
- **Accounts** - listing pagination/search/clamping, deletion index cleanup, OIDC
  relink/conflict, role filtering, recovery-code reissue invalidation, session epoch
  behavior with/without `keepSessions`, exact expiry boundary.
- **Profiles** - raw (unwrapped) changes, `null` deletion, `clearProfile`, legacy
  account adoption, checksum stability, corrupt document 503, import ownership
  errors, save-key limit on persist.
- **Catalog** - duplicate-id and generated-id handling, override allowlist and
  precedence, kind filters, digest determinism, unknown lookups.
- **Reports** - status filters, pages past the end, limit clamping, status
  normalization, resolution truncation.
- **Flags / audit / analytics** - non-boolean flag patches, persistence, detail
  redaction, rotation and corrupt-line tolerance, launch counting, pruning.
- **Artwork** - URL port/credential rejection, fragment normalization, ETag
  stability, saturated queue 503 and drain.
- **Auth over HTTP** - registration validation fields, case-insensitive login,
  CSRF-less logout, recovery-code reissue over HTTP, reauth window expiry/renewal,
  recovery rate limiting, single-use passkey challenges, cookie helper edges.
- **App wiring** - cross-site header rejection, missing `x-aether-request`,
  unknown API route, invalid JSON, oversized body, OPTIONS, quarantined game
  lookups, maintenance mode, admin role transition rules, flags/report/audit flow.

## New tests by area

### `test/store.coverage.test.mjs` (5)
- json store rejects document ids that could escape its root
- json store falls back for missing documents and lists only json ids
- json store preserves a corrupt document instead of deleting it
- json store serializes concurrent updates without losing writes
- json store writes atomically and keeps the previous document on a failed update

### `test/config.coverage.test.mjs` (5)
- session lifetime is clamped to one day through one year
- unknown deployment names are rejected
- access mode requires a bare team hostname and an audience
- trusted proxy IPs are trimmed and the bootstrap admin email is normalized
- production local deployments still need both distinct origins

### `test/limits.coverage.test.mjs` (4)
- token buckets refill fractionally, honor multi-token costs and cap at capacity
- token buckets never refill when the clock moves backwards
- token buckets evict idle keys before failing closed at maxKeys
- token buckets track independent keys and amounts default to one

### `test/accounts.coverage.test.mjs` (7)
- account listing paginates, searches and clamps its inputs
- deleting an account clears its email, passkey and oidc indexes
- oidc linking allows one account per identity and moves a relink
- role updates keep only known roles and never leave an account roleless
- reissuing recovery codes invalidates the previous set
- changing the password invalidates sessions unless they are kept
- session expiry is enforced exactly at the boundary

### `test/profile.coverage.test.mjs` (7)
- raw changes use the server clock and a null value deletes the save
- clearing a profile empties its saves and reports whether it existed
- ensureProfile adopts a legacy profile with no account id
- checksums are stable across key order and change with content
- a corrupt profile document fails closed with a 503
- legacy import rejects invalid keys, missing profiles and foreign ownership
- a profile cannot be persisted beyond the save-key limit

### `test/catalog.coverage.test.mjs` (4)
- duplicate ids are quarantined and missing ids are generated deterministically
- admin overrides are allowlisted and merged over the base entry
- an override cannot resurrect a naturally unavailable entry but can quarantine a good one
- kind filters, summary digests and unknown lookups behave

### `test/reports.coverage.test.mjs` (2)
- report listing filters by status and handles pages past the end
- resolving a report normalizes the status and bounds the resolution text

### `test/system.coverage.test.mjs` (4)
- flags ignore unknown keys and non-boolean values, and persist across instances
- audit entries redact sensitive detail fields and list newest first
- audit rotation keeps prior files and skips corrupt lines
- analytics counts valid launches, ranks games and prunes old days

### `test/artwork.coverage.test.mjs` (3)
- artwork rejects non-default ports and credentials, and strips fragments
- artwork etags are stable for identical bytes and differ for different bytes
- artwork fails fast when its queue is saturated and drains afterwards

### `test/auth.coverage.test.mjs` (7)
- registration validates email, password strength and confirmation
- login normalizes email case and logout requires a CSRF token
- reissued recovery codes invalidate the previous set over HTTP
- the reauthentication window expires and can be renewed
- recovery attempts are rate limited
- passkey challenges are single use and expire
- cookie helpers handle host prefixes and malformed values

### `test/http.coverage.test.mjs` (6)
- cross-site requests and header-less writes fail with specific errors
- unknown routes, invalid JSON, oversized bodies and OPTIONS are handled distinctly
- catalog lookups hide unknown and quarantined ids
- maintenance mode blocks users but keeps sign-in, admin and static assets reachable
- admin role changes validate confirmation, target and role values
- admin flags ignore non-boolean values and reports flow through the admin API

## Final counts

`npm test` tail:

```
ℹ tests 114
ℹ suites 0
ℹ pass 114
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
```

## Suspected bugs found

None. Every new test passes against unmodified server code.

Three behaviors looked surprising while writing the tests but are consistent and
safe, so they are asserted as-is rather than reported as bugs:

- `AETHER_SESSION_DAYS=0` yields 30 (the default), not 1, because `Number(x) || 30`
  treats zero as unset. Negative values still clamp to 1 and large values to 365.
- A store document id of `..` passes the id regex, but it maps to `...json`
  inside the store root, so there is no traversal. Actual traversal ids (`../x`,
  `a/b`, `a\b`) are rejected.
- `reports.list({ limit: -1 })` clamps to 1 rather than the default 25; `limit: 0`
  falls back to 25. This matches `Math.min(100, Math.max(1, Number(limit) || 25))`.

## Load-flake notes

None observed. The full suite passed in a single run alongside other agents'
work on the shared machine. During development three of the new tests failed on
their first run because of wrong expectations (session-day default, the `..`
document id, report limit clamping) - those were corrected in the tests, not
worked around as flakes.

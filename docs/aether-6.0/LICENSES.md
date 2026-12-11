# Aether 6.0 - Dependency, License and Third-Party Notice Inventory

Read-only inventory of the Aether 6.0 dependency tree. Nothing in `package.json`,
`package-lock.json`, `node_modules` or application code was modified to produce it.

- **Repository:** `aether-proxy` 6.0.0 (`C:\Users\brady\Projects\Aether`)
- **Inventory date:** 2026-12-10
- **Tools:** Node v24.14.1, npm 11.11.0 (Windows)
- **Locked packages (excluding the root):** 222
- **Direct packages:** 20 - 5 runtime, 13 optional (proxy chain), 2 dev

## 1. Method

Commands run from the repository root:

```text
npm ls --omit=optional --depth=0     # exit 0 (5 runtime + 2 dev shown)
npm ls --all                        # exit 0; only UNMET OPTIONAL DEPENDENCY utf-8-validate
npm audit --omit=optional --json     # exit 0
npm audit --json                    # exit 1 (8 advisories)
node -e "..."                       # license/repository extraction from package-lock.json
                                    # and each installed package.json
```

License and repository data come from `package-lock.json` first and from each
installed `node_modules/<pkg>/package.json` as fallback. `npm ls` reports the
versions recorded in the lockfile, so the table below uses lockfile versions;
the three packages whose installed files differ are called out in section 7.

## 2. Direct dependencies (20)

### Runtime dependencies (5)

| Package | Version | License | Repository |
| --- | --- | --- | --- |
| `@simplewebauthn/server` | 14.2.0 | MIT | github.com/MasterKale/SimpleWebAuthn |
| `express` | 4.22.3 | MIT | github.com/expressjs/express |
| `ipaddr.js` | 2.5.0 | MIT | github.com/whitequark/ipaddr.js |
| `jose` | 6.3.1 | MIT | github.com/panva/jose |
| `nodemailer` | 10.6.5 | MIT-0 | github.com/nodemailer/nodemailer |

### Optional dependencies - local proxy chain (13)

These are required only when the local browser proxy is included
(`AETHER_INCLUDE_PROXY`); a hosted/slim image omits them.

| Package | Version | License | Repository |
| --- | --- | --- | --- |
| `@mercuryworkshop/bare-mux` | 2.1.9 | MIT (LICENSE file; no `license` field) | not declared (Mercury Workshop) |
| `@mercuryworkshop/epoxy-transport-v2` (alias of `@mercuryworkshop/epoxy-transport`) | 2.1.28 | **AGPL-3.0-only** | not declared (Mercury Workshop; v3 declares `MercuryWorkshop/epoxy-transport`) |
| `@mercuryworkshop/epoxy-transport-v3` (alias of `@mercuryworkshop/epoxy-transport`) | 3.0.1 | **AGPL-3.0-only** | github.com/MercuryWorkshop/epoxy-transport |
| `@mercuryworkshop/libcurl-transport` | 2.0.5 | **AGPL-3.0-only** | github.com/MercuryWorkshop/CurlTransport |
| `@mercuryworkshop/proxy-transports` | 1.0.2 | MIT | github.com/MercuryWorkshop/proxy-transports |
| `@mercuryworkshop/scramjet` | 2.0.67-alpha.2 | **AGPL-3.0-only** | github.com/MercuryWorkshop/scramjet |
| `@mercuryworkshop/scramjet-controller` | 0.0.14 | **AGPL-3.0-only** | github.com/MercuryWorkshop/scramjet |
| `@mercuryworkshop/scramjet-utils` | 0.0.3 | **AGPL-3.0-only** | github.com/MercuryWorkshop/scramjet |
| `@mercuryworkshop/wisp-js` | 0.5.0 | **LGPL-3.0-or-later** | github.com/MercuryWorkshop/wisp-js |
| `@rubynetwork/rammerhead` | 1.3.6 | MIT | github.com/ruby-network/rammerhead |
| `@titaniumnetwork-dev/ultraviolet` | 3.2.10 | MIT | github.com/titaniumnetwork-dev/Ultraviolet |
| `@tomphttp/bare-server-node` | 2.0.6 | **GPL-3.0** | github.com/tomphttp/bare-server-node |
| `ws` | 8.23.1 | MIT | github.com/websockets/ws |

### Dev dependencies (2)

Used only by tooling under `tools/` (accessibility and visual audits), never by
`server/` or shipped browser code.

| Package | Version | License | Repository |
| --- | --- | --- | --- |
| `axe-core` | 4.14.1 | **MPL-2.0** | github.com/dequelabs/axe-core |
| `playwright` | 1.65.2 | Apache-2.0 | github.com/microsoft/playwright |

## 3. Notable transitive dependencies

| Package | Version(s) | License | Repository | Why it matters |
| --- | --- | --- | --- | --- |
| `@mercuryworkshop/epoxy-tls` | 2.1.18-1, 2.1.19-1 | **AGPL-3.0-only** | github.com/MercuryWorkshop/epoxy-tls | Native TLS transport under Epoxy |
| `libcurl.js` | 0.7.4 | **LGPL-3.0-or-later** | github.com/ading2210/libcurl.js | WASM curl under Libcurl transport |
| `@rubynetwork/rh` | 1.2.76 | MIT | github.com/binary-person/rammerhead | Rammerhead server core; imported directly by `server/proxy.js` |
| `testcafe-hammerhead` | 31.7.8 (overridden) | MIT | github.com/DevExpress/testcafe-hammerhead | URL rewriting; TLS-patched in postinstall |
| `sticky-session-custom` | 1.2.1 | MIT | github.com/binary-person/sticky-session-custom | Pulls the `ip` advisory |
| `ip` | 1.1.9 | MIT | github.com/indutny/node-ip | Advisory GHSA-2p57-rm9w-gvfp |
| `uuid` | 8.3.2 | MIT | github.com/uuidjs/uuid | Advisory GHSA-w5hq-g745-h8pq |
| `glob` | 7.2.3 | ISC | github.com/isaacs/node-glob | Advisory GHSA-c6wh-w8c3-cv3g |
| `@electron/asar` | 3.4.1 | MIT | github.com/electron/asar | Pulls `glob` into the proxy chain |
| `playwright-core` | 1.65.2 | Apache-2.0 | github.com/microsoft/playwright | Dev-only browser driver |
| `ws` | 7.5.14 | MIT | github.com/websockets/ws | Second copy nested under Hammerhead |
| `bufferutil` | 4.1.0 | MIT | github.com/websockets/bufferutil | Native optional `ws` helper |
| `parse-domain` | 8.4.0 | MIT | github.com/peerigon/parse-domain | Scramjet dependency |
| `is-ip` | 5.0.1 | MIT | github.com/sindresorhus/is-ip | Under `parse-domain` |
| `htmlparser2` | 12.0.0 | MIT | github.com/fb55/htmlparser2 | Scramjet HTML parsing |
| `meriyah` | 6.1.4 | ISC | github.com/meriyah/meriyah | Ultraviolet JS parser |
| `parse5` | 7.3.0 | MIT | github.com/inikulin/parse5 | Ultraviolet HTML parser |
| `tough-cookie` | 4.1.3 | BSD-3-Clause | github.com/salesforce/tough-cookie | Hammerhead cookie jar |
| `lru-cache` | 6.0.0, 7.18.3, 11.0.2 | ISC | github.com/isaacs/node-lru-cache | Three copies across the tree |
| `mime` | 1.4.1, 1.6.0, 2.6.0 | MIT | github.com/broofa/mime | Three copies across the tree |
| `uglify-js` | 3.19.3 | BSD-2-Clause | github.com/mishoo/UglifyJS | Rammerhead client build |
| `reflect-metadata` | 0.2.2 | Apache-2.0 | github.com/rbuckton/reflect-metadata | Under `@simplewebauthn/server` |
| `@peculiar/x509` | 2.2.0 | MIT | github.com/PeculiarVentures/x509 | Under `@simplewebauthn/server` |
| `tsyringe` | 4.10.0 | MIT | github.com/Microsoft/tsyringe | Under `@peculiar/x509` |
| `@fastify/deepmerge` | 3.2.2 | MIT | github.com/fastify/deepmerge | Scramjet controller |
| `rate-limiter-flexible` | 7.4.0 | ISC | github.com/animir/node-rate-limiter-flexible | Bare server |
| `dotenv` | 16.6.1 | BSD-2-Clause | github.com/motdotla/dotenv | Bare server |
| `source-map-support` | 0.5.21 | MIT | github.com/evanw/node-source-map-support | Bare server |
| `idb` | 8.0.4 | ISC | github.com/jakearchibald/idb | Ultraviolet / Scramjet |
| `crypto-md5` | 1.0.0 | BSD (variant unspecified) | - | Hammerhead |
| `callsite` | 1.0.0 | **UNKNOWN** | - | Hammerhead; no license field or file |
| `tslib` | 1.14.1, 2.8.1 | 0BSD | github.com/Microsoft/tslib | Two copies |

## 4. License distribution (222 locked packages)

| License | Packages |
| --- | ---: |
| MIT | 166 |
| ISC | 18 |
| BSD-2-Clause | 12 |
| AGPL-3.0-only | 8 |
| BSD-3-Clause | 4 |
| Apache-2.0 | 4 |
| UNKNOWN | 2 |
| LGPL-3.0-or-later | 2 |
| 0BSD | 2 |
| GPL-3.0 | 1 |
| MPL-2.0 | 1 |
| BSD (variant unspecified) | 1 |
| MIT-0 | 1 |

Permissive licenses dominate (MIT/ISC/BSD/Apache/0BSD/MIT-0 = 207 of 222).
Copyleft or reciprocal licenses account for 12 packages.

## 5. Copyleft and unknown-license flags

### Copyleft / reciprocal (12)

| Package | License | Exposure |
| --- | --- | --- |
| `@mercuryworkshop/epoxy-tls` (2 copies) | AGPL-3.0-only | Optional proxy chain |
| `@mercuryworkshop/epoxy-transport-v2` | AGPL-3.0-only | Optional direct dep |
| `@mercuryworkshop/epoxy-transport-v3` | AGPL-3.0-only | Optional direct dep |
| `@mercuryworkshop/libcurl-transport` | AGPL-3.0-only | Optional direct dep |
| `@mercuryworkshop/scramjet` | AGPL-3.0-only | Optional direct dep |
| `@mercuryworkshop/scramjet-controller` | AGPL-3.0-only | Optional direct dep |
| `@mercuryworkshop/scramjet-utils` | AGPL-3.0-only | Optional direct dep |
| `@mercuryworkshop/wisp-js` | LGPL-3.0-or-later | Optional direct dep |
| `libcurl.js` | LGPL-3.0-or-later | Transitive (Libcurl) |
| `@tomphttp/bare-server-node` | GPL-3.0 | Optional direct dep |
| `axe-core` | MPL-2.0 | Dev only |

### Unknown / undeclared (2 + 1)

| Package | Finding | Resolution |
| --- | --- | --- |
| `@mercuryworkshop/bare-mux` 2.1.9 | No `license` field in `package.json` | Its shipped `LICENSE` file is the MIT text (Mercury Workshop, 2024). Record as MIT |
| `callsite` 1.0.0 | No `license` field and no license file | Tiny Hammerhead transitive; historically MIT - verify upstream before redistribution |
| `crypto-md5` 1.0.0 | `license: BSD` without variant | Treat as BSD-2/3-Clause until confirmed |

No dependency uses a proprietary or explicitly non-free license.

## 6. Third-party notice coverage

Search of the repository (excluding `node_modules`) for `LICENSE*`, `NOTICE*`,
`COPYING*` and third-party notice files:

| File | Present | Covers |
| --- | --- | --- |
| `LICENSE.md` | Yes | **Sound Pack License only** (Meme Licensing / Artnerra UG for 4,924 audio clips) |
| `NOTICE` | **No** | - |
| `LICENSE-3RD-PARTY` / `THIRD-PARTY-NOTICES` | **No** | - |
| Software license for the Aether code itself | **No** | - |

`LICENSE.md` does not mention the application code or any of the 222 npm
packages. There is no file in the repository that reproduces the dependency
licenses, and `node_modules` is not a distribution vehicle for notices.

**Missing from notices (everything):** all 20 direct dependencies and all 222
locked packages. Highest priority are the 12 copyleft/reciprocal packages
(AGPL-3.0, LGPL-3.0, GPL-3.0, MPL-2.0), which require license text and, for
AGPL/GPL/LGPL, source-availability information. The MIT/ISC/BSD/Apache/0BSD
packages require preservation of their copyright and permission notices.

## 7. Audit results

### Hosted install - `npm audit --omit=optional` (exit 0)

| Severity | Count |
| --- | ---: |
| critical | 0 |
| high | 0 |
| moderate | 0 |
| low | 0 |
| info | 0 |
| **total** | **0** |

Dependency metadata: prod 97, dev 3, optional 123, peer 0, total 222.

### Full install - `npm audit` (exit 1)

| Severity | Count |
| --- | ---: |
| critical | 0 |
| high | 3 |
| moderate | 5 |
| low | 0 |
| info | 0 |
| **total** | **8** |

Advisory rows (all in the optional proxy chain):

| Package | Severity | Via | Fix available |
| --- | --- | --- | --- |
| `ip` | high | GHSA-2p57-rm9w-gvfp (SSRF in `isPublic`) | yes |
| `sticky-session-custom` | high | `ip` | yes |
| `@rubynetwork/rh` | high | `sticky-session-custom`, `testcafe-hammerhead`, `uuid` | no |
| `glob` | moderate | GHSA-c6wh-w8c3-cv3g (ignore bypass) | yes |
| `@electron/asar` | moderate | `glob` | yes |
| `testcafe-hammerhead` | moderate | `@electron/asar` | yes |
| `uuid` | moderate | GHSA-w5hq-g745-h8pq (buffer bounds) | no |
| `@rubynetwork/rammerhead` | moderate | `@rubynetwork/rh` | no |

This matches the documented disposition in `docs/aether-6.0/SECURITY.md`:
**0 advisories for the hosted install, 8 for the full proxy install (3 high,
5 moderate, 0 critical)**, accepted by the owner on 2026-12-10 with
account-gating, destination guarding, rate limiting and the admin browser
kill switch as mitigations. No new advisories were found.

### Lockfile vs installed tree

`npm ls`/`npm audit` read the lockfile, but three installed packages differ
from `package-lock.json`:

| Package | Lockfile | Installed `package.json` |
| --- | --- | --- |
| `ws` | 8.23.1 | 8.22.0 |
| `body-parser` | 1.20.9 | 1.20.8 |
| `qs` | 6.16.2 | 6.16.0 |

The hosted audit is clean because the lockfile resolves the fixed
`body-parser`/`qs` versions, but the current `node_modules` does not match it.
Run `npm ci` before final QA or packaging so the installed tree matches the
lockfile. (No install was run during this inventory.)

## 8. package.json coherence and dependency usage

| Check | Result |
| --- | --- |
| `version` 6.0.0 | Coherent: `package.json`, `package-lock.json` (root and `packages[""]`) and `server/config.js` (reads the package version) all agree |
| `engines.node` `>=20` | Coherent: Dockerfile uses `node:22-alpine`; verified on Node 24.14.1 |
| Unused direct deps | `@mercuryworkshop/proxy-transports` is not referenced by app code or served assets; it is installed transitively anyway (pin only). All other optional deps are used either by import (`server/proxy.js`) or as static asset roots via `packageDir(...)` |
| Declared but unused runtime deps | None - `express`, `ipaddr.js`, `jose`, `nodemailer` and `@simplewebauthn/server` are all imported |
| Dev-only imports in devDependencies | Yes - `axe-core` and `playwright` are imported only by `tools/*.mjs` and are declared under `devDependencies` |
| Imported but not declared | `@rubynetwork/rh` and `testcafe-hammerhead` are imported directly by `server/proxy.js` but reach the tree only as dependencies of the optional `@rubynetwork/rammerhead` (phantom dependencies) |

Notes:

- The proxy entry point is dynamically imported in `server.js` and skipped when
  the optional packages are absent, so a slim hosted image starts without them.
- `postinstall` (`tools/patch-hammerhead-tls.mjs`) resolves Hammerhead and Wisp
  defensively and skips when they are not installed.
- `overrides` pin `testcafe-hammerhead` 31.7.8 and `underscore` 1.13.8; the
  Hammerhead pin is enforced again at runtime in `server/proxy.js`.

## 9. Archived 5.x files

`archive/5.x/` contains only `server-5.5.2.js` and static assets
(`arcade/`, `logos/`, `shell/`, `tests/`, `tools/`). The archive tree has
**no `package.json`, no lockfile and no `node_modules`**, so it cannot affect
`npm install`, `npm ls` or `npm audit` of the root project - confirmed by the
clean tree above. Low-priority cleanup: the root `package.json` has no `files`
field, so `npm pack` would still include `archive/` (and media) in a tarball.

## 10. Recommended actions

1. **Add a software license for the Aether code.** `LICENSE.md` is a sound-pack
   license only; the application currently has no software license.
2. **Add `THIRD-PARTY-NOTICES.md` (or `NOTICE`)** generated from the lockfile,
   with each package's copyright line and full license text. Include every
   direct dependency and all 12 copyleft/reciprocal packages.
3. **Satisfy copyleft obligations for the proxy chain.** AGPL-3.0
   (`epoxy-tls`, `epoxy-transport`, `libcurl-transport`, `scramjet*`),
   LGPL-3.0 (`wisp-js`, `libcurl.js`) and GPL-3.0 (`bare-server-node`) are
   distributed to browsers when the proxy is enabled. Provide the corresponding
   source and notices, or ship the hosted/slim image without the proxy
   (`AETHER_INCLUDE_PROXY=0`), which is already supported.
4. **Resolve the two UNKNOWN licenses.** Record `bare-mux` as MIT from its
   LICENSE file; confirm `callsite` upstream (or replace the Hammerhead path).
5. **Run `npm ci`** to reconcile the `ws`, `body-parser` and `qs` drift between
   `node_modules` and the lockfile before final QA.
6. **Fix the phantom dependencies.** Either declare `@rubynetwork/rh` and
   `testcafe-hammerhead` as optional dependencies (pinned) or document/enforce
   the version checks already present in `server/proxy.js`.
7. **Decide on `@mercuryworkshop/proxy-transports`.** It is a direct optional
   dependency that no app code references; keep it only if the pin is
   deliberate.
8. **Keep `archive/` out of published artifacts** by adding a `files` list or
   `.npmignore` entry (housekeeping, not a license risk).

## Summary

- **Direct deps:** 20 (5 runtime, 13 optional proxy, 2 dev); 222 locked packages total.
- **License flags:** 12 copyleft/reciprocal packages (8 AGPL-3.0, 2 LGPL-3.0, 1 GPL-3.0, 1 MPL-2.0) plus 2 UNKNOWN metadata (`bare-mux` is MIT per its LICENSE file, `callsite` unverified) and 1 unspecified BSD.
- **Notices:** only the sound-pack `LICENSE.md` exists; no NOTICE or third-party notice file - all dependency notices are missing.
- **Audit:** `npm audit --omit=optional` = 0 vulnerabilities; `npm audit` = 8 (3 high, 5 moderate), all in the optional proxy chain, matching the accepted disposition.

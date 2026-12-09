# Aether 6.0 implementation plan

Authoritative specification: the owner's AETHER_GIGAPROMPT. This plan records how the
existing repository is being reshaped into 6.0 without a framework rewrite.

## Direction (Unslop)

- **Product.** A monochrome browser arcade for people who want one quiet place to find a game,
  play it, and keep their progress across devices.
- **Character.** Quiet, exact, a little cinematic.
- **World.** An observatory at night: dark glass, star charts, instrument panels, paper-light
  reading surfaces. The palette is a neutral ink ramp, not a colored "space" theme.
- **Moments.** The Home hero wordmark with an ambient starfield; game artwork in the grid;
  the player stage where a single game fills the room.
- **Signature.** A thin orbital ring around the Aether mark that also acts as the focus ring
  and loading indicator.

## Architecture decisions

| Decision | Choice | Why |
| --- | --- | --- |
| Runtime | Keep Node.js + Express + vanilla ES modules | Gigaprompt forbids an unnecessary framework rewrite |
| Frontend | Vanilla ES modules + CSS custom properties | Existing stack; no build step; easy to host and audit |
| Persistence | JSON documents on disk with atomic writes, per-key locks and schema versions | Existing userdata is JSON; no new database service; preserves legacy data |
| Password hashing | Node `crypto.scrypt` (N=2^15, r=8, p=1), per-user salt, constant-time compare | Memory-hard, OWASP-accepted Argon2id equivalent, zero native deps, ARM64 safe |
| Sessions | Server-side session records + random HttpOnly SameSite=Lax cookie, CSRF token header | Rotation and revocation are possible; no JWT stored in the browser |
| Passkeys | `@simplewebauthn/server` + `/browser` | Mature maintained library, pure JS, explicit origin/RP-ID checks |
| Google OIDC | Manual authorization-code flow with PKCE/state/nonce; `jose` for ID-token verification | No heavyweight SDK; disabled unless credentials are configured |
| Email | SMTP only when configured; recovery codes as the free fallback | No paid email service; launch blocker documented if no SMTP |
| Admin | Role field on accounts, server-side guard on every route, audit log | Least privilege; no default credentials |
| Hosted/local split | `AETHER_DEPLOYMENT=hosted|local`; hosted mounts no proxy engine, bare, Wisp, Rammerhead or proxy viewer | Hosted artifact must contain no proxy/bypass endpoint |
| Archive | `archive/5.x/` inside the same repository, excluded from images | Source preserved and restorable, absent from the 6.0 release |
| Tests | `node:test` unit/integration + real browser journeys through the connected browser | Existing framework, no extra test runner |

## Directory layout (6.0)

```
server.js                 entry point (composition)
server/
  app.js                  Express app factory and middleware
  config.js               environment and deployment mode
  store.js                atomic JSON document store
  accounts.js             accounts, sessions, roles, recovery codes
  auth.js                 password, passkey, OIDC and CSRF handlers
  profile.js              legacy-compatible profile sync
  catalog.js              catalog service, quarantine and overrides
  admin.js                admin API
  reports.js              broken-game reports
  proxy.js                local-only proxy mounting
public/
  index.html              single-page shell
  app.js                  client application
  styles/tokens.css       semantic tokens and themes
  styles/app.css          layout and components
  styles/motion.css       motion layer
archive/5.x/              Originals, Focus, tools, old shell (not served)
data/                     catalog and runtime overrides
test/                     node:test suites
docs/aether-6.0/          this plan, baseline, evidence and runbooks
```

## Scope decisions

- **Archived from 6.0:** Aether Originals (local arcade), Focus workspace, tools shelf, old
  eight-page shell, proxy viewer front end, Party UI. Party server code is retained only as a
  legacy service until its replacement is reviewed; it is not part of the 6.0 navigation.
- **Kept:** remote catalog entries (as links/direct embeds), brand assets, Outfit font (OFL),
  profile save data, local proxy stack in local deployment mode.
- **Not claimed:** every remote game is playable. Entries carry explicit availability and
  verification states; unverified entries are never presented as tested.

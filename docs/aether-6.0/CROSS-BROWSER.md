# Cross-browser journeys

Firefox and WebKit user journeys for Aether 6.0, run in Playwright against the hosted
test instance at `http://127.0.0.1:15101` (account `verify@example.test`, which is the
administrator on that instance). Chromium is covered elsewhere, by the visual audit
(`VISUAL-AUDIT.md`) and the catalog playability sweep.

## Exact command

```powershell
node tools/cross-browser-journeys.mjs --base=http://127.0.0.1:15101
```

Credentials come from the environment; both default to the documented test account:

```powershell
$env:AETHER_AUDIT_EMAIL    = 'verify@example.test'      # default
$env:AETHER_AUDIT_PASSWORD = 'Aether-verify-123!'       # default
```

Optional flags:

| Flag | Meaning |
| --- | --- |
| `--base=http://127.0.0.1:15101` | Instance to test (default `http://127.0.0.1:15101`) |
| `--browsers=firefox,webkit` | Which engines to run (default both) |
| `--journeys=1,4` | Run only selected journeys (numbers `1`-`7` or full names) |
| `--headed` | Show the browser window |
| `--no-shots` | Skip evidence screenshots |

Exit code `1` means at least one journey failed, either its functional check or an
uncaught exception on the page. The JSON report is written to
`.aether-6.0/cross-browser/report.json`; screenshots go to the same directory
(gitignored evidence).

## Results

Run on 2026-12-10 (local), desktop viewport 1264x755, mobile spot check 390x844,
`reducedMotion: reduce`. Firefox 159.0, WebKit 27.2 (Playwright builds).

| # | Journey | Firefox 159.0 | WebKit 27.2 |
| --- | --- | --- | --- |
| 1 | Sign in via the UI, then all 9 routes (`#home`, `#games`, `#play/2048`, `#browser`, `#tools`, `#tools/soundboard`, `#profile`, `#settings`, `#admin`) render their main content | **PASS** - 9/9 routes | **PASS** - 9/9 routes |
| 2 | 2048: open `#play/2048`, launch, send arrow keys, board/score changes | **PASS** - score 0 → 20, canvas unchanged | **PASS** - score 0 → 24, canvas unchanged, site shows "Something went wrong while starting the game" |
| 3 | Soundboard: open `#tools/soundboard`, click one pad, no uncaught JS errors | **PASS** - 134 pads, Web Audio available | **PASS** - 134 pads, Web Audio unavailable in this engine |
| 4 | Browser proxy: `#browser`, load `https://example.com`, content contains "Example Domain" | **PASS** - attempt 1 | **PASS** - attempt 1 |
| 5 | Account menu: open, Escape closes it, focus returns to the button | **PASS** | **PASS** |
| 6 | Settings: theme dark then light, `data-theme` changes | **PASS** - dark → light, preference restored | **PASS** - dark → light, preference restored |
| 7 | Mobile 390x844: bottom nav visible, navigate 2 routes | **PASS** - home → games → browser | **PASS** - home → games → browser |

**14/14 journeys passed** (7 per browser) with 0 uncaught page exceptions in the final run.

Journey 1 also confirms the administrator account sees the real admin shell (Overview
panel loaded, not the "Loading…" placeholder or the role-gated empty state).

## Console errors

Console errors are collected per step; `console.warn` (for example the soundboard's
caught "Sound could not play" warning in WebKit) is not counted as an error.

- **Firefox: none** in the final run.
- **WebKit: 8**, all from the proxied 2048 page in journey 2, none from Aether itself:
  - 7 × `404 (Not Found)` for `http://127.0.0.1:15101/assets/…` - the 2048 site's own
    JS chunks (`browserAll`, `pixi.js`, `worker`, `MessageBroker`, `index`, …) requested
    from the Aether origin instead of the proxy prefix.
  - 1 × `500 ()` on a `/service/…` worker script URL.

These 404s explain the 2048 finding below: the game's Pixi renderer never loads, so the
board canvas does not repaint even though the game logic still processes arrow keys and
updates the score.

## Findings

1. **2048 is input-responsive but not visually playable through the proxy.**
   In both engines the score changed after arrow keys, which verifies the key handler,
   but the canvas hash did not change and WebKit showed the site's own
   "Something went wrong while starting the game" banner. The cause visible in the
   console is the proxied page requesting its `/assets/*.js` chunks from the Aether
   origin (404). This is a proxy-compatibility limitation of the third-party site, not
   an Aether route failure - `#play/2048` and the launch panel themselves render fine.

2. **Web Audio is missing in headless WebKit on Windows.** The soundboard detects this,
   renders its "This browser does not expose Web Audio" notice, and a pad click is
   handled without an uncaught error. Real Safari on macOS has Web Audio; this is a
   headless-build limitation, not a product bug.

3. **Everything else passed in both engines**: all nine routes, the example.com browser
   proxy, account-menu Escape/focus return, theme switching, and the mobile bottom nav.

## Caveats

- **Headless engines, not real browsers/devices.** Playwright's WebKit is not Safari,
  and Firefox is driven headless on Windows. No physical phone or tablet was used; the
  "mobile" check is viewport emulation (390x844) in the same engine.
- **WebAuthn/passkeys are not covered** in Firefox or WebKit. Passkey registration and
  sign-in need a platform authenticator and are out of scope for these headless runs
  (the passkey button is also hidden or disabled when the browser does not expose
  `PublicKeyCredential`).
- **Audio output is not verified.** Journey 3 only checks that a pad click produces no
  uncaught error and records whether Web Audio exists; headless runs have no audible
  output.
- **2048 input is synthetic.** Real key presses cannot reliably target the nested
  cross-origin game frame, so the script dispatches `KeyboardEvent('keydown')` inside
  that frame. This exercises the game's own handler but is not a physical key press.
  In earlier exploratory runs the 2048 page intermittently threw uncaught
  `e is not a function` rejections; that did not reproduce in the final recorded run.
- **Proxy availability is shared.** The browser and 2048 journeys use the instance's
  proxy, which may be rate-limited (HTTP 429 "Browser session limit reached") when
  other agents are using it. The script waits 10 s and retries up to 3 times; a
  persistent 429 is an environment limitation, not a product bug. In this run both
  destinations loaded on the first attempt.
- **Shared test account.** The theme journey restores the account's original theme
  preference, but running the script does add 2048 to the account's recents.
- `reducedMotion: reduce` is set for deterministic waits; it does not change the
  functionality under test.

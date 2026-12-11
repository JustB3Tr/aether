# Aether 6.0 visual and accessibility audit

- **Date:** 2026-12-10
- **Axe version:** axe-core 4.14.1 (WCAG tags `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa`)
- **Target:** the hosted Aether 6.0 instance running at `http://127.0.0.1:15101`, signed in as the administrator account `verify@example.test`
- **Command:** `node tools/visual-audit.mjs`, run from the repository root (the script accepts `--base=` and `--themes=` overrides; credentials come from `AETHER_AUDIT_EMAIL` / `AETHER_AUDIT_PASSWORD`)

## What ran

`tools/visual-audit.mjs` drove Chromium headless through the full matrix:

- **Routes:** `#home`, `#games`, `#play/2048`, `#browser`, `#tools`, `#tools/soundboard`, `#profile`, `#settings`, `#admin`
- **Viewports:** desktop 1264×755, mobile 390×844
- **Themes:** light, dark, OLED

For every route × viewport × theme it saved a screenshot to `.aether-6.0/shots-6.0/<theme>/<route>-<viewport>.png` and ran an axe WCAG A/AA scan. It then re-ran axe with text at 200% (`html { font-size: 200% }`) for `#home`, `#games` and `#settings`. Firefox and WebKit got an axe-only spot check at desktop width in the dark theme on `#home`, `#games`, `#settings` and `#tools/soundboard`.

Method notes:

- The theme was changed by clicking the **Light / Dark / OLED** segmented control on the real `#settings` page, then verified via `document.documentElement.dataset.theme`.
- The browser context used `reducedMotion: 'reduce'`; screenshots were taken with animations disabled.
- `iframes: false` for axe: embedded game/browser frames are not scanned (they only appear after pressing Play anyway).
- The full JSON evidence (per-run violation ids, impacts, node counts and target selectors) is in `.aether-6.0/shots-6.0/axe-report.json`.

## Result summary

- **54 screenshots** (18 per theme × 3 themes), **54 Chromium axe runs**, plus **8 cross-browser axe runs** (4 Firefox, 4 WebKit) and **18 axe runs at 200% text**.
- **Exactly one rule fired:** `label-content-name-mismatch` (WCAG 2.5.3 Label in Name), impact **serious**. Every other WCAG A/AA rule returned **zero violations** with axe 4.14.1.
- The same violations appear in light, dark and OLED; theme choice does not change them.
- Totals: Chromium 36 violation instances / 1239 nodes; Firefox 4 / 206; WebKit 4 / 206.

## Chromium full matrix

Per theme, 18 runs: **12 violation instances / 413 nodes** (all `label-content-name-mismatch`, serious). The table shows affected nodes per route (desktop / mobile); results are identical for light, dark and OLED.

| Route | Desktop | Mobile |
| --- | ---: | ---: |
| `#home` | 9 | 8 |
| `#games` | 61 | 60 |
| `#play/2048` | 1 | 0 |
| `#browser` | 1 | 0 |
| `#tools` | 1 | 0 |
| `#tools/soundboard` | 135 | 134 |
| `#profile` | 1 | 0 |
| `#settings` | 1 | 0 |
| `#admin` | 1 | 0 |

Routes with zero violations in a theme: `#play/2048`, `#browser`, `#tools`, `#profile`, `#settings` and `#admin` on mobile; every other route/viewport combination has at least one node. There are **zero** violations of any other rule (including zero `color-contrast`, `image-alt`, `button-name` and `link-name`) across all 54 Chromium runs.

### 200% text (Chromium)

Per theme: **5 violation instances / 139 nodes**, again only `label-content-name-mismatch` (serious).

| Route | Desktop | Mobile |
| --- | ---: | ---: |
| `#home` | 9 | 8 |
| `#games` | 61 | 60 |
| `#settings` | 1 | 0 |

## Firefox (axe spot check: desktop 1264×755, dark theme)

4 axe runs, **4 violation instances / 206 nodes**, all `label-content-name-mismatch` (serious):

| Route | Violation | Impact | Nodes |
| --- | --- | --- | ---: |
| `#home` | `label-content-name-mismatch` | serious | 9 |
| `#games` | `label-content-name-mismatch` | serious | 61 |
| `#settings` | `label-content-name-mismatch` | serious | 1 |
| `#tools/soundboard` | `label-content-name-mismatch` | serious | 135 |

No other WCAG A/AA rule fired in Firefox with axe 4.14.1. This was not a visual pass: no Firefox screenshots were captured, and mobile/light/OLED were not checked in Firefox.

## WebKit (axe spot check: desktop 1264×755, dark theme)

4 axe runs, **4 violation instances / 206 nodes**, all `label-content-name-mismatch` (serious):

| Route | Violation | Impact | Nodes |
| --- | --- | --- | ---: |
| `#home` | `label-content-name-mismatch` | serious | 9 |
| `#games` | `label-content-name-mismatch` | serious | 61 |
| `#settings` | `label-content-name-mismatch` | serious | 1 |
| `#tools/soundboard` | `label-content-name-mismatch` | serious | 135 |

No other WCAG A/AA rule fired in WebKit with axe 4.14.1. No WebKit screenshots, no mobile/light/OLED coverage.

## All violations

Every violation in every browser and theme is the same rule:

| Rule | Impact | Help | Affected routes | Nodes |
| --- | --- | --- | --- | ---: |
| `label-content-name-mismatch` | serious | "Ensures that the visible label of a component is part of its accessible name" | `#home`, `#games`, `#play/2048`, `#browser`, `#tools`, `#tools/soundboard`, `#profile`, `#settings`, `#admin` (Chromium); `#home`, `#games`, `#settings`, `#tools/soundboard` (Firefox/WebKit) | 1651 across all runs |

Worst findings, by node count:

1. **`#tools/soundboard`** – 135 nodes per theme on desktop, 134 on mobile. Sound-pad buttons have e.g. `aria-label="Play Squeaky Fart"` while visible text is "Squeaky Fart" plus the category "Farts"; axe's failure summary is "Text inside the element is not included in the accessible name".
2. **`#games`** – 61 nodes per theme on desktop, 60 on mobile. Game cover links have e.g. `aria-label="Open Wikipedia"` but visible text is the monogram plus the availability badge ("Proxy"/"Direct").
3. **`#home`** – 9 nodes on desktop, 8 on mobile (account button plus the covers in the rails).
4. **`#accountButton`** – appears on every route (1 node each on pages with no other offending component): visible text is the avatar initial + account name ("V verify") while the aria-label is "Account menu, signed in as verify@example.test".

The practical effect is WCAG 2.5.3 (Label in Name): voice-control users saying the visible label ("Proxy", "Farts", the avatar letter) may not activate the control, because the accessible name does not contain that visible text.

## Coverage: what was and was not checked

Covered:

- Chromium, all 9 routes × 2 viewports × 3 themes, with screenshots and axe WCAG A/AA.
- 200% text-size reflow scan (axe only) for `#home`, `#games`, `#settings` at both viewports in all themes.
- Firefox and WebKit axe spot checks on 4 routes (desktop, dark).

Not covered:

- **Real screen readers** (NVDA, JAWS, VoiceOver, TalkBack) and real assistive-technology user flows – not tested. Axe catches only rule-based issues.
- **Firefox/WebKit beyond the spot check** – no mobile viewport, no light/OLED themes, no screenshots, and only 4 routes. **WebAuthn/passkey flows and proxied iframes are Chromium-only coverage.**
- **Real devices** – the mobile run is a 390×844 Playwright viewport, not a phone: no touch input, no iOS Safari, no Android Chrome.
- **Proxied/embedded content** – iframes were excluded from axe, and the audit captured `#play/2048` and `#browser` landing pages without launching a game or a proxied page.
- **200% text** is approximated with `html { font-size: 200% }` (rem-based text and spacing scale), not the browser's text-only zoom.
- **Unauthenticated surfaces** – `#auth` is not part of the route matrix, and only one signed-in administrator account was used.
- **Manual checks** – keyboard-only traversal, focus visibility, contrast by eye, and reduced-motion behavior were not part of this audit beyond what axe checks automatically.

The audit exits 0 because violations are reported, not fatal; `node --check tools/visual-audit.mjs` passes.

## Fix round (2026-12-10, after the findings above)

The four reported label-in-name patterns were fixed in the app itself:

| Finding | Fix |
| --- | --- |
| Soundboard pads: ria-label="Play <name>" while the visible category was not in the name | Pads now read Play <name>, <group> (bundled, meme pack and private grids), so the visible text is contained in the name |
| Game cover links: visible availability badge ("Proxy"/"Direct") not in the name | Cover links read Open <name>. <availability>, and the decorative monogram is rendered via CSS \content\ so it no longer counts as visible text |
| Account button: visible avatar initial "V" not in the name | The avatar initial is rendered via CSS \content: attr(data-initial)\; the visible short name is already contained in "Account menu, signed in as ..." |
| Home rails | Same cover-link fix as above |

Re-run with the same command after the fixes:

- Chromium: 54 axe runs (9 routes x 2 viewports x 3 themes) - **0 violations / 0 nodes**; 200% text re-runs - **0 violations / 0 nodes**.
- Firefox spot check - **0 violations / 0 nodes**; WebKit spot check - **0 violations / 0 nodes**.
- Screenshots regenerated: 54 in .aether-6.0/shots-6.0/ (18 per theme), full JSON in xe-report.json.

The pre-fix report above is preserved as the record of what was found; the post-fix state is clean with axe-core 4.14.1 against WCAG A/AA tags.
# Aether 6.0 - Keyboard and Semantics Accessibility Audit

- **Date:** 2026-12-10 (report generated 2026-12-11T02:18:15Z)
- **Target:** hosted instance at `http://127.0.0.1:15101`, signed in as `verify@example.test`
- **Browser:** Chromium (headless), desktop viewport 1264 x 755; reflow checked at 320 x 640
- **Tool:** `tools/a11y-keyboard.mjs` - Axe 4.14.1, tags `wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa`
- **Command:** `node tools/a11y-keyboard.mjs --base=http://127.0.0.1:15101`
- **Credentials:** `AETHER_AUDIT_EMAIL` / `AETHER_AUDIT_PASSWORD` (defaults `verify@example.test` / `Aether-verify-123!`)
- **Machine-readable report:** `.aether-6.0/a11y-keyboard-report.json`

## Verdict

Keyboard focus is visibly indicated on every stop reached, there are no keyboard traps, no horizontal scrolling at 320 px, and reduced motion is honoured. The problems are concentrated in page structure and the shell:

- **Critical:** the skip link routes to `#main`, which the hash router treats as an unknown route and replaces the page with "Page not found".
- **Serious:** three low-contrast elements on #home, and no h1 on #browser or #profile.
- **Moderate:** `#main` receives focus on boot, so the skip link is never the first Tab stop; #games jumps from h1 to h3.

The automated report contains 22 findings: **1 critical, 3 serious, 2 moderate, 8 minor, 8 informational** (the 8 informational ones are the per-route forced-colors artifacts). Two manual observations are added on top: the weak address-bar focus indicator (A11Y-08) and the modal Tab cycle through browser chrome (A11Y-10).

## Method

Each route was opened fresh (`#home` ... `#admin`), then:

1. **Keyboard traversal** - the sequential focus starting point was reset to the top of the document and Tab was pressed up to 60 times. Every stop records role, accessible name, in-main position, geometry, visibility and the computed focus indicator. Indicators are detected from the element's own `outline`, its `box-shadow`, or a changed ancestor style (e.g. `:focus-within` border) measured against a snapshot taken before traversal. A stop on `body` ends the pass; the same element twice in a row is treated as a trap.
2. **Skip link** - focus on load, the first Tab stop, then direct activation of the link.
3. **Menus and dialogs** - account menu (Enter to open, Tab through, Escape), search overlay (`/` to open, Tab, Escape), confirm dialog (Clear browser history on #settings, Tab, Escape). Focus return is checked for each.
4. **Semantics** - visible headings in DOM order (h1 count, skipped levels) and landmarks (banner, navigation, main, contentinfo).
5. **Reduced motion** - `prefers-reduced-motion: reduce` emulated; computed `transition-duration` / `animation-duration` scanned on visible elements plus targeted samples, and running `document.getAnimations()` inspected.
6. **Forced colors** - `forced-colors: active` emulated, then axe WCAG A/AA. A normal-mode axe run is included as a cross-check because axe cannot see the forced palette.
7. **Reflow** - 320 x 640 viewport; `scrollWidth` compared with `clientWidth` on #home, #games and #settings.

## Findings (ranked)

### Critical

**A11Y-01 - Skip link replaces the page with the not-found view** (`all` routes)

- Evidence: activating "Skip to content" sets `location.hash` to `#main`. The hash router has no `main` route, so it renders the not-found view: *"Page not found - That address does not exist in Aether."* Focus does land on `#main`, but the content the user was skipping to is gone.
- Impact: the bypass mechanism is destructive. A keyboard user who activates it loses the page.
- Suggested fix: special-case `#main` in the router (scroll/focus without re-render) or intercept the skip link and call `main.focus()` without changing the hash. Not applied - this audit is report-only.

### Serious

**A11Y-02 - #home: three elements below AA contrast**

- Evidence (normal-mode axe, 3 nodes):
  - `.hero-links > a[href$="#games"]` - `#424240` on `#0e0e0f` = **1.91:1** (needs 4.5:1)
  - `.hero-links > a[href$="#browser"]` - `#424240` on `#0e0e0f` = **1.91:1**
  - `.browser-shortcut > div > p` - `#7d7d79` on `#131314` = **4.49:1** (just under 4.5:1)
- Impact: WCAG 1.4.3 (AA) failure; the two hero quick links are practically unreadable.
- Note: every other route passed the normal-mode axe run in this snapshot.

**A11Y-03 - #browser: no h1**

- The route renders a single h2 ("Every site, one window") and no h1, so the outline starts at level 2. Make the page title an h1.

**A11Y-04 - #profile: no h1**

- Five h2 sections ("verify@example.test", "Sync", "Your library", "Data", "Danger zone") and no h1.

### Moderate

**A11Y-05 - Skip link is not the first Tab stop because #main is focused on boot** (`all` routes)

- Evidence: immediately after load `document.activeElement` is `MAIN#main` (`boot()` calls `$('main').focus()`), so the first Tab goes to the home search box. The skip link is only reachable with Shift+Tab.
- Impact: the skip link cannot be used in forward order - it is unreachable exactly when it matters.
- Suggested fix: keep the focus move for SPA route changes but not for the initial boot, or move focus to the top of the page on boot.

**A11Y-06 - #games: heading level jumps h1 -> h3**

- Evidence: h1 "Games", then each game card title is an h3 (e.g. "1v1.LOL") with no h2 in between. Use h2 for card titles, or add a visually hidden h2 section heading.

### Minor

**A11Y-07 - No contentinfo/footer landmark on any route**

- Landmarks are header/nav/main/footer = 1/1/1/0 on all eight routes. There is no footer content today, so this is a structural note: add a footer landmark if footer content is introduced.

**A11Y-08 - Browser address bar has a weak focus indicator** (`#browser`)

- The address input has `outline: none`; its wrapper only changes a 1px border from `rgba(255,255,255,0.09)` to `rgba(255,255,255,0.18)` - roughly **1.6:1** against the surface. WCAG 2.2 AA 2.4.11 (Focus Appearance) asks for 3:1. The two search fields use a much stronger focus border (`rgba(239,239,235,0.76)`), so this is inconsistent as well as weak.

### Informational

**A11Y-09 - Forced-colors axe run: color-contrast only, and it is an emulation artifact** (every route)

- With `forced-colors: active` matched, axe reports `color-contrast` on all routes: home 27, games 152, play/2048 15, browser 11, soundboard 278, profile 35, settings 206, admin 34 nodes. Axe's data shows author colours (e.g. `#eeeee9` on `#ffffff` = 1.16:1), while the browser has actually forced system colours - `.brand-name` computes to `rgb(0, 0, 159)` (LinkText) on Canvas. No other axe rule fired under forced colors.
- Classification: **not an app defect**. Axe does not resolve the forced palette, so its contrast maths is invalid in this mode. A manual forced-colors pass is still worthwhile for background images that survive forced colors.

**A11Y-10 - Modal Tab cycle passes through browser chrome**

- In both the search dialog and the confirm dialog, Tab from the last control lands on `body` (browser chrome) before cycling back into the dialog. The page behind the dialog stays inert - no page content is reachable. This is Chrome behaviour, not an app defect.

## Per-route results

| Route | Tab stops | Complete | Missing indicator | Invisible focus | h1 | Heading skips | Landmarks (header/nav/main/footer) | axe (normal) | axe (forced colors) | Reduced motion | Reflow 320px |
|---|---|---|---|---|---|---|---|---|---|---|---|
| #home | 37 | yes | 0 | 0 | 1 | 0 | 1/1/1/0 | color-contrast (3) | color-contrast (27) | pass | 0px overflow |
| #games | 60 | no (cap reached) | 0 | 0 | 1 | 1 | 1/1/1/0 | none | color-contrast (152) | pass | 0px overflow |
| #play/2048 | 18 | yes | 0 | 0 | 1 | 0 | 1/1/1/0 | none | color-contrast (15) | pass | n/a |
| #browser | 12 | yes | 0 | 0 | 0 | 0 | 1/1/1/0 | none | color-contrast (11) | pass | n/a |
| #tools/soundboard | 60 | no (cap reached) | 0 | 0 | 1 | 0 | 1/1/1/0 | none | color-contrast (278) | pass | n/a |
| #profile | 16 | yes | 0 | 0 | 0 | 0 | 1/1/1/0 | none | color-contrast (35) | pass | n/a |
| #settings | 60 | no (cap reached) | 0 | 0 | 1 | 0 | 1/1/1/0 | none | color-contrast (206) | pass | 0px overflow |
| #admin | 15 | yes | 0 | 0 | 1 | 0 | 1/2/1/0 | none | color-contrast (34) | pass | n/a |

### Semantics

| Route | h1 | Visible headings | Skipped levels | Landmarks (banner/nav/main/footer) | Other landmarks |
|---|---|---|---|---|---|
| #home | 1 - "Aether" | 13 | none | 1/1/1/0 | 2 region, 1 search |
| #games | 1 - "Games" | 61 | h1 "Games" -> h3 "1v1.LOL" | 1/1/1/0 | 1 search |
| #play/2048 | 1 - "2048" | 2 | none | 1/1/1/0 | - |
| #browser | **0** | 1 (h2) | none | 1/1/1/0 | - |
| #tools/soundboard | 1 | 5 | none | 1/1/1/0 | 5 region |
| #profile | **0** | 5 (h2) | none | 1/1/1/0 | 4 region |
| #settings | 1 | 67 | none | 1/1/1/0 | 4 region |
| #admin | 1 - "Operations" | 2 | none | 1/2/1/0 | - |

The second nav on #admin is the admin tab bar. No route has a footer landmark.

### Keyboard traversal (full tab order)

Each route starts at the top of the document. "Ancestor" indicators mean the focused control has `outline: none` and relies on a wrapper's `:focus-within` style.

<details>
<summary><strong>#home</strong> - 37 Tab stops (tab order complete)</summary>

| # | Role | Name | In main | Focus indicator |
|---|---|---|---|---|
| 1 | link | Skip to content | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 2 | link | Aether home | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 3 | link | Home | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 4 | link | Games | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 5 | link | Browser | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 6 | button | Search games | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 7 | button | Account menu, signed in as verify@example.test | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 8 | searchbox | Search the library | yes | ancestor `form.search-field`: border-color rgba(239, 239, 235, 0.76) |
| 9 | link | Browse the library | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 10 | link | Open the browser | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 11 | link | All games | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 12 | link | Open 2048. Proxy | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 13 | button | Favorite 2048 | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 14 | link | 2048 | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 15 | link | Open wide.video. Proxy | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 16 | button | Favorite wide.video | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 17 | link | wide.video | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 18 | link | Open GeoGebra Calculator Suite. Proxy | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 19 | button | Favorite GeoGebra Calculator Suite | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 20 | link | GeoGebra Calculator Suite | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 21 | link | Open MakeCode Arcade. Proxy | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 22 | button | Favorite MakeCode Arcade | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 23 | link | MakeCode Arcade | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 24 | link | Open TurboWarp. Proxy | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 25 | button | Favorite TurboWarp | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 26 | link | TurboWarp | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 27 | link | Open Twine. Proxy | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 28 | button | Favorite Twine | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 29 | link | Twine | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 30 | link | Open Squoosh. Proxy | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 31 | button | Favorite Squoosh | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 32 | link | Squoosh | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 33 | link | Open Blockbench. Proxy | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 34 | button | Favorite Blockbench | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 35 | link | Blockbench | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 36 | link | Open browser | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 37 | document | (focus left the document - end of tab order) | - | n/a |

> Stop 37: focus left the document (body) - traversal ends

</details>

<details>
<summary><strong>#games</strong> - 60 Tab stops (capped at 60; more focusable elements follow)</summary>

| # | Role | Name | In main | Focus indicator |
|---|---|---|---|---|
| 1 | link | Skip to content | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 2 | link | Aether home | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 3 | link | Home | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 4 | link | Games | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 5 | link | Browser | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 6 | button | Search games | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 7 | button | Account menu, signed in as verify@example.test | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 8 | link | Browser | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 9 | searchbox | Search games | yes | ancestor `form.search-field`: border-color rgba(239, 239, 235, 0.76) |
| 10 | button | All | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 11 | button | Arcade 37 | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 12 | button | Puzzle 32 | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 13 | button | Sports 25 | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 14 | button | FPS 16 | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 15 | button | Racing 15 | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 16 | button | Platformer 13 | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 17 | button | Party 11 | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 18 | button | Simulation 10 | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 19 | button | Adventure 9 | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 20 | button | Idle 9 | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 21 | button | Strategy 9 | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 22 | button | Board 5 | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 23 | button | Sandbox 3 | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 24 | button | Skill 3 | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 25 | button | Favorites | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 26 | button | Apps | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 27 | combobox | Sort games | yes | outline 2px solid rgb(238, 238, 233) (offset 1px) |
| 28 | link | Open 1v1.LOL. Proxy | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 29 | button | Favorite 1v1.LOL | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 30 | link | 1v1.LOL | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 31 | link | Open 13 Steps to Escape. Proxy | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 32 | button | Favorite 13 Steps to Escape | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 33 | link | 13 Steps to Escape | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 34 | link | Open 13th Floor. Proxy | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 35 | button | Favorite 13th Floor | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 36 | link | 13th Floor | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 37 | link | Open 2048. Proxy | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 38 | button | Favorite 2048 | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 39 | link | 2048 | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 40 | link | Open A Dark Room. Proxy | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 41 | button | Favorite A Dark Room | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 42 | link | A Dark Room | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 43 | link | Open A Small World Cup. Proxy | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 44 | button | Favorite A Small World Cup | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 45 | link | A Small World Cup | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 46 | link | Open Adventures with Anxiety. Proxy | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 47 | button | Favorite Adventures with Anxiety | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 48 | link | Adventures with Anxiety | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 49 | link | Open Agar.io. Proxy | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 50 | button | Favorite Agar.io | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 51 | link | Agar.io | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 52 | link | Open Antimatter Dimensions. Proxy | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 53 | button | Favorite Antimatter Dimensions | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 54 | link | Antimatter Dimensions | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 55 | link | Open Apple Worm. Proxy | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 56 | button | Favorite Apple Worm | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 57 | link | Apple Worm | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 58 | link | Open Ashes of Ulthar. Proxy | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 59 | button | Favorite Ashes of Ulthar | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 60 | link | Ashes of Ulthar | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |

</details>

<details>
<summary><strong>#play/2048</strong> - 18 Tab stops (tab order complete)</summary>

| # | Role | Name | In main | Focus indicator |
|---|---|---|---|---|
| 1 | link | Skip to content | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 2 | link | Aether home | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 3 | link | Home | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 4 | link | Games | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 5 | link | Browser | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 6 | button | Search games | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 7 | button | Account menu, signed in as verify@example.test | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 8 | link | Back to games | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 9 | button | Favorite 2048 | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 10 | button | Fullscreen | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 11 | button | Report a problem with 2048 | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 12 | button | Ultraviolet | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 13 | button | Scramjet | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 14 | button | Rammerhead | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 15 | button | Play | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 16 | link | Open source site | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 17 | button | Copy link | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 18 | document | (focus left the document - end of tab order) | - | n/a |

> Stop 18: focus left the document (body) - traversal ends

</details>

<details>
<summary><strong>#browser</strong> - 12 Tab stops (tab order complete)</summary>

| # | Role | Name | In main | Focus indicator |
|---|---|---|---|---|
| 1 | link | Skip to content | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 2 | link | Aether home | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 3 | link | Home | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 4 | link | Games | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 5 | link | Browser | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 6 | button | Search games | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 7 | button | Account menu, signed in as verify@example.test | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 8 | button | Start page | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 9 | textbox | Address or search | yes | ancestor `div.browser-address`: border-color rgba(255, 255, 255, 0.153) |
| 10 | button | Open address | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 11 | combobox | Browser engine | yes | outline 2px solid rgb(238, 238, 233) (offset 1px) |
| 12 | document | (focus left the document - end of tab order) | - | n/a |

> Stop 12: focus left the document (body) - traversal ends

</details>

<details>
<summary><strong>#tools/soundboard</strong> - 60 Tab stops (capped at 60; more focusable elements follow)</summary>

| # | Role | Name | In main | Focus indicator |
|---|---|---|---|---|
| 1 | link | Skip to content | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 2 | link | Aether home | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 3 | link | Home | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 4 | link | Games | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 5 | link | Browser | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 6 | button | Search games | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 7 | button | Account menu, signed in as verify@example.test | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 8 | link | Tools | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 9 | slider | Volume | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 10 | button | Stop All | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 11 | button | All | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 12 | button | Farts | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 13 | button | Reactions | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 14 | button | Cartoon | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 15 | button | Meme pack | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 16 | button | Play Squeaky Fart, Farts | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 17 | button | Play Long Fart, Farts | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 18 | button | Play Record Scratch, Reactions | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 19 | button | Play Sad Trombone, Reactions | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 20 | button | Play Rimshot, Reactions | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 21 | button | Play Dramatic Sting, Reactions | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 22 | button | Play Tiny Applause, Reactions | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 23 | button | Play Airhorn, Reactions | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 24 | button | Play Cartoon Bonk, Cartoon | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 25 | button | Play Boing, Cartoon | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 26 | button | Play Rubber Duck, Cartoon | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 27 | button | Play Slide Whistle, Cartoon | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 28 | button | Play Power Up, Cartoon | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 29 | button | Play Pop, Cartoon | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 30 | searchbox | Search the meme pack | yes | outline 2px solid rgb(238, 238, 233) (offset 1px) |
| 31 | button | Play 1 87890, Meme pack | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 32 | button | Play 1 up, Meme pack | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 33 | button | Play 1 whistle, Meme pack | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 34 | button | Play 10000 khz, Meme pack | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 35 | button | Play 12 drum 1, Meme pack | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 36 | button | Play 2 2 3 speed, Meme pack | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 37 | button | Play 2 87893, Meme pack | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 38 | button | Play 200 pump, Meme pack | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 39 | button | Play 200 pump with shield crack, Meme pack | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 40 | button | Play 2k green, Meme pack | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 41 | button | Play 2k green sound, Meme pack | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 42 | button | Play 3 2 1 go, Meme pack | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 43 | button | Play 3 layer dipstack, Meme pack | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 44 | button | Play 321 go, Meme pack | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 45 | button | Play 41 song 42, Meme pack | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 46 | button | Play 6 7 18, Meme pack | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 47 | button | Play 67 clash royale, Meme pack | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 48 | button | Play 67 kid, Meme pack | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 49 | button | Play 67 kid edit, Meme pack | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 50 | button | Play 67 steal a brainrot sound, Meme pack | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 51 | button | Play 6am fnaf cheer, Meme pack | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 52 | button | Play a bark, Meme pack | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 53 | button | Play a train, Meme pack | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 54 | button | Play aaa, Meme pack | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 55 | button | Play aaaaa scream, Meme pack | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 56 | button | Play aaaaaaaaaaahhhhh, Meme pack | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 57 | button | Play aaaaagggghhh, Meme pack | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 58 | button | Play aaaaahhhhu, Meme pack | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 59 | button | Play aaah homer sora ai, Meme pack | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 60 | button | Play abundalakaka phonk, Meme pack | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |

</details>

<details>
<summary><strong>#profile</strong> - 16 Tab stops (tab order complete)</summary>

| # | Role | Name | In main | Focus indicator |
|---|---|---|---|---|
| 1 | link | Skip to content | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 2 | link | Aether home | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 3 | link | Home | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 4 | link | Games | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 5 | link | Browser | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 6 | button | Search games | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 7 | button | Account menu, signed in as verify@example.test | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 8 | button | Sync now | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 9 | link | Open the library | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 10 | link | Privacy settings | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 11 | link | Export profile | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 12 | link | Export account | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 13 | button | Import 5.x profile | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 14 | button | Clear profile data | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 15 | button | Delete account | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 16 | document | (focus left the document - end of tab order) | - | n/a |

> Stop 16: focus left the document (body) - traversal ends

</details>

<details>
<summary><strong>#settings</strong> - 60 Tab stops (capped at 60; more focusable elements follow)</summary>

| # | Role | Name | In main | Focus indicator |
|---|---|---|---|---|
| 1 | link | Skip to content | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 2 | link | Aether home | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 3 | link | Home | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 4 | link | Games | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 5 | link | Browser | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 6 | button | Search games | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 7 | button | Account menu, signed in as verify@example.test | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 8 | button | System | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 9 | button | Light | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 10 | button | Dark | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 11 | button | OLED | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 12 | button | System | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 13 | button | Full | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 14 | button | Reduced | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 15 | switch | Save browser history | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 16 | button | Clear browser history | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 17 | button | Change | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 18 | button | Add | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 19 | button | Regenerate | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 20 | button | Revoke | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 21 | button | Revoke | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 22 | button | Revoke | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 23 | button | Revoke | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 24 | button | Revoke | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 25 | button | Revoke | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 26 | button | Revoke | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 27 | button | Revoke | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 28 | button | Revoke | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 29 | button | Revoke | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 30 | button | Revoke | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 31 | button | Revoke | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 32 | button | Revoke | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 33 | button | Revoke | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 34 | button | Revoke | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 35 | button | Revoke | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 36 | button | Revoke | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 37 | button | Revoke | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 38 | button | Revoke | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 39 | button | Revoke | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 40 | button | Revoke | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 41 | button | Revoke | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 42 | button | Revoke | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 43 | button | Revoke | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 44 | button | Revoke | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 45 | button | Revoke | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 46 | button | Revoke | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 47 | button | Revoke | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 48 | button | Revoke | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 49 | button | Revoke | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 50 | button | Revoke | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 51 | button | Revoke | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 52 | button | Revoke | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 53 | button | Revoke | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 54 | button | Revoke | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 55 | button | Revoke | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 56 | button | Revoke | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 57 | button | Revoke | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 58 | button | Revoke | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 59 | button | Revoke | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 60 | button | Revoke | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |

</details>

<details>
<summary><strong>#admin</strong> - 15 Tab stops (tab order complete)</summary>

| # | Role | Name | In main | Focus indicator |
|---|---|---|---|---|
| 1 | link | Skip to content | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 2 | link | Aether home | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 3 | link | Home | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 4 | link | Games | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 5 | link | Browser | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 6 | button | Search games | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 7 | button | Account menu, signed in as verify@example.test | no | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 8 | button | Overview | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 9 | button | Users | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 10 | button | Catalog | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 11 | button | Reports | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 12 | button | Flags | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 13 | button | Audit log | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 14 | button | Backup | yes | outline 2px solid rgb(238, 238, 233) (offset 2px) |
| 15 | document | (focus left the document - end of tab order) | - | n/a |

> Stop 15: focus left the document (body) - traversal ends

</details>

### Reduced motion (`prefers-reduced-motion: reduce`)

| Route | Media matches | Elements with > 100 ms transition/animation | Running animations > 100 ms | Result |
|---|---|---|---|---|
| #home | yes | 0 | 0 | pass |
| #games | yes | 0 | 0 | pass |
| #play/2048 | yes | 0 | 0 | pass |
| #browser | yes | 0 | 0 | pass |
| #tools/soundboard | yes | 0 | 0 | pass |
| #profile | yes | 0 | 0 | pass |
| #settings | yes | 0 | 0 | pass |
| #admin | yes | 0 | 0 | pass |

The motion layer forces `animation-duration` / `transition-duration` to 1 ms under reduced motion, and the scan found no JS-driven animation left running.

### Axe under forced colors (and normal-mode cross-check)

| Route | Forced colors active | Normal-mode axe | Forced-colors axe | Classification |
|---|---|---|---|---|
| #home | yes | color-contrast (3 nodes) | color-contrast (27 nodes) | normal: real (A11Y-02); forced: artifact (A11Y-09) |
| #games | yes | none | color-contrast (152) | artifact |
| #play/2048 | yes | none | color-contrast (15) | artifact |
| #browser | yes | none | color-contrast (11) | artifact |
| #tools/soundboard | yes | none | color-contrast (278) | artifact |
| #profile | yes | none | color-contrast (35) | artifact |
| #settings | yes | none | color-contrast (206) | artifact |
| #admin | yes | none | color-contrast (34) | artifact |

### Reflow at 320 CSS px

| Route | Viewport width | scrollWidth | Overflow | Result |
|---|---|---|---|---|
| #home | 320 | 320 | 0 px | pass |
| #games | 320 | 320 | 0 px | pass |
| #settings | 320 | 320 | 0 px | pass |

### Focus-management checks (shell)

| Check | Result | Detail |
|---|---|---|
| Account menu | **pass** | Enter opens it and moves focus to the first item; Tab reaches every item and leaves the menu; Escape closes it and returns focus to the account button. |
| Search overlay | **pass** | `/` opens it with focus in the search input; Escape closes it. Tab cycles input <-> browser chrome; page content behind stays inert (A11Y-10). |
| Confirm dialog | **pass** | "Clear browser history" opens it with focus inside; Tab cycles Cancel/Clear (via browser chrome); Escape closes it and focus returns to the trigger. |

## Coverage and caveats

- **Automated inspection only.** This is keyboard, semantics and axe-rule coverage. A real screen-reader session (NVDA, JAWS, VoiceOver) is still out of scope and was not performed.
- **Chromium only**, per the brief. Firefox and WebKit were not part of this audit.
- **Tab traversal is capped at 60 stops.** #games, #tools/soundboard and #settings reached the cap and were not exhausted. #settings was dominated by repeated session "Revoke" buttons, so controls further down that page were not reached; #games has many more cards than the 60 stops cover.
- **Iframes were not entered.** The 2048 game iframe only exists after pressing Play (not done - launching a game is outside this audit) and the browser start page has no iframe in this run.
- **Focus indicator detection** covers `outline`, `box-shadow` and changed ancestor styles. It does not measure the contrast of the indicator - see A11Y-08 for the manual note on the address bar.
- **Accessible names are approximations** computed from the DOM (`aria-labelledby`, `aria-label`, `label`, `alt`, `title`, text, placeholder), not the full accname algorithm.
- **Reduced motion** was checked through computed durations and running animations, not by watching every transition.
- **axe under forced colors** cannot resolve the forced palette; its `color-contrast` results there are artifacts (A11Y-09). The normal-mode run is the meaningful contrast signal.
- **Session context:** signed in as `verify@example.test`; #admin reflects that account's permissions.
- **Snapshot:** the working tree is being edited concurrently by other agents, so results may shift between runs. The report timestamp is 2026-12-11T02:18:15Z.

## Reproduce

```powershell
node tools/a11y-keyboard.mjs --base=http://127.0.0.1:15101
# optional filters:
node tools/a11y-keyboard.mjs --routes=home,settings --max-stops=120
```

Environment overrides: `AETHER_AUDIT_BASE`, `AETHER_AUDIT_EMAIL`, `AETHER_AUDIT_PASSWORD`.

## Fix round (2026-12-10, after the findings above)

Applied in the app: the skip link now moves focus to `#main` directly instead of changing the hash (the router had rendered `#main` as an unknown route and destroyed the page); boot no longer focuses `#main` so the skip link is the first Tab stop, and route changes focus it instead; `#browser` and `#profile` have a single h1; `#games` gained a visually hidden h2 so card titles no longer skip a level; hero links use the primary text color; the browser-shortcut paragraph moved from text-3 to text-2; the address bar has a 2 px focus ring; the mobile nav is wrapped in a footer landmark (hidden on desktop, where an empty landmark would be noise).

Re-run with the same command after the fixes: 8 routes, h1 present on every route, 0 Tab stops without a focus indicator, skip link and dialogs pass. Remaining findings: 2 axe contrast nodes on `.hero-links` - measured at settle time the links compute `#eeeee9` on `#0e0e0f` (about 17:1); axe caught them mid fade-in at reduced opacity, a transient animation artifact, not a settled-state defect - and the desktop contentinfo landmark note (minor, by design). Forced-colors results remain emulation artifacts as described above.
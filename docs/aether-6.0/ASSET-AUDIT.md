# Aether 6.0 static asset audit

Read-only audit of every static asset the app references: catalog artwork, the icon
sprite, soundboard/meme/private audio, fonts, CSS `url()` targets and the favicon links.
Nothing under `data/`, `public/` or `media/` was modified.

- Date: 2026-12-10
- Node: 24 (Windows)
- Tool: `tools/asset-audit.mjs` (self-contained ES module, no server required)

## Exact command

From the repository root:

```powershell
node tools/asset-audit.mjs
```

Useful variants:

```powershell
node tools/asset-audit.mjs --skip-remote   # offline: local checks only
node tools/asset-audit.mjs --json          # machine-readable report (includes every remote status/content-type)
node tools/asset-audit.mjs --timeout=15000 --concurrency=6
```

Exit code is `0` when nothing failed and `1` when at least one check failed.

## Counts per category

Full run, remote artwork checks enabled (two consecutive runs produced the same result):

| Category | Checked | OK | Failed |
|---|---:|---:|---:|
| Catalog artwork — local SVG (`public/assets/catalog/*.svg`) | 118 | 118 | 0 |
| Catalog artwork — remote logo URL (unique URLs) | 128 | 128 | 0 |
| Catalog artwork — monogram fallback | 0 | 0 | 0 |
| Icon sprite references (`#i-*` in `index.html` + `public/*.js`) | 26 | 26 | 0 |
| Soundboard WAV (`public/sounds/manifest.js`) | 14 | 14 | 0 |
| Meme pack audio (`media/meme`, served via `/api/sounds`) | 4924 | 4924 | 0 |
| Private pack audio (`public/sounds/private/meme-sound-pack`) | 4924 | 4924 | 0 |
| Other inline audio references | 0 | 0 | 0 |
| Fonts (`@font-face` src in `public/styles/*.css`) | 1 | 1 | 0 |
| CSS `url()` references (`public/styles/*.css`) | 1 | 1 | 0 |
| favicon / manifest / apple-touch links (`public/index.html`) | 1 | 1 | 0 |
| **Total** | **10137** | **10137** | **0** |

Catalog entry status (246 entries: 205 games + 41 apps): **118 local**, **128 remote**,
**0 monogram**, **0 quarantined**. All 118 local SVGs exist, are non-empty and contain an
`<svg>` root. All 128 remote URLs answered `200` with an image content type
(54 `image/jpeg`, 73 `image/png`, 1 `image/webp`).

## Failure table

No failures.

| Check | Asset | Reason |
|---|---|---|
| — | — | None |

## Warnings (not failures)

| Category | Count | Detail |
|---|---:|---|
| Meme pack audio | 2150 | 2149 files are MP4/M4A containers and 1 is a WAV, all named `.mp3`. Browsers normally play them (the server sends `audio/mpeg`), but the extension does not match the container. |
| Private pack audio | 2150 | Same files/containers as the meme pack. |
| Icon sprite | 7 | Defined but never referenced: `i-alert`, `i-check`, `i-close`, `i-key`, `i-menu`, `i-trash`, `i-wifi-off`. Not an error. |

## How each check works

1. **Catalog artwork** — `data/games.json` is walked with the same rules as
   `server/catalog.js` (`isRemote`, the `LOCAL_ARTWORK` regex, duplicate-id/duplicate-url/
   invalid-url quarantine). Local paths are resolved under `public/` and checked for
   existence, size and an `<svg>` root. Remote URLs are de-duplicated and fetched with
   `GET`, redirects followed, a 15 s timeout and the body stream cancelled immediately
   after headers (body size capped). HTTP status and content-type are recorded per URL in
   the `--json` report (`catalog.remoteResults`); a check fails unless the response is 2xx
   **and** the content type is `image/*`.
2. **Icon sprite** — the sprite lives inline in `public/index.html`
   (`<svg class="icon-sprite"><symbol id="i-...">`). Every `<use href="#i-...">` in the page,
   plus every literal name passed to `icon('...')` or written as `#i-...` in `public/*.js`,
   is matched against the symbol ids.
3. **Audio** — every entry in the bundled `public/sounds/manifest.js` must exist under
   `public/sounds`, be larger than a WAV header and start with `RIFF`/`WAVE`; the declared
   `bytes` field is compared with the file size. The meme manifest
   (`/api/sounds/<file>` → `media/meme/<file>`) and the private manifest
   (`/sounds/private/meme-sound-pack/<file>`) are also checked for existence, a recognizable
   audio container and a sane size (≤ 100 MB). Other audio paths quoted in the page,
   top-level scripts or styles are checked too (none found).
4. **Fonts** — every `url(...)` inside an `@font-face` block in `public/styles/*.css` is
   resolved (root-absolute against `public/`, relative against the CSS file) and must exist
   and be non-empty.
5. **CSS `url()`** — same resolution for every other `url(...)` in `public/styles/*.css`;
   `data:`, `http(s):`, `#` and `about:` targets are ignored.
6. **favicon / manifest / apple-touch** — every `<link rel="icon|shortcut|apple-touch-icon|manifest">`
   in `public/index.html` must resolve to an existing, non-empty local file (PNG magic is
   checked for `.png`).

## Caveats

- **Remote hosts can be flaky.** Two runs on 2026-12-10 returned `200` + `image/*` for all
  128 logo URLs, but CDNs (Poki, CrazyGames, raw.githubusercontent.com, …) may rate-limit,
  block non-browser user agents or time out later. Such a result is reported as a failure
  with its HTTP status/content-type, not as a missing file. Use `--skip-remote` for an
  offline-only audit.
- **No Referer/browser context.** Remote fetches send no `Referer` and use Node's default
  user agent, so hotlink protection may reject them even though the app (loaded from its
  own origin in a browser) could display the image.
- **Server-gated audio.** The meme pack is served by `/api/sounds/:file` (auth required)
  from `media/meme`, and the private manifest is only served to the owner. Both were
  verified on disk, not over HTTP. `/api/sounds` entries are not static assets and are
  mapped to their source files for the check.
- **Container mismatch.** 2150 of 4924 files in each pack are MP4/M4A (or WAV) content with
  an `.mp3` name. They are valid audio containers, so they count as OK with a warning;
  strict `.mp3` clients could refuse them.
- **Sprite blind spot.** `app.js` builds icon markup dynamically (`#i-${name}`); the audit
  covers every literal name passed to it. A name constructed at runtime from non-literal
  data would not be visible to a static audit.
- **Page links.** `public/index.html` currently declares only a favicon
  (`/assets/favicon.png`); there is no web manifest or apple-touch-icon link to check.
- **Scope.** Only `public/styles/*.css` was audited for CSS references, as requested.
  `public/proxy-viewer.css` contains no `url()` or `@font-face` rules, so nothing is missed
  there.
- **Snapshot.** The audit reflects the working tree at run time. Other in-flight changes to
  the page, scripts or styles can add new references later; re-run the command after they
  land.

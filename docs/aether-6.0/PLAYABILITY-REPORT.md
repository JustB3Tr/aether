# Aether 6.0 - Catalog Playability Sweep

**Date:** 2026-12-10
**Server:** local hosted-mode instance at `http://127.0.0.1:15101` (signed in as the verification account)
**Catalog:** 246 public entries (205 games, 41 apps), all `availability: proxy`, none quarantined
**Tool:** `tools/playability-sweep.mjs`

## Commands

Authoritative run (serial - see "Why concurrency 1" below):

```
node tools/playability-sweep.mjs --base http://127.0.0.1:15101 --concurrency 1 --timeout 25000 --out docs/aether-6.0/playability-sweep.csv
```

Comparison run with the default concurrency (same catalog, same day):

```
node tools/playability-sweep.mjs --base http://127.0.0.1:15101 --concurrency 3 --timeout 25000 --out docs/aether-6.0/playability-sweep.csv
```

The script signs in, fetches `GET /api/games`, then for every entry opens `#play/<id>`, clicks the "Play" button (`[data-action="start-proxy"]`), and inspects the same-origin viewer document: `#status` (overlay title/detail) and `#targetFrame` (the proxied document). An entry is `loaded` when the target frame points at a proxy prefix (`/service/`, `/service-sj/`, or a Rammerhead session path) and the viewer status is hidden or the target document has body content. Per-entry budget is 25 s; the script stops starting entries after 55 minutes and writes the rest as `not-run`.

## Results

| result | count |
| --- | --- |
| loaded | 245 |
| blocked-or-empty | 1 |
| viewer-error | 0 |
| timeout | 0 |
| play-missing | 0 |
| crash | 0 |
| not-run | 0 |
| **total** | **246** |

All 246 entries were covered. The authoritative run took 909 s, well inside the 55-minute budget.

### What is inside the 245 "loaded" rows

`loaded` is a frame-level result, not a playability verdict. The detail column splits it (categories overlap):

| pattern | count | example ids |
| --- | --- | --- |
| Ultraviolet's own error page (`title=Error`, "Error processing your request") | 3 | run-3, duck-life-4, bloxorz |
| Cloudflare / bot challenge | 12 | chess, cookie-clicker, lichess, claude-5502a6, stack-overflow-6f60e0, codepen-180f80 |
| Sign-in wall | 2 titled, 2 more Google bodies | google-drive-27d531, google-docs-862326, gmail-c79ac1, google-sheets-66b833 |
| No visible body text, DOM present (canvas/script shell) | 69 | krunker, shell-shockers, 2048 |
| Visible body text | 175 | poki, wikipedia-186806, tagpro |
| Best-effort ArrowLeft changed the target DOM | 185 | - |
| ArrowLeft changed nothing | 60 | - |

## Top failure patterns

1. **Proxy transport saturation at concurrency 3 (the big one).** In the default concurrency-3 run, 176 of 246 rows ended on Ultraviolet's internal error page ("Error processing your request"), e.g. `poki`, `crazygames`, `crossy-road`, `basketball-stars`, `pac-man`. The same catalog run serially produced only 3 such rows. The evidence points at the proxy transport (Wisp/bare) being exhausted by three simultaneous proxied launches in one browser, after which Ultraviolet renders its error template instead of the site. Parallel results are therefore load-test data, not playability data.
2. **Cloudflare / bot interstitials (12).** `chess`, `cookie-clicker`, `gartic-phone`, `typing-club`, `lichess`, `baseball-bros`, `slow-roads`, `basket-bros`, `claude-5502a6`, `stack-overflow-6f60e0`, `khan-academy-26480a`, `codepen-180f80`. Aether does not solve CAPTCHAs, so these are effectively blocked.
3. **Ultraviolet error page even when serial (3).** `run-3`, `duck-life-4`, `bloxorz`.
4. **Blocked-or-empty (1).** `discord-77c07c` - the target frame existed but stayed empty and the viewer status never hid within 25 s.
5. **Sign-in walls.** `google-drive-27d531`, `google-docs-862326`, `gmail-c79ac1`, `google-sheets-66b833` show Google's sign-in flow rather than usable content.

## Interpretation

- **A loaded frame is not proof of interactive gameplay.** The sweep verifies that the proxy delivered a document, plus one best-effort `ArrowLeft` key. It does not verify canvas rendering, input handling, sound, multiplayer, cookies or saves. Canvas games commonly produce no DOM change from a key press, so `no-dom-change` (60 rows) does not mean a game is broken, and `dom-changed` (185) does not mean it is playable or fun.
- Twelve challenge pages and four Google sign-in pages count as `loaded` because the viewer status hid and the proxied document had body content. They are not playable content. Excluding them, roughly 229 of 246 entries served a non-challenge document.
- The catalog's `availability: proxy` describes whether the route exists, not whether the upstream site works. Run one at a time, almost every entry proxies successfully; the tail is challenges, sign-in pages and transport errors.
- **Concurrency matters.** The default concurrency 3 produced 176 Ultraviolet error pages versus 3 serially. Use concurrency 1 for trustworthy per-entry results, or treat concurrent results as load-test findings.
- The Rammerhead entry `veck-io` loaded through its session-prefixed frame, like the Ultraviolet entries.

## Evidence

- `docs/aether-6.0/playability-sweep.csv` - 246 rows from the authoritative serial run (columns `id,name,availability,result,detail,seconds`).
- The concurrency-3 comparison CSV is kept locally at `.aether-6.0/concurrency3-run.csv` (not committed).

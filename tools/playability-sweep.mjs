#!/usr/bin/env node
// Playability sweep for the Aether catalog.
//
// Opens every public catalog entry the way a visitor does (#play/<id>, then
// "Play"), waits for the in-app proxy viewer, and records what it actually
// shows: a loaded target frame, a viewer error, an empty/blocked document, or
// a timeout. This is a smoke-level check, not proof that a game is
// interactive: a loaded frame can still be an ad wall, a login screen or a
// broken game.
//
// Requirements: the Aether server is already running, and Playwright's
// Chromium is installed (devDependency).
//
//   node tools/playability-sweep.mjs --base http://127.0.0.1:15101 \
//     --concurrency 3 --timeout 25000 --limit 0 \
//     --out docs/aether-6.0/playability-sweep.csv
//
// --limit 0 (the default) sweeps the whole catalog. The run stops starting new
// entries after 55 minutes; whatever is left is written as not-run.

import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const BUDGET_MS = 55 * 60 * 1000;
const DEFAULT_BASE = 'http://127.0.0.1:15101';
const COLUMNS = ['id', 'name', 'availability', 'result', 'detail', 'seconds'];
const SERVICE_PREFIX = /^\/service(?:-sj)?\//;
const RAMMER_PREFIX = /^\/[a-f0-9]{32}\//i;
const CHALLENGE_PATTERN = /just a moment|attention required|checking your browser|enable javascript and cookies|verifying you are not a bot|cf_chl/i;

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// A proxied page shares the renderer main thread with the viewer, so a busy
// game can block page.evaluate indefinitely. Never let one call outlive the
// entry budget.
const withTimeout = (promise, ms, label) => Promise.race([
  promise,
  new Promise((_, reject) => setTimeout(() => reject(new Error(`${label} timed out after ${ms} ms`)), ms)),
]);

function usage() {
  return `Usage: node tools/playability-sweep.mjs [options]

  --base <url>          Aether server to sweep (default ${DEFAULT_BASE})
  --concurrency <n>     Parallel browser contexts, 1-8 (default 3)
  --timeout <ms>        Per-entry launch budget (default 25000)
  --limit <n>           Only sweep the first n entries (0 = whole catalog)
  --out <path>          CSV output (default docs/aether-6.0/playability-sweep.csv)
  --email <address>     Sweep account (default AETHER_SWEEP_EMAIL or the verification account)
  --password <secret>   Sweep password (default AETHER_SWEEP_PASSWORD or the verification account password)

Signs in against the server first; every entry is opened through the same
in-app proxy a visitor gets.`;
}

function parseArgs(argv) {
  const options = {
    base: DEFAULT_BASE,
    concurrency: 3,
    timeout: 25000,
    limit: 0,
    out: 'docs/aether-6.0/playability-sweep.csv',
    email: process.env.AETHER_SWEEP_EMAIL || 'verify@example.test',
    password: process.env.AETHER_SWEEP_PASSWORD || 'Aether-verify-123!',
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const separator = arg.indexOf('=');
    const key = separator === -1 ? arg : arg.slice(0, separator);
    const inline = separator === -1 ? undefined : arg.slice(separator + 1);
    if (key === '--help' || key === '-h') { console.log(usage()); process.exit(0); }
    const value = inline ?? argv[++i];
    if (value === undefined) throw new Error(`${key} needs a value`);
    if (key === '--base') options.base = String(value).replace(/\/+$/, '');
    else if (key === '--concurrency') options.concurrency = Math.max(1, Math.min(8, Number(value) || 3));
    else if (key === '--timeout') options.timeout = Math.max(1000, Number(value) || 25000);
    else if (key === '--limit') options.limit = Math.max(0, Number(value) || 0);
    else if (key === '--out') options.out = value;
    else if (key === '--email') options.email = value;
    else if (key === '--password') options.password = value;
    else throw new Error(`Unknown option ${key}`);
  }
  return options;
}

const csvCell = value => {
  const text = String(value ?? '');
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

function writeCsv(path, rows) {
  const lines = [COLUMNS.join(',')];
  for (const row of rows) {
    if (!row) continue;
    lines.push(COLUMNS.map(column => csvCell(row[column])).join(','));
  }
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, `${lines.join('\n')}\n`);
}

async function signIn(context, options) {
  const response = await context.request.post(`${options.base}/api/auth/login`, {
    headers: { origin: options.base, 'x-aether-request': '1' },
    data: { email: options.email, password: options.password },
    timeout: 20_000,
  });
  if (!response.ok()) throw new Error(`Sign-in failed (HTTP ${response.status()}): ${(await response.text()).slice(0, 200)}`);
}

async function fetchCatalog(context, options) {
  const response = await context.request.get(`${options.base}/api/games`, {
    headers: { origin: options.base },
    timeout: 20_000,
  });
  if (!response.ok()) throw new Error(`Catalog request failed (HTTP ${response.status()})`);
  const payload = await response.json();
  // Quarantined entries are not public; the API already hides them, but never
  // sweep one by accident if that changes.
  return (payload.games || []).filter(entry => entry.availability !== 'quarantined');
}

function isProxiedPath(path) {
  return SERVICE_PREFIX.test(path) || RAMMER_PREFIX.test(path);
}

function isViewerError(title) {
  return /needs another route|could not be loaded|invalid destination|requires HTTPS/i.test(title);
}

// Runs inside the Aether page. Reads the same-origin proxy viewer document:
// the status overlay and the target frame the proxy is driving.
function viewerProbe() {
  const result = {
    frame: false, doc: false, statusPresent: false, statusVisible: false, title: '', detail: '',
    target: false, src: '', targetTitle: '', bodyText: -1, bodyNodes: -1, bodySample: '', bodyBlocked: false, ready: '',
  };
  const frame = document.getElementById('playerFrame');
  result.frame = Boolean(frame);
  let doc = null;
  try { doc = frame?.contentDocument; } catch { doc = null; }
  if (!doc) return result;
  result.doc = true;
  result.ready = doc.readyState;
  const status = doc.getElementById('status');
  if (status) {
    result.statusPresent = true;
    const style = doc.defaultView?.getComputedStyle(status);
    result.statusVisible = !status.hidden && style?.display !== 'none' && style?.visibility !== 'hidden';
    result.title = (doc.getElementById('statusTitle')?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 140);
    result.detail = (doc.getElementById('statusDetail')?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 180);
  }
  const target = doc.getElementById('targetFrame');
  if (target) {
    result.target = true;
    const raw = target.getAttribute('src') || '';
    try { result.src = new URL(raw, doc.baseURI).pathname.slice(0, 160); } catch { result.src = raw.slice(0, 160); }
    try {
      const targetDoc = target.contentDocument;
      result.targetTitle = (targetDoc?.title || '').replace(/\s+/g, ' ').trim().slice(0, 120);
      const body = targetDoc?.body;
      if (body) {
        const text = (body.innerText || '').trim();
        result.bodyText = text.length;
        result.bodyNodes = body.querySelectorAll('*').length;
        result.bodySample = text.replace(/\s+/g, ' ').slice(0, 160);
      }
    } catch { result.bodyBlocked = true; }
  }
  return result;
}

function classify(probe) {
  if (!probe || !probe.frame) return { result: 'timeout', detail: 'player frame never appeared' };
  if (!probe.doc) return { result: 'timeout', detail: 'player frame has no accessible document' };
  const proxied = SERVICE_PREFIX.test(probe.src) ? 'service' : RAMMER_PREFIX.test(probe.src) ? 'rammer' : '';
  const bodyContent = probe.bodyText > 0 || probe.bodyNodes > 0;
  // A missing #status element is not the same as a hidden one: the viewer
  // document may still be parsing. Only a present, hidden status counts.
  const statusHidden = probe.statusPresent && !probe.statusVisible;
  const status = probe.statusVisible ? `${probe.title}: ${probe.detail}` : '';
  const tags = [];
  if (CHALLENGE_PATTERN.test(`${probe.targetTitle} ${probe.bodySample}`)) tags.push('challenge');
  if (/sign in|log in|login|continue with/i.test(probe.targetTitle)) tags.push('signin');
  // Ultraviolet answers a failed upstream fetch with its own error document
  // (<title>Error</title>, "Error processing your request"). It has body
  // content, so it is technically a loaded frame, but it is a failure page.
  if (/Error processing your request|Failed to load/i.test(probe.bodySample)) tags.push('uv-error-page');
  else if (probe.targetTitle === 'Error') tags.push('error-page');
  // Loaded: the target frame points at a proxy prefix and the viewer either
  // hid its status or the proxied document has real body content. A hidden
  // status with body content is also accepted even if the path looks odd.
  if ((proxied && (statusHidden || bodyContent)) || (statusHidden && bodyContent)) {
    const bits = [proxied ? `target=${probe.src}` : `target=other:${probe.src}`, `body=${probe.bodyText}/${probe.bodyNodes}`];
    if (proxied === 'rammer') bits.push('rammerhead');
    if (probe.bodyBlocked) bits.push('body=cross-origin');
    if (probe.targetTitle) bits.push(`title=${probe.targetTitle}`);
    bits.push(...tags);
    return { result: 'loaded', detail: bits.join(' ') };
  }
  if (probe.statusVisible && isViewerError(probe.title)) return { result: 'viewer-error', detail: status };
  if (probe.target && proxied) {
    return { result: 'blocked-or-empty', detail: `target=${probe.src} body=${probe.bodyText}/${probe.bodyNodes} status=${probe.statusVisible ? 'visible' : probe.statusPresent ? 'hidden' : 'missing'} ${status}` };
  }
  if (probe.statusVisible) return { result: 'timeout', detail: `status ${status}` };
  return { result: 'timeout', detail: `target=${probe.src || '(none)'} body=${probe.bodyText}/${probe.bodyNodes}` };
}

// Best effort input check: one ArrowLeft into the proxied document, then see
// whether its DOM signature moved. A canvas game can react without any DOM
// change, so "no-dom-change" is not proof the game ignored the key.
async function probeInput(page, base) {
  const target = page.frames().find(frame => {
    if (frame === page.mainFrame()) return false;
    const url = frame.url();
    if (url.startsWith(`${base}/service/`) || url.startsWith(`${base}/service-sj/`)) return true;
    try {
      const parsed = new URL(url);
      return parsed.origin === new URL(base).origin && RAMMER_PREFIX.test(parsed.pathname);
    } catch { return false; }
  });
  if (!target) return 'key:n/a';
  const signature = () => target.evaluate(() => {
    const body = document.body;
    if (!body) return 'no-body';
    return `${body.innerText.length}:${body.querySelectorAll('*').length}:${location.href.length}`;
  });
  const before = await withTimeout(signature(), 5000, 'input probe');
  await target.locator('body').click({ position: { x: 6, y: 6 }, timeout: 2000 }).catch(() => {});
  await page.keyboard.press('ArrowLeft').catch(() => {});
  await page.waitForTimeout(400);
  const after = await withTimeout(signature(), 5000, 'input probe');
  return before === after ? 'key:no-dom-change' : 'key:dom-changed';
}

async function sweepEntry(page, entry, options) {
  // Monotonic clock: a wall-clock adjustment must not produce negative times.
  const startedAt = performance.now();
  const row = { id: entry.id, name: entry.name, availability: entry.availability, result: 'timeout', detail: '', seconds: 0 };
  const finish = (result, detail) => {
    row.result = result;
    row.detail = String(detail || '').replace(/\s+/g, ' ').trim().slice(0, 240);
    row.seconds = Number(((performance.now() - startedAt) / 1000).toFixed(1));
    return row;
  };
  try {
    await page.goto(`${options.base}/#play/${encodeURIComponent(entry.id)}`, { waitUntil: 'domcontentloaded', timeout: Math.min(20_000, options.timeout) });
    const play = page.locator('[data-action="start-proxy"]');
    let hasPlay = true;
    try {
      await play.waitFor({ state: 'visible', timeout: Math.min(12_000, options.timeout) });
    } catch { hasPlay = false; }
    if (!hasPlay) {
      const text = await page.evaluate(() => (document.body?.innerText || '').replace(/\s+/g, ' ').slice(0, 160)).catch(() => '');
      return finish('play-missing', `no Play button; page says: ${text}`);
    }
    await play.click({ timeout: 8000 });

    const deadline = startedAt + options.timeout;
    let probe = null;
    let probeError = '';
    while (performance.now() < deadline) {
      try { probe = await withTimeout(page.evaluate(viewerProbe), Math.min(8000, options.timeout), 'viewer probe'); }
      catch (error) { probeError = String(error.message || error).split('\n')[0]; break; }
      const proxied = isProxiedPath(probe.src);
      const bodyContent = probe.bodyText > 0 || probe.bodyNodes > 0;
      const statusHidden = probe.statusPresent && !probe.statusVisible;
      if ((proxied && (statusHidden || bodyContent)) || (statusHidden && bodyContent)) break;
      if (probe.statusVisible && isViewerError(probe.title)) break;
      await page.waitForTimeout(400);
    }
    if (!probe) return finish(/crash|closed/i.test(probeError) ? 'crash' : 'timeout', probeError || 'no player frame appeared');
    const verdict = classify(probe);
    if (verdict.result === 'loaded') {
      const input = await probeInput(page, options.base).catch(error => `key:error ${String(error.message || error).split('\n')[0].slice(0, 60)}`);
      verdict.detail = `${verdict.detail} ${input}`;
    }
    return finish(verdict.result, verdict.detail);
  } catch (error) {
    const message = String(error.message || error).split('\n')[0];
    if (page.isClosed() || /crash|target closed|page closed/i.test(message)) return finish('crash', message);
    return finish('timeout', message);
  }
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const outPath = resolve(options.out);
  const startedAt = performance.now();
  const budgetDeadline = startedAt + BUDGET_MS;
  console.log(`Aether playability sweep -> ${options.base}`);
  console.log(`concurrency ${options.concurrency}, per-entry timeout ${options.timeout} ms, output ${outPath}`);

  const browser = await chromium.launch({ headless: true });
  const bootstrap = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await signIn(bootstrap, options);
  let entries = await fetchCatalog(bootstrap, options);
  if (options.limit > 0) entries = entries.slice(0, options.limit);
  console.log(`signed in as ${options.email}; ${entries.length} public catalog entries to sweep`);

  const rows = new Array(entries.length).fill(null);
  let nextIndex = 0;
  let done = 0;
  const flush = () => writeCsv(outPath, rows);

  async function worker(context) {
    while (true) {
      if (performance.now() >= budgetDeadline) break;
      const index = nextIndex++;
      if (index >= entries.length) break;
      const entry = entries[index];
      const page = await context.newPage();
      let row;
      try {
        row = await sweepEntry(page, entry, options);
      } finally {
        // A wedged renderer can refuse to close; never let cleanup eat the budget.
        await withTimeout(page.close(), 5000, 'page close').catch(() => {});
        // Close popups a proxied site may have opened.
        for (const extra of context.pages()) await withTimeout(extra.close(), 5000, 'popup close').catch(() => {});
      }
      rows[index] = row;
      done++;
      flush();
      console.log(`[${String(done).padStart(3)}/${entries.length}] ${entry.id} -> ${row.result} (${row.seconds}s) ${row.detail.slice(0, 120)}`);
    }
  }

  const workers = [worker(bootstrap)];
  for (let slot = 1; slot < options.concurrency; slot++) {
    workers.push((async () => {
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      try {
        await signIn(context, options);
        await worker(context);
      } finally {
        await withTimeout(context.close(), 10_000, 'context close').catch(() => {});
      }
    })());
  }
  await Promise.allSettled(workers);
  await withTimeout(bootstrap.close(), 10_000, 'bootstrap close').catch(() => {});
  await withTimeout(browser.close(), 20_000, 'browser close').catch(() => {});

  const covered = rows.filter(Boolean).length;
  for (let i = 0; i < rows.length; i++) {
    if (rows[i]) continue;
    rows[i] = { id: entries[i].id, name: entries[i].name, availability: entries[i].availability, result: 'not-run', detail: 'not started before the 55-minute budget or an early stop', seconds: 0 };
  }
  flush();
  const counts = {};
  for (const row of rows) counts[row.result] = (counts[row.result] || 0) + 1;
  console.log(`covered ${covered}/${entries.length} in ${((performance.now() - startedAt) / 1000).toFixed(0)}s`);
  console.log(`results: ${Object.entries(counts).map(([key, value]) => `${key}=${value}`).join(' ')}`);
  console.log(`CSV written to ${outPath}`);
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

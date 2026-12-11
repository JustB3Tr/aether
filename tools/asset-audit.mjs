#!/usr/bin/env node
// Static asset audit for Aether.
//
// Checks, without starting the server:
//   1. Catalog artwork (data/games.json + the artwork rules in server/catalog.js):
//      local SVG files exist/non-empty, remote logo URLs answer with an image,
//      monogram fallbacks are counted.
//   2. Every icon referenced from public/index.html and public/*.js exists in the
//      inline SVG sprite in public/index.html.
//   3. Soundboard WAV files (public/sounds/manifest.js) are real RIFF/WAVE files,
//      plus the server-gated meme pack and private pack audio files.
//   4. @font-face sources in public/styles/*.css resolve to existing files.
//   5. url(...) references in public/styles/*.css resolve to existing local files.
//   6. favicon / apple-touch / manifest links in public/index.html resolve.
//
// Read-only: nothing under data/, public/ or media/ is written.
//
// Usage:
//   node tools/asset-audit.mjs                 # full audit (network for remote logos)
//   node tools/asset-audit.mjs --skip-remote   # offline: local checks only
//   node tools/asset-audit.mjs --json          # machine-readable report on stdout
//   node tools/asset-audit.mjs --timeout=15000 --concurrency=6
//
// Exit code: 0 when nothing failed, 1 when at least one check failed.

import { createHash } from 'node:crypto';
import { open, readFile, readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'public');
const STYLES = path.join(PUBLIC, 'styles');

const argv = process.argv.slice(2);
const flag = name => argv.includes(name);
const option = (name, fallback) => {
  const hit = argv.find(arg => arg.startsWith(`${name}=`));
  return hit ? hit.slice(name.length + 1) : fallback;
};

const SKIP_REMOTE = flag('--skip-remote');
const JSON_OUTPUT = flag('--json');
const TIMEOUT_MS = Number(option('--timeout', 15000));
const CONCURRENCY = Math.max(1, Number(option('--concurrency', 6)));

const AUDIO_EXT = /\.(wav|mp3|ogg|m4a|aac|flac)$/i;
const MAX_AUDIO_BYTES = 100 * 1024 * 1024;

function newCheck() {
  return { checked: 0, ok: 0, failed: 0, skipped: 0, warnings: [], failures: [] };
}

function record(check, id, verdict, reason = '') {
  check.checked += 1;
  if (verdict) check.ok += 1;
  else {
    check.failed += 1;
    check.failures.push({ id, reason });
  }
}

function skip(check, id, reason) {
  check.skipped += 1;
  check.failures.push({ id, reason, skipped: true });
}

// Resolve a URL-style path ("/assets/x.svg") to a file inside public/.
function publicFile(urlPath) {
  const clean = decodeURIComponent(String(urlPath).split(/[?#]/)[0]);
  const full = path.resolve(PUBLIC, clean.replace(/^\/+/, ''));
  if (full !== PUBLIC && !full.startsWith(PUBLIC + path.sep)) {
    throw new Error(`path escapes public/: ${urlPath}`);
  }
  return full;
}

async function fileInfo(file) {
  try {
    const info = await stat(file);
    return info.isFile() ? { exists: true, size: info.size } : { exists: false, size: 0 };
  } catch {
    return { exists: false, size: 0 };
  }
}

async function readHead(file, bytes) {
  const handle = await open(file, 'r');
  try {
    const buffer = Buffer.alloc(bytes);
    const { bytesRead } = await handle.read(buffer, 0, bytes, 0);
    return buffer.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

// Same helpers as server/catalog.js.
function normalizeURL(value) {
  try {
    const url = new URL(value);
    url.hash = '';
    return url.href.replace(/\/$/, '').toLowerCase();
  } catch {
    return '';
  }
}

function isRemote(value) {
  return typeof value === 'string' && /^https?:\/\//i.test(value);
}

const LOCAL_ARTWORK = /^\/assets\/catalog\/[a-z0-9][a-z0-9._-]*\.svg$/i;
function localArtwork(value) {
  return typeof value === 'string' && LOCAL_ARTWORK.test(value);
}

async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let next = 0;
  async function worker() {
    while (next < items.length) {
      const index = next++;
      results[index] = await fn(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  return results;
}

async function fetchRemote(url, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { redirect: 'follow', signal: controller.signal });
    const status = response.status;
    const contentType = response.headers.get('content-type') || '';
    const contentLength = response.headers.get('content-length');
    const finalUrl = response.url;
    // Cap the body: headers are all we need, so cancel the stream immediately.
    await response.body?.cancel();
    return { url, finalUrl, status, contentType, contentLength };
  } catch (error) {
    return { url, error: error.name === 'AbortError' ? `timeout after ${timeoutMs} ms` : error.message };
  } finally {
    clearTimeout(timer);
  }
}

// ---------------------------------------------------------------------------
// 1. Catalog artwork
// ---------------------------------------------------------------------------

async function auditCatalog() {
  const data = JSON.parse(await readFile(path.join(ROOT, 'data', 'games.json'), 'utf8'));
  const items = [...(data.games || []).map(item => ({ item, kind: 'game' })), ...(data.apps || []).map(item => ({ item, kind: 'app' }))];

  const seenUrls = new Map();
  const seenIds = new Set();
  const statuses = { local: 0, remote: 0, monogram: 0, quarantined: 0 };
  const local = newCheck();
  const remote = newCheck();
  const monogram = newCheck();
  const localFiles = new Set();
  const remoteEntries = new Map(); // url -> [entry ids]
  const remoteResults = []; // { url, status, contentType, ok } for every unique URL

  for (const { item, kind } of items) {
    let id = item.id;
    if (typeof id !== 'string' || !id) {
      const slug = String(item.name || 'entry').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'entry';
      id = `${slug}-${createHash('sha256').update(String(item.url || item.name || '')).digest('hex').slice(0, 6)}`;
    }
    const url = item.url || '';
    const localEntry = Boolean(item.local);
    const duplicateOf = seenUrls.get(normalizeURL(url) || `id:${id}`);

    let quarantine = null;
    if (seenIds.has(id)) quarantine = 'duplicate-id';
    else if (duplicateOf) quarantine = 'duplicate-url';
    else if (!isRemote(url) && !localEntry) quarantine = 'invalid-url';
    if (!quarantine) {
      seenUrls.set(normalizeURL(url) || `id:${id}`, id);
      seenIds.add(id);
    }

    if (quarantine) {
      statuses.quarantined += 1;
    } else if (isRemote(item.logo)) {
      statuses.remote += 1;
      const list = remoteEntries.get(item.logo) || [];
      list.push(`${kind}:${id}`);
      remoteEntries.set(item.logo, list);
    } else if (localArtwork(item.logo)) {
      statuses.local += 1;
      localFiles.add(item.logo);
      const file = publicFile(item.logo);
      const info = await fileInfo(file);
      if (!info.exists) record(local, item.logo, false, `missing file public${item.logo}`);
      else if (info.size === 0) record(local, item.logo, false, 'empty file');
      else {
        const head = await readHead(file, 2048);
        const text = head.toString('utf8').toLowerCase();
        if (!text.includes('<svg')) record(local, item.logo, false, `not an SVG document (${info.size} bytes)`);
        else record(local, item.logo, true);
      }
    } else {
      statuses.monogram += 1;
      record(monogram, `${kind}:${id}`, true, 'monogram fallback (no asset to verify)');
    }
  }

  if (!SKIP_REMOTE) {
    const urls = [...remoteEntries.keys()];
    const results = await mapLimit(urls, CONCURRENCY, url => fetchRemote(url, TIMEOUT_MS));
    for (const result of results) {
      const entries = remoteEntries.get(result.url) || [];
      const label = `${result.url} [${entries.length} entr${entries.length === 1 ? 'y' : 'ies'}]`;
      const ok = !result.error && result.status >= 200 && result.status <= 299 && /^image\//i.test(result.contentType);
      remoteResults.push({ url: result.url, finalUrl: result.finalUrl, status: result.status ?? null, contentType: result.contentType ?? null, error: result.error ?? null, ok });
      if (result.error) record(remote, label, false, result.error);
      else if (result.status < 200 || result.status > 299) record(remote, label, false, `HTTP ${result.status} (${result.contentType || 'no content-type'})`);
      else if (!/^image\//i.test(result.contentType)) record(remote, label, false, `HTTP ${result.status} but content-type ${result.contentType || 'missing'}`);
      else record(remote, label, true);
    }
  } else {
    for (const url of remoteEntries.keys()) {
      remoteResults.push({ url, status: null, contentType: null, skipped: true });
      skip(remote, url, 'remote check skipped (--skip-remote)');
    }
  }

  return {
    entries: items.length,
    statuses,
    local,
    remote,
    monogram,
    remoteResults,
    uniqueLocalFiles: localFiles.size,
    uniqueRemoteUrls: remoteEntries.size,
  };
}

// ---------------------------------------------------------------------------
// 2. Icon sprite
// ---------------------------------------------------------------------------

async function auditIcons() {
  const check = newCheck();
  const html = await readFile(path.join(PUBLIC, 'index.html'), 'utf8');

  const symbols = new Set();
  for (const match of html.matchAll(/<symbol\b[^>]*\bid="([^"]+)"/g)) symbols.add(match[1]);

  const referenced = new Map(); // id -> [source]
  const add = (id, source) => {
    const list = referenced.get(id) || [];
    list.push(source);
    referenced.set(id, list);
  };

  for (const match of html.matchAll(/<use\b[^>]*(?:href|xlink:href)="#([^"]+)"/g)) add(match[1], 'public/index.html');

  const jsFiles = (await readdir(PUBLIC)).filter(name => name.endsWith('.js')).sort();
  for (const name of jsFiles) {
    const source = await readFile(path.join(PUBLIC, name), 'utf8');
    for (const match of source.matchAll(/\bicon\(\s*['"]([a-z0-9-]+)['"]/g)) add(`i-${match[1]}`, `public/${name}`);
    for (const match of source.matchAll(/#(i-[a-z0-9-]+)/g)) add(match[1], `public/${name}`);
  }

  for (const [id, sources] of [...referenced.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    const where = [...new Set(sources)].join(', ');
    if (symbols.has(id)) record(check, `${id} (${where})`, true);
    else record(check, `${id} (${where})`, false, 'no matching <symbol> in the index.html sprite');
  }

  const unused = [...symbols].filter(id => !referenced.has(id)).sort();
  return { check, symbols: symbols.size, referenced: referenced.size, unused };
}

// ---------------------------------------------------------------------------
// 3. Audio
// ---------------------------------------------------------------------------

// Returns the audio container implied by the file header, or null.
function audioContainer(head) {
  if (head.length >= 12 && head.toString('ascii', 0, 4) === 'RIFF' && head.toString('ascii', 8, 12) === 'WAVE') return 'wav';
  if (head.toString('ascii', 0, 3) === 'ID3' || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0)) return 'mp3';
  if (head.length >= 8 && head.toString('ascii', 4, 8) === 'ftyp') return 'mp4';
  if (head.toString('ascii', 0, 4) === 'OggS') return 'ogg';
  if (head.toString('ascii', 0, 4) === 'fLaC') return 'flac';
  return null;
}

async function checkAudioFile(check, id, file, expected) {
  const info = await fileInfo(file);
  if (!info.exists) return record(check, id, false, `missing file ${path.relative(ROOT, file)}`);
  if (info.size === 0) return record(check, id, false, 'empty file');
  if (info.size > MAX_AUDIO_BYTES) return record(check, id, false, `implausible size ${info.size} bytes`);

  const head = await readHead(file, 12);
  const container = audioContainer(head);
  if (!container) return record(check, id, false, `no recognizable audio header (got ${head.toString('hex')})`);

  if (expected === 'wav') {
    if (info.size <= 44) return record(check, id, false, `too small for a WAV (${info.size} bytes)`);
    if (container !== 'wav') return record(check, id, false, `missing RIFF/WAVE header (got ${head.toString('hex')})`);
  }
  // MP4/M4A containers are common in the meme packs despite the .mp3 names;
  // browsers play them, so this is a warning rather than a failure.
  if (expected === 'mp3' && container !== 'mp3') check.warnings.push({ id, reason: `${container} container with an .mp3 extension` });
  return record(check, id, true);
}

async function auditAudio() {
  const bundled = newCheck();
  const bundledManifest = (await import(pathToFileURL(path.join(PUBLIC, 'sounds', 'manifest.js')).href)).default;
  for (const sound of bundledManifest) {
    const before = bundled.failed;
    await checkAudioFile(bundled, sound.file, publicFile(sound.file), 'wav');
    if (bundled.failed === before && typeof sound.bytes === 'number') {
      const info = await fileInfo(publicFile(sound.file));
      if (info.size !== sound.bytes) {
        bundled.failed += 1;
        bundled.ok -= 1;
        bundled.failures.push({ id: sound.file, reason: `size ${info.size} does not match manifest bytes ${sound.bytes}` });
      }
    }
  }

  // Meme pack: manifest file is /api/sounds/<name>.mp3, served from media/meme.
  const memePack = newCheck();
  const memeManifest = (await import(pathToFileURL(path.join(PUBLIC, 'sounds', 'meme-manifest.js')).href)).default;
  for (const sound of memeManifest) {
    const name = String(sound.file).replace(/^\/api\/sounds\//, '');
    await checkAudioFile(memePack, `media/meme/${name}`, path.join(ROOT, 'media', 'meme', name), 'mp3');
  }

  // Private pack: served statically from public/sounds/private/meme-sound-pack.
  const privatePack = newCheck();
  const privateManifestFile = path.join(PUBLIC, 'sounds', 'private', 'manifest.js');
  const privateManifest = (await import(pathToFileURL(privateManifestFile).href)).default;
  for (const sound of privateManifest) {
    if (!String(sound.file).startsWith('/sounds/')) {
      skip(privatePack, sound.file, 'not a static sound path');
      continue;
    }
    await checkAudioFile(privatePack, sound.file, publicFile(sound.file), 'mp3');
  }

  // Any other audio path mentioned in the page, top-level scripts or styles.
  const inline = newCheck();
  const sources = [path.join(PUBLIC, 'index.html'), ...(await readdir(PUBLIC)).filter(n => n.endsWith('.js')).map(n => path.join(PUBLIC, n)), ...(await readdir(STYLES)).filter(n => n.endsWith('.css')).map(n => path.join(STYLES, n))];
  const seen = new Set();
  for (const source of sources) {
    const text = await readFile(source, 'utf8');
    for (const match of text.matchAll(/["'`](\/[^"'`\s]+\.(?:wav|mp3|ogg|m4a|aac|flac))["'`]/gi)) {
      const file = match[1];
      if (seen.has(file) || file.startsWith('/api/')) continue;
      seen.add(file);
      const covered = bundledManifest.some(s => s.file === file) || privateManifest.some(s => s.file === file);
      if (covered) continue;
      const info = await fileInfo(publicFile(file));
      if (!info.exists) record(inline, file, false, `missing file (referenced in ${path.relative(ROOT, source)})`);
      else if (info.size === 0) record(inline, file, false, 'empty file');
      else record(inline, file, true);
    }
  }

  return { bundled, memePack, privatePack, inline };
}

// ---------------------------------------------------------------------------
// 4 + 5. Fonts and CSS url() references
// ---------------------------------------------------------------------------

function resolveCssUrl(value, cssFile) {
  const raw = value.trim().replace(/^['"]|['"]$/g, '');
  if (/^(data:|https?:|#|about:)/i.test(raw)) return null;
  const clean = raw.split(/[?#]/)[0];
  if (clean.startsWith('/')) return publicFile(clean);
  return path.resolve(path.dirname(cssFile), clean);
}

async function auditStyles() {
  const fonts = newCheck();
  const urls = newCheck();
  const files = (await readdir(STYLES)).filter(name => name.endsWith('.css')).sort();

  for (const name of files) {
    const file = path.join(STYLES, name);
    const text = await readFile(file, 'utf8');

    for (const block of text.matchAll(/@font-face\s*{([^}]*)}/gi)) {
      const body = block[1];
      const family = (body.match(/font-family\s*:\s*([^;]+)/i) || [])[1]?.trim() || 'unknown family';
      for (const src of body.matchAll(/url\(\s*([^)]+)\)/gi)) {
        const resolved = resolveCssUrl(src[1], file);
        if (!resolved) continue;
        const info = await fileInfo(resolved);
        const id = `${family}: ${path.relative(ROOT, resolved)}`;
        if (!info.exists) record(fonts, id, false, `missing font file (${name})`);
        else if (info.size === 0) record(fonts, id, false, 'empty font file');
        else record(fonts, id, true);
      }
    }

    for (const match of text.matchAll(/url\(\s*([^)]+)\)/gi)) {
      const resolved = resolveCssUrl(match[1], file);
      if (!resolved) continue;
      const info = await fileInfo(resolved);
      const id = `${name}: ${path.relative(ROOT, resolved)}`;
      if (!info.exists) record(urls, id, false, 'missing local file');
      else if (info.size === 0) record(urls, id, false, 'empty local file');
      else record(urls, id, true);
    }
  }

  return { fonts, urls };
}

// ---------------------------------------------------------------------------
// 6. favicon / apple-touch / manifest links
// ---------------------------------------------------------------------------

async function auditPageLinks() {
  const check = newCheck();
  const html = await readFile(path.join(PUBLIC, 'index.html'), 'utf8');
  const wanted = /(^|\s)(icon|shortcut|apple-touch-icon|apple-touch-icon-precomposed|manifest)(\s|$)/i;

  for (const tag of html.matchAll(/<link\b[^>]*>/gi)) {
    const rel = (tag[0].match(/\brel="([^"]+)"/i) || [])[1] || '';
    if (!wanted.test(rel.trim())) continue;
    const href = (tag[0].match(/\bhref="([^"]+)"/i) || [])[1];
    if (!href) {
      record(check, `<link rel="${rel}">`, false, 'link has no href');
      continue;
    }
    if (/^https?:|^data:/i.test(href)) {
      skip(check, href, 'remote/data link, not a local asset');
      continue;
    }
    const file = publicFile(href);
    const info = await fileInfo(file);
    const id = `${rel.trim()}: ${href}`;
    if (!info.exists) record(check, id, false, `missing file public${href.split('?')[0]}`);
    else if (info.size === 0) record(check, id, false, 'empty file');
    else if (/\.png$/i.test(href)) {
      const head = await readHead(file, 8);
      const png = head[0] === 0x89 && head.toString('ascii', 1, 4) === 'PNG';
      if (!png) record(check, id, false, `not a PNG (magic ${head.toString('hex')})`);
      else record(check, id, true);
    } else record(check, id, true);
  }

  return check;
}

// ---------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------

function summarize(check) {
  return { checked: check.checked, ok: check.ok, failed: check.failed, skipped: check.skipped, warnings: check.warnings.length };
}

function printCheck(label, check) {
  const state = check.failed ? 'FAIL' : 'ok';
  console.log(`  ${label.padEnd(28)} checked ${String(check.checked).padStart(5)}  ok ${String(check.ok).padStart(5)}  failed ${String(check.failed).padStart(3)}  [${state}]`);
  const failures = check.failures.filter(failure => !failure.skipped);
  const shown = failures.slice(0, 25);
  for (const failure of shown) {
    console.log(`      - ${failure.id}: ${failure.reason}`);
  }
  if (failures.length > shown.length) {
    console.log(`      ... ${failures.length - shown.length} more failures (run with --json for the full list)`);
  }
  if (check.skipped) console.log(`      (${check.skipped} checks skipped)`);
  if (check.warnings.length) {
    const groups = new Map();
    for (const warning of check.warnings) groups.set(warning.reason, (groups.get(warning.reason) || 0) + 1);
    console.log(`      note: ${check.warnings.length} warnings - ${[...groups].map(([reason, count]) => `${count}x ${reason}`).join('; ')}`);
  }
}

async function main() {
  const report = { generatedAt: new Date().toISOString(), options: { remote: !SKIP_REMOTE, timeoutMs: TIMEOUT_MS, concurrency: CONCURRENCY } };

  const catalog = await auditCatalog();
  report.catalog = catalog;
  const icons = await auditIcons();
  report.icons = { ...summarize(icons.check), symbols: icons.symbols, referenced: icons.referenced, unused: icons.unused, failures: icons.check.failures };
  const audio = await auditAudio();
  report.audio = { bundled: summarize(audio.bundled), memePack: summarize(audio.memePack), privatePack: summarize(audio.privatePack), inline: summarize(audio.inline), failures: { bundled: audio.bundled.failures, memePack: audio.memePack.failures, privatePack: audio.privatePack.failures, inline: audio.inline.failures }, warnings: { memePack: audio.memePack.warnings, privatePack: audio.privatePack.warnings } };
  const styles = await auditStyles();
  report.fonts = summarize(styles.fonts);
  report.cssUrls = summarize(styles.urls);
  const links = await auditPageLinks();
  report.pageLinks = summarize(links);

  const checks = [
    ['catalog artwork (local)', catalog.local],
    ['catalog artwork (remote)', catalog.remote],
    ['catalog artwork (monogram)', catalog.monogram],
    ['icon sprite', icons.check],
    ['soundboard WAV', audio.bundled],
    ['meme pack audio', audio.memePack],
    ['private pack audio', audio.privatePack],
    ['other inline audio', audio.inline],
    ['fonts', styles.fonts],
    ['css url()', styles.urls],
    ['favicon/manifest links', links],
  ];
  const totals = checks.reduce((acc, [, check]) => ({ checked: acc.checked + check.checked, ok: acc.ok + check.ok, failed: acc.failed + check.failed }), { checked: 0, ok: 0, failed: 0 });
  report.totals = totals;

  if (JSON_OUTPUT) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log('Aether static asset audit');
    console.log(`root: ${ROOT}`);
    console.log(`remote logo checks: ${SKIP_REMOTE ? 'skipped' : `enabled (timeout ${TIMEOUT_MS} ms, concurrency ${CONCURRENCY})`}`);
    console.log('');
    console.log(`Catalog entries: ${catalog.entries}  local ${catalog.statuses.local}  remote ${catalog.statuses.remote}  monogram ${catalog.statuses.monogram}  quarantined ${catalog.statuses.quarantined}`);
    console.log(`  unique local artwork files: ${catalog.uniqueLocalFiles}; unique remote URLs: ${catalog.uniqueRemoteUrls}`);
    console.log('');
    for (const [label, check] of checks) printCheck(label, check);
    if (icons.unused.length) console.log(`\n  note: ${icons.unused.length} sprite symbols are never referenced: ${icons.unused.join(', ')}`);
    console.log('');
    console.log(`TOTAL checked ${totals.checked}  ok ${totals.ok}  failed ${totals.failed}`);
  }

  process.exitCode = totals.failed > 0 ? 1 : 0;
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});

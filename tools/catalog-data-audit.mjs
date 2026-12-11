#!/usr/bin/env node
// Read-only structural and semantic audit of the Aether catalog data set.
//
// Validates data/games.json against the fields the server (server/catalog.js,
// server/app.js) and the client (public/app.js) rely on, cross-checks the
// documented catalog matrix and playability sweep, and optionally compares the
// result with a running Aether server and resolves launch hostnames.
//
// Usage:
//   node tools/catalog-data-audit.mjs                # offline audit + local server probe
//   node tools/catalog-data-audit.mjs --dns          # also resolve launch hostnames
//   node tools/catalog-data-audit.mjs --no-server    # skip the 127.0.0.1:15101 probe
//   node tools/catalog-data-audit.mjs --server=http://127.0.0.1:15101
//   node tools/catalog-data-audit.mjs --json         # machine-readable findings
//
// Exit code: 0 when no high-severity finding exists, 1 otherwise. Medium, low
// and info findings are reported but do not fail the run. Nothing is written.

import { readFileSync, readdirSync, existsSync, mkdtempSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { lookup } from 'node:dns/promises';
import { createCatalog } from '../server/catalog.js';

const root = resolve(import.meta.dirname, '..');
const dataFile = join(root, 'data', 'games.json');
const matrixFile = join(root, 'docs', 'aether-6.0', 'game-matrix.csv');
const sweepFile = join(root, 'docs', 'aether-6.0', 'playability-sweep.csv');
const artworkDir = join(root, 'public', 'assets', 'catalog');

const argv = new Set(process.argv.slice(2));
const option = prefix => [...argv].find(arg => arg.startsWith(prefix))?.slice(prefix.length);
const withDns = argv.has('--dns');
const withJson = argv.has('--json');
const serverUrl = argv.has('--no-server') ? null : (option('--server=') || 'http://127.0.0.1:15101');
const SEVERITY_RANK = { high: 0, medium: 1, low: 2, info: 3 };
const DEVICES = new Set(['Mobile', 'Tablet', 'Desktop']);
const LAUNCH_VALUES = new Set(['proxy', 'rammer', 'direct', 'local']);

const findings = [];
function add(severity, rule, { id = '-', field = '-', problem }) {
  findings.push({ severity, rule, id, field, problem });
}

function readJson(file) {
  try {
    return JSON.parse(readFileSync(file, 'utf8'));
  } catch (error) {
    console.error(`Cannot read ${file}: ${error.message}`);
    process.exit(2);
  }
}

// Minimal RFC 4180 CSV parser: quotes, escaped quotes, embedded commas/newlines.
function parseCsv(file) {
  const text = readFileSync(file, 'utf8').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let cell = '';
  let quote = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (quote) {
      if (char === '"') {
        if (text[index + 1] === '"') { cell += '"'; index += 1; } else quote = false;
      } else cell += char;
    } else if (char === '"') quote = true;
    else if (char === ',') { row.push(cell); cell = ''; }
    else if (char === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += char;
  }
  if (cell !== '' || row.length) { row.push(cell.replace(/\r$/, '')); rows.push(row); }
  const usable = rows.filter(entry => entry.length > 1);
  if (!usable.length) return [];
  const [header, ...body] = usable;
  return body.map(entry => Object.fromEntries(header.map((key, index) => [key, entry[index] ?? ''])));
}

function normalizeURL(value) {
  try {
    const url = new URL(value);
    url.hash = '';
    return url.href.replace(/\/$/, '').toLowerCase();
  } catch {
    return '';
  }
}

function slug(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

const gamesData = readJson(dataFile);
if (!Array.isArray(gamesData.games)) add('high', 'schema-root', { field: 'games', problem: 'data/games.json has no "games" array' });
if (!Array.isArray(gamesData.apps)) add('high', 'schema-root', { field: 'apps', problem: 'data/games.json has no "apps" array' });
const rawEntries = [...(gamesData.games || []).map(item => ({ ...item, kind: 'game' })), ...(gamesData.apps || []).map(item => ({ ...item, kind: 'app' }))];

// Derive the exact runtime catalog twice: with and without the browser proxy.
async function buildCatalog(proxyAvailable) {
  const dir = mkdtempSync(join(tmpdir(), 'aether-catalog-audit-'));
  try {
    const catalog = createCatalog({ gamesData, usersDir: dir, deployment: 'local', proxyAvailable });
    await catalog.initialize();
    return { items: catalog.allItems(), summary: catalog.summary() };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
const withoutProxy = await buildCatalog(false);
const withProxy = await buildCatalog(true);

// Pair runtime records with their raw source entry (catalog preserves input order).
const runtime = withProxy.items;
const entries = runtime.map((item, index) => ({ item, raw: rawEntries[index] || {} }));

// ---------- 1. Schema and field types ----------
for (const { item, raw } of entries) {
  const id = item.id;
  if (typeof raw.name !== 'string' || !raw.name.trim()) add('high', 'schema-name', { id, field: 'name', problem: 'missing or empty name' });
  if (typeof raw.url !== 'string' || !raw.url.trim()) {
    if (raw.launch !== 'local') add('high', 'schema-url', { id, field: 'url', problem: 'missing or empty launch URL (and launch is not "local")' });
  }
  if (typeof raw.category !== 'string' || !raw.category.trim()) add('high', 'schema-category', { id, field: 'category', problem: 'missing category; library filters and cards fall back to "Game"' });
  if (raw.logo !== undefined && typeof raw.logo !== 'string') add('high', 'schema-logo', { id, field: 'logo', problem: `logo must be a string, got ${typeof raw.logo}` });
  if (raw.tags !== undefined && (!Array.isArray(raw.tags) || raw.tags.some(tag => typeof tag !== 'string'))) add('high', 'schema-tags', { id, field: 'tags', problem: 'tags must be an array of strings' });
  if (raw.devices !== undefined && !Array.isArray(raw.devices)) add('high', 'schema-devices', { id, field: 'devices', problem: 'devices must be an array' });
  if (raw.httpStatus !== undefined && !Number.isInteger(raw.httpStatus)) add('high', 'schema-http-status', { id, field: 'httpStatus', problem: `httpStatus must be an integer, got ${JSON.stringify(raw.httpStatus)}` });
  if (raw.featured !== undefined && typeof raw.featured !== 'boolean') add('high', 'schema-featured', { id, field: 'featured', problem: 'featured must be boolean' });
  if (raw.launch !== undefined && !LAUNCH_VALUES.has(raw.launch)) add('medium', 'schema-launch', { id, field: 'launch', problem: `unknown launch value "${raw.launch}" (allowed: ${[...LAUNCH_VALUES].join(', ')})` });
  if (Array.isArray(raw.devices)) for (const device of raw.devices) if (!DEVICES.has(device)) add('medium', 'schema-device', { id, field: 'devices', problem: `unknown device "${device}" (matrix generator understands ${[...DEVICES].join(', ')})` });
  if (raw.checkedAt !== undefined && !/^\d{4}-\d{2}-\d{2}/.test(String(raw.checkedAt))) add('medium', 'schema-checked-at', { id, field: 'checkedAt', problem: `checkedAt is not an ISO date: ${JSON.stringify(raw.checkedAt)}` });

  // Fields that are optional but silently degrade the client when absent.
  if (raw.id === undefined) add('medium', 'missing-id', { id, field: 'id', problem: 'no explicit id; server derives one from name+url hash, so saved favorites/recents and admin overrides can orphan if name or url changes' });
  if (raw.launch === undefined) add('low', 'missing-launch', { id, field: 'launch', problem: 'no launch hint; availability falls through to proxy (when available) or link-only' });
  if (raw.tags === undefined) add('low', 'missing-tags', { id, field: 'tags', problem: 'no tags; entry cannot be found by tag search' });
  if (raw.description === undefined) add('low', 'missing-description', { id, field: 'description', problem: 'no description; client search index contains the literal string "undefined" for this entry' });
  if (raw.source === undefined) add('low', 'missing-source', { id, field: 'source', problem: 'no source label; cards render an empty publisher line' });
  if (raw.access === undefined) add('low', 'missing-access', { id, field: 'access', problem: 'no access note (free/account/room-code expectations not stated)' });
  if (raw.sourceUrl === undefined) add('info', 'missing-source-url', { id, field: 'sourceUrl', problem: 'no sourceUrl; directLink falls back to url' });

  // Shape hygiene.
  if (typeof raw.name === 'string' && raw.name !== raw.name.trim()) add('low', 'name-whitespace', { id, field: 'name', problem: 'leading/trailing whitespace in name' });
  if (typeof raw.category === 'string' && (raw.category !== raw.category.trim() || /\s{2,}/.test(raw.category))) add('low', 'category-whitespace', { id, field: 'category', problem: `category has stray whitespace: ${JSON.stringify(raw.category)}` });
  if (Array.isArray(raw.tags) && new Set(raw.tags).size !== raw.tags.length) add('low', 'duplicate-tag', { id, field: 'tags', problem: `duplicate tags within entry: ${JSON.stringify(raw.tags)}` });
}

// ---------- 2. Uniqueness ----------
function duplicates(values) {
  const seen = new Map();
  for (const [id, value] of values) {
    if (value === undefined || value === null || value === '') continue;
    if (!seen.has(value)) seen.set(value, []);
    seen.get(value).push(id);
  }
  return [...seen].filter(([, ids]) => ids.length > 1);
}

for (const [id, ids] of duplicates(runtime.map(item => [item.id, item.id]))) add('high', 'duplicate-id', { id, field: 'id', problem: `runtime id is shared by ${ids.length} entries: ${ids.join(', ')}` });
for (const [id, ids] of duplicates(rawEntries.map((raw, index) => [raw.id || runtime[index].id, raw.id]))) add('high', 'duplicate-explicit-id', { id, field: 'id', problem: `explicit id appears ${ids.length} times` });
for (const [name, ids] of duplicates(rawEntries.map((raw, index) => [runtime[index].id, String(raw.name || '').toLowerCase()]))) add('high', 'duplicate-name', { id: ids[0], field: 'name', problem: `name "${name}" is used by ${ids.length} entries: ${ids.join(', ')}` });
for (const [url, ids] of duplicates(rawEntries.map((raw, index) => [runtime[index].id, raw.url]))) add('high', 'duplicate-url', { id: ids[1], field: 'url', problem: `url ${url} is used by ${ids.length} entries: ${ids.join(', ')}` });
for (const [url, ids] of duplicates(rawEntries.map((raw, index) => [runtime[index].id, normalizeURL(raw.url)]))) add('high', 'duplicate-normalized-url', { id: ids[1], field: 'url', problem: `normalized url ${url} is used by ${ids.length} entries; catalog.js would quarantine all but the first` });
for (const [logo, ids] of duplicates(rawEntries.map((raw, index) => [runtime[index].id, raw.logo]))) add('low', 'duplicate-logo', { id: ids[1], field: 'logo', problem: `artwork ${logo} is reused by ${ids.length} entries` });

// ---------- 3. URL hygiene ----------
function checkUrl(id, field, value) {
  if (typeof value !== 'string' || !value.trim()) return;
  if (/\s/.test(value)) add('high', 'url-whitespace', { id, field, problem: `URL contains whitespace: ${JSON.stringify(value)}` });
  let url;
  try { url = new URL(value); } catch { add('high', 'url-invalid', { id, field, problem: `URL does not parse: ${value}` }); return; }
  if (!['http:', 'https:'].includes(url.protocol)) add('high', 'url-scheme', { id, field, problem: `URL scheme is ${url.protocol}; only http(s) launches are supported` });
  if (url.username || url.password) add('medium', 'url-credentials', { id, field, problem: 'URL embeds credentials' });
  const host = url.hostname.toLowerCase();
  const privateHost = host === 'localhost' || host.endsWith('.local') || /^(127\.|0\.0\.0\.0$|10\.|192\.168\.|169\.254\.|172\.(1[6-9]|2\d|3[01])\.)/.test(host) || host === '[::1]' || host === '::1';
  if (privateHost) add('medium', 'url-private-host', { id, field, problem: `URL points at a local/private host: ${host}` });
}
for (const { item, raw } of entries) {
  checkUrl(item.id, 'url', raw.url);
  checkUrl(item.id, 'sourceUrl', raw.sourceUrl);
  checkUrl(item.id, 'previousUrl', raw.previousUrl);
}

// Optional DNS resolution. Failures are reported as low: DNS can be flaky under load.
const dns = { checked: 0, failed: 0 };
if (withDns) {
  const hosts = new Map();
  for (const { item, raw } of entries) {
    for (const [field, value] of [['url', raw.url], ['sourceUrl', raw.sourceUrl], ['previousUrl', raw.previousUrl]]) {
      if (typeof value !== 'string') continue;
      try { const host = new URL(value).hostname; if (!hosts.has(host)) hosts.set(host, { id: item.id, field }); } catch { /* already reported above */ }
    }
  }
  dns.checked = hosts.size;
  const queue = [...hosts.keys()];
  const lookupWithTimeout = host => Promise.race([
    lookup(host).then(() => 'ok', error => error.code || 'ERR'),
    new Promise(resolveTimeout => setTimeout(() => resolveTimeout('TIMEOUT'), 3000)),
  ]);
  const workers = Array.from({ length: 8 }, async () => {
    while (queue.length) {
      const host = queue.shift();
      const result = await lookupWithTimeout(host);
      if (result !== 'ok') { dns.failed += 1; add('low', 'dns-unresolved', { id: hosts.get(host).id, field: hosts.get(host).field, problem: `host ${host} did not resolve (${result})` }); }
    }
  });
  await Promise.all(workers);
}

// ---------- 4. Categories and tags ----------
// The UI builds its filter chips from the data (public/app.js categories()), so
// there is no fixed enum. Validate shape and collisions instead.
{
  const categories = new Map();
  for (const { item, raw } of entries) {
    if (typeof raw.category !== 'string') continue;
    const key = raw.category.trim().toLowerCase();
    if (!categories.has(key)) categories.set(key, new Set());
    categories.get(key).add(raw.category);
  }
  for (const [key, variants] of categories) if (variants.size > 1) add('medium', 'category-case-collision', { id: '-', field: 'category', problem: `category "${key}" appears with multiple spellings: ${[...variants].join(', ')}` });

  const tags = new Map();
  for (const { item, raw } of entries) {
    for (const tag of raw.tags || []) {
      if (typeof tag !== 'string') continue;
      if (tag !== tag.trim() || !tag) add('low', 'tag-shape', { id: item.id, field: 'tags', problem: `tag has stray whitespace: ${JSON.stringify(tag)}` });
      if (tag !== tag.toLowerCase()) add('low', 'tag-case', { id: item.id, field: 'tags', problem: `tag is not lowercase: ${JSON.stringify(tag)}` });
      if (/\s/.test(tag)) add('info', 'tag-with-space', { id: item.id, field: 'tags', problem: `tag uses spaces while most tags are single tokens: ${JSON.stringify(tag)}` });
      const normalized = slug(tag);
      if (!tags.has(normalized)) tags.set(normalized, new Set());
      tags.get(normalized).add(tag);
    }
  }
  for (const [normalized, variants] of tags) if (variants.size > 1) add('low', 'tag-normalized-collision', { id: '-', field: 'tags', problem: `tags normalize to "${normalized}": ${[...variants].join(', ')}` });
}

// ---------- 5. Artwork ----------
{
  const artwork = {};
  for (const item of runtime) artwork[item.artwork?.status || 'none'] = (artwork[item.artwork?.status || 'none'] || 0) + 1;
  for (const item of runtime) if (!['remote', 'local', 'monogram'].includes(item.artwork?.status)) add('medium', 'artwork-status', { id: item.id, field: 'logo', problem: `unexpected artwork status: ${item.artwork?.status}` });

  const files = existsSync(artworkDir) ? new Set(readdirSync(artworkDir)) : new Set();
  const referenced = new Set();
  for (const { item, raw } of entries) {
    if (typeof raw.logo !== 'string' || !raw.logo) { add('low', 'artwork-missing', { id: item.id, field: 'logo', problem: 'no logo; monogram fallback is shown' }); continue; }
    if (item.artwork?.status === 'local') {
      const base = raw.logo.split('/').pop();
      referenced.add(base);
      if (!files.has(base)) add('high', 'artwork-file-missing', { id: item.id, field: 'logo', problem: `local artwork file does not exist (case-sensitive): public/assets/catalog/${base}` });
      else {
        const body = readFileSync(join(artworkDir, base), 'utf8');
        if (!/<svg[\s>]/i.test(body)) add('medium', 'artwork-not-svg', { id: item.id, field: 'logo', problem: `${base} does not look like an SVG document` });
      }
      if (!raw.logoSource) add('low', 'artwork-provenance', { id: item.id, field: 'logoSource', problem: 'bundled local artwork has no recorded provenance' });
    } else if (item.artwork?.status === 'remote') {
      try {
        const url = new URL(raw.logo);
        if (!['http:', 'https:'].includes(url.protocol)) add('medium', 'artwork-url-scheme', { id: item.id, field: 'logo', problem: `remote artwork uses ${url.protocol}` });
        if (url.username || url.password) add('medium', 'artwork-url-credentials', { id: item.id, field: 'logo', problem: 'remote artwork URL embeds credentials; /api/artwork will refuse it' });
        if (url.hash) add('low', 'artwork-url-hash', { id: item.id, field: 'logo', problem: 'remote artwork URL has a fragment; the client strips it' });
      } catch { add('medium', 'artwork-url-invalid', { id: item.id, field: 'logo', problem: `remote artwork URL does not parse: ${raw.logo}` }); }
    }
  }
  for (const file of files) if (!referenced.has(file)) add('info', 'artwork-unreferenced', { id: '-', field: 'logo', problem: `public/assets/catalog/${file} is not referenced by any catalog entry` });
  runtime.artworkCounts = artwork;
}

// ---------- 6. Quarantine, availability and provenance ----------
for (const item of runtime) if (item.quarantine) add(item.quarantine.code === 'duplicate-id' || item.quarantine.code === 'duplicate-url' ? 'high' : 'medium', 'quarantined', { id: item.id, field: 'availability', problem: `${item.quarantine.code}: ${item.quarantine.reason}` });
{
  const known = new Set(['proxy', 'local', 'direct-embed-unverified', 'link-only', 'quarantined', 'archived']);
  for (const item of [...withoutProxy.items, ...withProxy.items]) if (!known.has(item.availability)) add('high', 'availability-unknown', { id: item.id, field: 'availability', problem: `unknown derived availability "${item.availability}"` });
}
for (const { item, raw } of entries) {
  if (raw.checkedAt !== undefined && raw.httpStatus === undefined) add('low', 'provenance-checked-no-status', { id: item.id, field: 'httpStatus', problem: `checkedAt ${raw.checkedAt} recorded but httpStatus is missing; verified.pageReachable stays null` });
  if (raw.httpStatus !== undefined && raw.checkedAt === undefined) add('medium', 'provenance-status-no-date', { id: item.id, field: 'checkedAt', problem: `httpStatus ${raw.httpStatus} recorded without a checkedAt date` });
  if (raw.httpStatus !== undefined && raw.httpStatus >= 400) add('medium', 'provenance-bad-status', { id: item.id, field: 'httpStatus', problem: `page returned HTTP ${raw.httpStatus} yet the entry stays available (no quarantine or unavailable marker)` });
  if (raw.httpStatus === undefined && raw.checkedAt === undefined) add('info', 'provenance-unverified', { id: item.id, field: 'checkedAt/httpStatus', problem: 'no reachability check recorded; verified.pageReachable is null' });
  if (raw.frameBlocked !== undefined) add('info', 'legacy-frame-blocked', { id: item.id, field: 'frameBlocked', problem: 'legacy 5.x metadata; the 6.0 launcher does not read frameBlocked' });
}

// ---------- 7. Cross-check the matrix and sweep CSVs ----------
function checkCsv(file, keyField, label) {
  if (!existsSync(file)) { add('info', `csv-missing-${label}`, { id: '-', field: keyField, problem: `${file} is not present` }); return; }
  const rows = parseCsv(file);
  const ids = new Set(runtime.map(item => item.id));
  const byId = new Map(runtime.map(item => [item.id, item]));
  const rowIds = new Set(rows.map(row => row[keyField]));
  for (const id of rowIds) {
    if (!ids.has(id)) {
      const count = rows.filter(row => row[keyField] === id).length;
      add('medium', `csv-stale-${label}`, { id, field: keyField, problem: `${label} has ${count} row(s) for an id that no longer exists in data/games.json` });
    }
  }
  for (const id of ids) if (!rowIds.has(id)) add('high', `csv-missing-${label}`, { id, field: keyField, problem: `catalog entry is missing from ${label}` });
  const seen = new Set();
  for (const row of rows) {
    const key = label === 'matrix' ? `${row.game_id}|${row.method}|${row.platform}|${row.mode}` : `${row.id}|${row.result}`;
    if (seen.has(key)) add('low', `csv-duplicate-${label}`, { id: row[keyField], field: keyField, problem: `duplicate ${label} row key: ${key}` });
    seen.add(key);
  }
  for (const row of rows) {
    const item = byId.get(row[keyField]);
    if (item && row.name && row.name !== item.name) add('medium', `csv-name-${label}`, { id: item.id, field: 'name', problem: `${label} says "${row.name}" but data says "${item.name}"` });
  }
}
checkCsv(matrixFile, 'game_id', 'matrix');
checkCsv(sweepFile, 'id', 'sweep');

// ---------- 8. Compare with the running server (read-only GET) ----------
const server = { url: serverUrl, reachable: false };
if (serverUrl) {
  try {
    const response = await fetch(`${serverUrl.replace(/\/$/, '')}/api/games`, { headers: { connection: 'close' }, signal: AbortSignal.timeout(2500) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const body = await response.json();
    server.reachable = true;
    server.summary = body.summary;
    server.states = {};
    for (const game of body.games) server.states[game.availability] = (server.states[game.availability] || 0) + 1;
    server.kinds = {};
    for (const game of body.games) server.kinds[game.kind] = (server.kinds[game.kind] || 0) + 1;
    server.ids = new Set(body.games.map(game => game.id));
    const localIds = new Set(runtime.map(item => item.id));
    for (const id of server.ids) if (!localIds.has(id)) add('high', 'server-extra-id', { id, field: 'id', problem: `server serves an id that is not in data/games.json` });
    for (const id of localIds) if (!server.ids.has(id)) add('high', 'server-missing-id', { id, field: 'id', problem: `catalog entry is not served by the running server` });
    if (body.summary.total !== withProxy.summary.total) add('high', 'server-total', { id: '-', field: 'summary.total', problem: `server reports ${body.summary.total} entries, data yields ${withProxy.summary.total}` });
    if (body.summary.games !== withProxy.summary.games) add('high', 'server-games', { id: '-', field: 'summary.games', problem: `server reports ${body.summary.games} games, data yields ${withProxy.summary.games}` });
    if (body.summary.apps !== withProxy.summary.apps) add('high', 'server-apps', { id: '-', field: 'summary.apps', problem: `server reports ${body.summary.apps} apps, data yields ${withProxy.summary.apps}` });
    if (body.summary.digest !== withProxy.summary.digest) add('medium', 'server-digest', { id: '-', field: 'summary.digest', problem: `server digest ${body.summary.digest} != local digest ${withProxy.summary.digest}` });
    const byId = new Map(body.games.map(game => [game.id, game]));
    for (const item of runtime) {
      const remote = byId.get(item.id);
      if (!remote) continue;
      if (remote.name !== item.name) add('medium', 'server-name', { id: item.id, field: 'name', problem: `server "${remote.name}" != data "${item.name}"` });
      if (remote.kind !== item.kind) add('medium', 'server-kind', { id: item.id, field: 'kind', problem: `server kind "${remote.kind}" != data kind "${item.kind}"` });
    }
  } catch (error) {
    server.error = error.message;
  }
}

// ---------- Report ----------
const counts = {
  entries: runtime.length,
  games: runtime.filter(item => item.kind === 'game').length,
  apps: runtime.filter(item => item.kind === 'app').length,
  withoutProxy: withoutProxy.summary.availability,
  withProxy: withProxy.summary.availability,
  artwork: runtime.artworkCounts,
  dns: withDns ? dns : null,
  server: server.reachable ? { total: server.summary.total, games: server.summary.games, apps: server.summary.apps, availability: server.states, kinds: server.kinds, digest: server.summary.digest } : null,
};

if (withJson) {
  console.log(JSON.stringify({ dataFile, counts, server: server.reachable ? { url: server.url, summary: server.summary, states: server.states } : { url: server.url, reachable: false, error: server.error }, findings }, null, 2));
} else {
  console.log(`Aether catalog audit - ${dataFile}`);
  console.log(`entries ${counts.entries} (games ${counts.games}, apps ${counts.apps})`);
  console.log(`availability without proxy: ${Object.entries(counts.withoutProxy).map(([key, value]) => `${key} ${value}`).join(', ') || 'none'}`);
  console.log(`availability with proxy:    ${Object.entries(counts.withProxy).map(([key, value]) => `${key} ${value}`).join(', ') || 'none'}`);
  console.log(`artwork: ${Object.entries(counts.artwork).map(([key, value]) => `${key} ${value}`).join(', ')}`);
  if (counts.dns) console.log(`dns: ${counts.dns.checked} hosts checked, ${counts.dns.failed} unresolved`);
  if (server.reachable) console.log(`server ${server.url}: ${server.summary.total} entries (${server.summary.games} games, ${server.summary.apps} apps), availability ${Object.entries(server.states).map(([key, value]) => `${key} ${value}`).join(', ')}, digest ${server.summary.digest}`);
  else console.log(`server ${server.url}: not reachable (${server.error || 'no response'}) - comparison skipped`);

  const grouped = new Map();
  for (const finding of findings) {
    const key = `${finding.rule}|${finding.field}|${finding.severity}|${finding.problem}`;
    if (!grouped.has(key)) grouped.set(key, { ...finding, ids: [] });
    grouped.get(key).ids.push(finding.id);
  }
  const rows = [...grouped.values()].sort((a, b) => SEVERITY_RANK[a.severity] - SEVERITY_RANK[b.severity] || a.rule.localeCompare(b.rule));
  console.log(`\nfindings: ${findings.length} (${['high', 'medium', 'low', 'info'].map(severity => `${severity} ${findings.filter(finding => finding.severity === severity).length}`).join(', ')})`);
  if (rows.length) {
    const severityWidth = 6;
    const fieldWidth = Math.min(18, Math.max(...rows.map(row => row.field.length), 5));
    console.log(`\n${'SEV'.padEnd(severityWidth)} ${'FIELD'.padEnd(fieldWidth)} IDS / PROBLEM`);
    for (const row of rows) {
      const ids = row.ids[0] === '-' ? '-' : row.ids.slice(0, 4).join(', ') + (row.ids.length > 4 ? ` +${row.ids.length - 4}` : '');
      console.log(`${row.severity.toUpperCase().padEnd(severityWidth)} ${row.field.slice(0, fieldWidth).padEnd(fieldWidth)} ${ids}`);
      console.log(`${' '.repeat(severityWidth + 1)}${' '.repeat(fieldWidth + 1)}${row.problem}`);
    }
  }
  const high = findings.filter(finding => finding.severity === 'high').length;
  console.log(`\nresult: ${high ? `${high} high-severity finding(s) - FAIL` : 'no high-severity findings - PASS'} (medium/low/info are advisory)`);
}
// Let Node close its handles cleanly (process.exit can trip a libuv assertion on Windows).
process.exitCode = findings.some(finding => finding.severity === 'high') ? 1 : 0;

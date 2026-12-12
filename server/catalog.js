import { createHash } from 'node:crypto';
import { createJsonStore } from './store.js';
import { join, resolve } from 'node:path';
import { existsSync, readdirSync } from 'node:fs';

const ROOT = resolve(import.meta.dirname, '..');
const LOCAL_GAMES_DIR = join(ROOT, 'aether', 'local', 'games');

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

// Original Aether cover artwork ships with the app under public/assets/catalog.
const LOCAL_ARTWORK = /^\/assets\/catalog\/[a-z0-9][a-z0-9._-]*\.svg$/i;

function localArtwork(value) {
  return typeof value === 'string' && LOCAL_ARTWORK.test(value);
}

// The 6.0 catalog is derived from the preserved 5.x catalog. Nothing is deleted:
// excluded entries stay in data/games.json and are marked unavailable with a reason.
export function createCatalog({ gamesData, usersDir, deployment, proxyAvailable = false, now = Date.now }) {
  const overridesStore = createJsonStore({ root: join(usersDir, 'system') });
  let overrides = { schemaVersion: 1, overrides: {} };
  const seenUrls = new Map();
  const seenIds = new Set();
  const items = [];
  // Ids with a finished local mirror (aether/local/games/<id>/manifest.json).
  const mirrored = new Set();

  function baseRecord(item, kind) {
    const record = { ...item, kind };
    if (typeof record.id !== 'string' || !record.id) {
      const slug = String(item.name || 'entry').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'entry';
      record.id = `${slug}-${createHash('sha256').update(String(item.url || item.name || '')).digest('hex').slice(0, 6)}`;
    }
    const url = item.url || '';
    const local = Boolean(item.local);
    const duplicateOf = seenUrls.get(normalizeURL(url) || `id:${record.id}`);
    if (seenIds.has(record.id)) record.quarantine = { reason: 'Duplicate catalog id', code: 'duplicate-id' };
    else if (duplicateOf) record.quarantine = { reason: `Duplicate of ${duplicateOf}`, code: 'duplicate-url' };
    else if (!isRemote(url) && !local) record.quarantine = { reason: 'No valid launch URL', code: 'invalid-url' };
    else if (isRemote(item.logo)) record.artwork = { status: 'remote' };
    else if (localArtwork(item.logo)) record.artwork = { status: 'local', reason: 'Bundled original Aether artwork' };
    else record.artwork = { status: 'monogram', reason: 'No verified remote artwork; generated monogram shown' };
    if (record.quarantine) record.available = false;
    if (!record.quarantine) {
      seenUrls.set(normalizeURL(url) || `id:${record.id}`, record.id);
      seenIds.add(record.id);
    }
    record.embedding = 'unverified';
    record.verified = {
      pageReachable: item.httpStatus === 200 ? true : item.httpStatus ? false : null,
      checkedAt: item.checkedAt || null,
      gameplay: false,
      note: 'A reachable page is not proof of playability',
    };
    return record;
  }

  for (const item of gamesData.games || []) items.push(baseRecord(item, 'game'));
  for (const item of gamesData.apps || []) items.push(baseRecord(item, 'app'));

  async function initialize() {
    overrides = await overridesStore.read('catalog-overrides', { schemaVersion: 1, overrides: {} });
    if (!overrides || typeof overrides !== 'object' || !overrides.overrides) overrides = { schemaVersion: 1, overrides: {} };
    // A mirror counts only once its manifest exists, so a half-finished download
    // is never advertised as locally available.
    try {
      for (const entry of readdirSync(LOCAL_GAMES_DIR, { withFileTypes: true })) {
        if (entry.isDirectory() && existsSync(join(LOCAL_GAMES_DIR, entry.name, 'manifest.json'))) mirrored.add(entry.name);
      }
    } catch { /* no mirrors yet: every title stays proxied */ }
  }

  function enriched(item) {
    const override = overrides.overrides[item.id] || {};
    const record = { ...item, ...override, override };
    let availability;
    if (record.quarantine || override.quarantined) availability = 'quarantined';
    else if (mirrored.has(item.id) && !record.localMirrorDisabled) availability = 'local';
    else if (record.launch === 'local') availability = 'local';
    // With the proxy installed every remote title opens in the Aether Browser,
    // including those previously kept as direct embeds.
    else if (record.launch === 'direct') availability = proxyAvailable ? 'proxy' : 'direct-embed-unverified';
    else if (proxyAvailable) availability = 'proxy';
    else availability = 'link-only';
    record.availability = availability;
    record.canEmbed = availability === 'direct-embed-unverified';
    record.canLocal = availability === 'local';
    record.localPath = availability === 'local' ? `/local-games/${encodeURIComponent(record.id)}/` : null;
    record.directLink = isRemote(record.sourceUrl) ? record.sourceUrl : isRemote(record.url) ? record.url : null;
    record.canProxy = proxyAvailable && Boolean(record.directLink);
    return record;
  }

  function publicItems({ kind, includeQuarantined = false } = {}) {
    return items
      .filter(item => !kind || item.kind === kind)
      .map(enriched)
      .filter(item => includeQuarantined || item.availability !== 'quarantined');
  }

  function allItems({ kind } = {}) {
    return items.filter(item => !kind || item.kind === kind).map(enriched);
  }

  function get(id) {
    const item = items.find(entry => entry.id === id);
    return item ? enriched(item) : null;
  }

  async function setOverride(id, patch, actor = '') {
    if (!items.some(item => item.id === id)) throw Object.assign(new Error('Catalog entry not found'), { status: 404, expose: true });
    const allowed = ['quarantined', 'reason', 'featured', 'category', 'tags', 'description'];
    const clean = {};
    for (const [key, value] of Object.entries(patch || {})) {
      if (!allowed.includes(key)) continue;
      clean[key] = value;
    }
    overrides.overrides[id] = { ...overrides.overrides[id], ...clean, updatedAt: new Date(now()).toISOString(), updatedBy: actor };
    await overridesStore.write('catalog-overrides', overrides);
    return enriched(items.find(entry => entry.id === id));
  }

  function summary() {
    const counts = {};
    for (const item of allItems()) counts[item.availability] = (counts[item.availability] || 0) + 1;
    return {
      total: items.length,
      games: items.filter(i => i.kind === 'game').length,
      apps: items.filter(i => i.kind === 'app').length,
      availability: counts,
      digest: createHash('sha256').update(JSON.stringify(items.map(i => i.id))).digest('hex').slice(0, 16),
      deployment,
    };
  }

  return { initialize, get, publicItems, allItems, setOverride, summary, overrides: () => overrides };
}

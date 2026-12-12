/* Cove 6.0 client. Vanilla ES module, no build step, no third-party runtime. */

import { soundboardView, wireSoundboard, stopAllSounds } from './soundboard.js?v=cove-1';
import { drawCover } from './cover-art.js?v=cove-1';
import { appIcon } from './app-icons.js?v=cove-1';
import { engines as PROXY_ENGINES, transports as SCRAMJET_TRANSPORTS, serverOrigin, proxyPreferences, otherServerLink } from './proxy-preferences.js?v=cove-1';

const config = window.AETHER_CONFIG || { version: 'dev', deployment: 'local', hosted: false, proxyEnabled: false };
const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const icon = (name, className = 'icon') => `<svg class="${className}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const reducedMotion = () => document.documentElement.dataset.motion === 'reduced' ||
  (document.documentElement.dataset.motion !== 'full' && matchMedia('(prefers-reduced-motion: reduce)').matches);

const proxyKey = () => `aether6_proxy_preference_${state.auth.account?.id || 'guest'}`;
let proxyPreference = proxyPreferences(null, location.origin);

const META = {
  settings: '__meta__settings',
  favorites: '__meta__favorites',
  recents: '__meta__recents',
  history: '__meta__history',
  bookmarks: '__meta__bookmarks',
};

// 5.x stored metadata as `__meta__:<name>`; 6.0 uses `__meta__<name>`.
const META_ALIASES = {
  [META.settings]: '__meta__:settings',
  [META.favorites]: '__meta__:favorites',
  [META.recents]: '__meta__:recents',
  [META.history]: '__meta__:history',
};

function randomId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  bytes[6] = (bytes[6] & 15) | 64;
  bytes[8] = (bytes[8] & 63) | 128;
  const hex = [...bytes].map(value => value.toString(16).padStart(2, '0'));
  return `${hex.slice(0, 4).join('')}-${hex.slice(4, 6).join('')}-${hex.slice(6, 8).join('')}-${hex.slice(8, 10).join('')}-${hex.slice(10).join('')}`;
}

const state = {
  config,
  auth: { authenticated: false, account: null, csrf: null, providers: { password: true, passkeys: true }, reauthRequired: false },
  catalog: { items: [], byId: new Map(), summary: null, loaded: false, error: null },
  profile: { saves: {}, saveMeta: {} },
  guest: { saves: {}, saveMeta: {} },
  settings: { theme: document.documentElement.dataset.themePreference || 'dark', motion: 'system', historyEnabled: false },
  favorites: new Set(),
  recents: [],
  route: { name: 'home', param: null, query: new URLSearchParams() },
  library: { query: '', category: 'all', sort: 'featured', collection: 'all', kind: 'game', limit: 60 },
  player: { id: null, launchId: null, engine: null, transport: 'libcurl', server: '' },
  browserDraft: '',
  browser: { server: '', engine: 'uv', transport: 'libcurl', input: '', target: '', active: null, stack: [], index: -1 },
  sync: { inFlight: false, timer: null, status: navigator.onLine ? 'idle' : 'offline' },
  online: navigator.onLine,
  clientId: local('aether6_client', null) || (() => { const id = randomId(); store('aether6_client', id); return id; })(),
  recoveryCodes: null,
  intendedRoute: null,
  admin: { tab: 'overview', page: 1, query: '' },
};

// ---------- Small utilities ----------

function local(key, fallback) {
  try { const value = localStorage.getItem(key); return value === null ? fallback : JSON.parse(value); } catch { return fallback; }
}
function localText(key, fallback = '') {
  try { return localStorage.getItem(key) ?? fallback; } catch { return fallback; }
}
function store(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}
function removeLocal(key) { try { localStorage.removeItem(key); } catch {} }

// One-time, non-destructive import of 5.x device preferences. Old keys are left in place.
function migrateLegacyLocal() {
  if (local('aether6_legacy_imported', false)) return;
  const oldSettings = { ...(local('aether_settings', {}) || {}), ...(local('aether_v5_settings', {}) || {}) };
  if (!local('aether6_settings', null)) {
    const migrated = {};
    if (['system', 'full', 'reduced'].includes(oldSettings.motion)) migrated.motion = oldSettings.motion;
    if (oldSettings.density) migrated.density = oldSettings.density;
    if (Object.keys(migrated).length) store('aether6_settings', migrated);
  }
  if (!local('aether6_favorites', null)) {
    const favorites = local('aether_favorites', null);
    if (Array.isArray(favorites)) store('aether6_favorites', favorites);
  }
  if (!local('aether6_recents', null)) {
    const recents = local('aether_recents', null);
    if (Array.isArray(recents)) store('aether6_recents', recents.map(entry => typeof entry === 'string' ? { id: entry, at: 0 } : entry));
  }
  store('aether6_legacy_imported', true);
}

function toast(message, { error = false, timeout = 4200 } = {}) {
  const region = $('toastRegion');
  const node = document.createElement('div');
  node.className = `toast${error ? ' error' : ''}`;
  node.textContent = message;
  region.append(node);
  setTimeout(() => node.remove(), timeout);
}

function initials(name) {
  return String(name || '?').trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();
}

function artworkSrc(item) {
  const logo = typeof item.logo === 'string' ? item.logo : '';
  if (item.artwork?.status === 'remote') {
    try { const url = new URL(logo); if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return ''; url.hash = ''; return `/api/artwork?url=${encodeURIComponent(url.href)}`; } catch { return ''; }
  }
  // The old generated monogram posters use the retired brand.
  if (item.artwork?.status === 'local' && logo !== `/assets/catalog/${item.id}.svg` &&
      /^\/assets\/catalog\/[a-z0-9][a-z0-9._-]*\.svg$/i.test(logo)) return logo;

  return '';
}

function cover(item, className) {
  if (item.kind === 'app') {
    return `<span class="cover app-cover ${className}" aria-hidden="true">${appIcon(item.name)}</span>`;
  }
  return `<span class="cover ${className}" aria-hidden="true" data-cover="${esc(item.id)}">${esc(initials(item.name))}</span>`;
}

const artworkFailures = new Map();

function paintCover(node) {
  const item = itemById(node.dataset.cover);
  if (!item || !node.isConnected) return;
  node.removeAttribute('data-cover');
  const canvas = document.createElement('canvas');
  canvas.width = 160;
  canvas.height = 100;
  if (drawCover(canvas, item)) node.replaceChildren(canvas);
  const src = artworkSrc(item);
  if (!src || Date.now() < (artworkFailures.get(src) || 0)) return;
  const img = new Image();
  img.alt = '';
  img.decoding = 'async';
  img.onload = () => { if (node.isConnected) node.replaceChildren(img); };
  img.onerror = () => artworkFailures.set(src, Date.now() + 120000);
  img.src = src;
}

// Load covers near the viewport. Replacing a result set also drops observers
// for its old nodes, so paging and typing don't accumulate hidden canvases.
const coverObserver = window.IntersectionObserver && new IntersectionObserver(entries => {
  for (const { target, isIntersecting } of entries) {
    if (!isIntersecting) continue;
    coverObserver.unobserve(target);
    paintCover(target);
  }
}, { rootMargin: '120px' });

function observeCovers() {
  coverObserver?.disconnect();
  for (const node of document.querySelectorAll('[data-cover]')) {
    if (coverObserver) coverObserver.observe(node);
    else paintCover(node);
  }
}

function timeAgo(value) {
  const time = typeof value === 'number' ? value : Date.parse(value);
  if (!Number.isFinite(time)) return '';
  const seconds = Math.max(0, Math.round((Date.now() - time) / 1000));
  if (seconds < 60) return 'just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 48) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(time).toISOString().slice(0, 10);
}

class ApiError extends Error {
  constructor(message, status, data) { super(message); this.status = status; this.data = data; }
}

async function api(path, { method = 'GET', body, csrf = true } = {}) {
  const headers = {};
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (!['GET', 'HEAD'].includes(method)) {
    headers['x-aether-request'] = '1';
    if (csrf && state.auth.csrf) headers['x-aether-csrf'] = state.auth.csrf;
  }
  let response;
  try {
    response = await fetch(path, { method, headers, credentials: 'same-origin', body: body === undefined ? undefined : JSON.stringify(body) });
  } catch {
    throw new ApiError('You appear to be offline. Changes are kept on this device until the connection returns.', 0);
  }
  let data = null;
  try { data = await response.json(); } catch {}
  if (!response.ok) throw new ApiError(data?.error || `Request failed (${response.status})`, response.status, data);
  return data;
}

// ---------- Settings, theme, motion ----------

function applyTheme(preference) {
  state.settings.theme = preference;
  try { localStorage.setItem('aether6_theme', preference); } catch {}
  const dark = matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = preference === 'system' ? (dark ? 'dark' : 'light') : preference;
  document.documentElement.dataset.themePreference = preference;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content',
    document.documentElement.dataset.theme === 'light' ? '#f5f8f7' : document.documentElement.dataset.theme === 'oled' ? '#000000' : '#0b1010');
  document.querySelectorAll('[data-theme-choice]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.themeChoice === preference));
  });
}

function applyMotion(preference) {
  state.settings.motion = preference;
  const systemReduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  document.documentElement.dataset.motion = preference === 'reduced' || (preference === 'system' && systemReduced) ? 'reduced' : 'full';
  document.querySelectorAll('[data-motion-choice]').forEach(button => {
    button.setAttribute('aria-pressed', String(button.dataset.motionChoice === preference));
  });
}

function mergeSettings(saved = {}) {
  state.settings = {
    ...state.settings,
    ...(saved && typeof saved === 'object' ? {
      theme: ['system', 'light', 'dark', 'oled'].includes(saved.theme) ? saved.theme : state.settings.theme,
      motion: ['system', 'full', 'reduced'].includes(saved.motion) ? saved.motion : state.settings.motion,
      historyEnabled: Boolean(saved.historyEnabled),
      density: saved.density === 'compact' ? 'compact' : 'comfortable',
    } : {}),
  };
  applyTheme(state.settings.theme);
  applyMotion(state.settings.motion);
  document.documentElement.dataset.density = state.settings.density || 'comfortable';
}

async function persistSettings(patch = {}) {
  mergeSettings({ ...state.settings, ...patch });
  // Appearance can carry across sign-ins. Browser history requires an opt-in
  // from the current account, even on a shared device.
  const { theme, motion, density } = state.settings;
  store('aether6_settings', { theme, motion, density });
  const payload = { ...state.settings, updatedAt: Date.now() };
  if (state.auth.authenticated) queueChange(META.settings, payload);
  else { state.guest.saves[META.settings] = payload; storeGuest(); }
}

// ---------- Profile cache and sync ----------

const pendingKey = () => `aether6_pending_${state.auth.account?.id || 'guest'}`;
const cacheKey = () => `aether6_profile_${state.auth.account?.id || 'guest'}`;

function readPending() { return local(pendingKey(), {}); }
function writePending(value) { store(pendingKey(), value); }
function storeGuest() { store('aether6_guest', state.guest); }

function cacheProfile() {
  if (!state.auth.authenticated) return;
  store(cacheKey(), { saves: state.profile.saves, saveMeta: state.profile.saveMeta, at: Date.now() });
}

function profileMeta(key, fallback) {
  const saves = state.auth.authenticated ? state.profile.saves : state.guest.saves;
  if (Object.hasOwn(saves, key)) return saves[key];
  const alias = META_ALIASES[key];
  if (alias && Object.hasOwn(saves, alias)) return saves[alias];
  return fallback;
}

// Copies 5.x metadata into 6.0 keys without deleting the originals.
function normalizeLegacyMeta() {
  for (const [key, alias] of Object.entries(META_ALIASES)) {
    const saves = state.auth.authenticated ? state.profile.saves : state.guest.saves;
    if (Object.hasOwn(saves, key) || !Object.hasOwn(saves, alias)) continue;
    queueChange(key, saves[alias]);
  }
}

function queueChange(key, value) {
  if (!state.auth.authenticated) {
    if (value === null) delete state.guest.saves[key];
    else state.guest.saves[key] = value;
    state.guest.saveMeta[key] = { updatedAt: Date.now() };
    storeGuest();
    return;
  }
  const pending = readPending();
  pending[key] = { value, updatedAt: Date.now() };
  writePending(pending);
  if (value === null) delete state.profile.saves[key];
  else state.profile.saves[key] = value;
  cacheProfile();
  scheduleSync();
}

function scheduleSync(delay = 500) {
  clearTimeout(state.sync.timer);
  if (!state.auth.authenticated || !state.online) { state.sync.status = state.online ? state.sync.status : 'offline'; return; }
  state.sync.timer = setTimeout(() => { void flushSync(); }, delay);
}

async function flushSync() {
  if (!state.auth.authenticated || state.sync.inFlight) return;
  const accountId = state.auth.account.id;
  const pending = readPending();
  const keys = Object.keys(pending);
  if (!keys.length) { state.sync.status = 'synced'; updateSyncIndicators(); return; }
  state.sync.inFlight = true;
  state.sync.status = 'syncing';
  updateSyncIndicators();
  try {
    const result = await api('/api/profile/sync', { method: 'POST', body: { changes: pending, clientId: state.clientId } });
    if (accountId !== state.auth.account?.id) return;
    const after = readPending();
    for (const key of result.applied || []) {
      if (after[key] && after[key].updatedAt === pending[key].updatedAt) delete after[key];
    }
    // A rejected key lost the conflict; adopt the server value instead of retrying forever.
    for (const key of result.rejected || []) delete after[key];
    writePending(after);
    state.profile.saves = result.saves || {};
    state.profile.saveMeta = result.saveMeta || {};
    cacheProfile();
    state.sync.status = Object.keys(after).length ? 'pending' : 'synced';
  } catch (error) {
    if (accountId !== state.auth.account?.id) return;
    state.sync.status = error.status === 0 || !state.online ? 'offline' : 'error';
    if (error.status === 401) {
      resetAccount();
      renderCurrent();
      toast('Your session expired. Sign in to resume syncing.', { error: true });
    }
  } finally {
    state.sync.inFlight = false;
    updateSyncIndicators();
    if (Object.keys(readPending()).length && state.online) scheduleSync(4000);
  }
}

function updateSyncIndicators() {
  document.querySelectorAll('[data-sync-status]').forEach(node => {
    const status = state.sync.status;
    node.textContent = status === 'synced' ? 'Synced' : status === 'syncing' ? 'Syncing' : status === 'pending' ? 'Waiting to sync' : status === 'offline' ? 'Offline - saved on this device' : status === 'error' ? 'Sync needs attention' : 'Up to date';
  });
  const counter = document.querySelector('[data-pending-count]');
  if (counter) counter.textContent = String(Object.keys(readPending()).length);
}

function setFavorites(list) {
  state.favorites = new Set((Array.isArray(list) ? list : []).filter(id => typeof id === 'string'));
  document.querySelectorAll('[data-favorite]').forEach(button => {
    button.setAttribute('aria-pressed', String(state.favorites.has(button.dataset.favorite)));
  });
}

function toggleFavorite(id) {
  if (!id) return;
  if (state.favorites.has(id)) state.favorites.delete(id);
  else state.favorites.add(id);
  const list = [...state.favorites];
  setFavorites(list);
  queueChange(META.favorites, list);
  if ($('libraryResults') && state.library.collection === 'favorites') {
    const sibling = document.activeElement?.closest('.game-card')?.nextElementSibling;
    const nextId = sibling?.dataset.card;
    renderLibraryResults();
    const next = [...document.querySelectorAll('.game-favorite')].find(button => button.dataset.favorite === nextId);
    (next || document.querySelector('[data-collection="favorites"]'))?.focus({ preventScroll: true });
  }
}

function addRecent(id) {
  const list = Array.isArray(state.recents) ? state.recents.filter(entry => entry && entry.id !== id) : [];
  list.unshift({ id, at: Date.now() });
  state.recents = list.slice(0, 12);
  queueChange(META.recents, state.recents);
}

function addHistory(url, title) {
  if (!state.settings.historyEnabled) return;
  const list = Array.isArray(profileMeta(META.history, [])) ? profileMeta(META.history, []) : [];
  list.unshift({ url: String(url).slice(0, 2000), title: String(title || '').slice(0, 200), at: Date.now() });
  queueChange(META.history, list.slice(0, 200));
}

function browserTarget(value) {
  const raw = String(value || '').trim();
  if (!raw) return null;
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(raw);
  if (hasScheme && !/^https?:/i.test(raw)) return null;
  const looksHost = /^(?:[\w-]+\.)+[a-z]{2,}(?::\d+)?(?:[/?#]|$)/i.test(raw) || /^localhost(?::\d+)?(?:[/?#]|$)/i.test(raw);
  const candidate = /^https?:\/\//i.test(raw) ? raw : looksHost ? `https://${raw}` : null;
  try {
    const url = new URL(candidate || `https://duckduckgo.com/?q=${encodeURIComponent(raw)}`);
    return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password ? url : null;
  } catch { return null; }
}

function hostName(value) {
  try { return new URL(value).hostname.replace(/^www\./, ''); } catch { return ''; }
}

function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value < 1024) return `${Math.round(value)} B`;
  if (value < 1024 * 1024) return `${(value / 1024).toFixed(value < 10 * 1024 ? 1 : 0)} KB`;
  if (value < 1024 * 1024 * 1024) return `${(value / 1024 / 1024).toFixed(value < 10 * 1024 * 1024 ? 1 : 0)} MB`;
  return `${(value / 1024 / 1024 / 1024).toFixed(1)} GB`;
}

function proxyViewerHref(target, engine = 'uv', launchId = randomId(), transport = 'libcurl') {
  const viewer = new URL('/proxy-viewer', location.origin);
  viewer.searchParams.set('engine', engine);
  viewer.searchParams.set('url', typeof target === 'string' ? target : target.href);
  viewer.searchParams.set('transport', transport);
  viewer.searchParams.set('launchId', launchId);
  viewer.searchParams.set('motion', reducedMotion() ? 'reduced' : 'system');
  viewer.searchParams.set('theme', document.documentElement.dataset.theme || 'dark');
  return viewer.pathname + viewer.search;
}

function proxySelectors(prefix, selection) {
  const options = (values, selected) => values.map(([id, label, enabled = true]) =>
    `<option value="${esc(id)}" ${selected === id ? 'selected' : ''} ${enabled ? '' : 'disabled'}>${esc(label)}</option>`).join('');
  const settings = prefix === 'preferred';
  const engines = settings ? [['', 'Automatic'], ...PROXY_ENGINES] : PROXY_ENGINES;
  const servers = [['', 'This server'], ...proxyPreference.servers.map(origin => [origin, new URL(origin).host])];
  return `<div class="proxy-selectors">
    ${settings || servers.length > 1 ? `<label>Cove server<select class="select" id="${prefix}Server">${options(servers, selection.server)}</select></label>` : ''}
    <label>Proxy engine<select class="select" id="${prefix}Engine">${options(engines, selection.engine)}</select></label>
    <label ${selection.engine === 'scramjet' ? '' : 'hidden'}>Scramjet transport<select class="select" id="${prefix}Transport">${options(SCRAMJET_TRANSPORTS, selection.transport)}</select></label>
  </div>`;
}

function loadProxyPreferences() {
  const stored = local(proxyKey(), null);
  proxyPreference = proxyPreferences(stored, location.origin);
  Object.assign(state.browser, {
    server: proxyPreference.server, engine: proxyPreference.engine || 'uv', transport: proxyPreference.transport,
    input: '', target: '', active: null, stack: [], index: -1,
  });
  state.player.id = null;
}

function saveProxyPreferences() {
  if (!store(proxyKey(), proxyPreference)) toast('Your proxy choice will last for this session only.', { error: true });
}

function serverSettings() {
  if (!state.auth.authenticated) {
    return `<section class="panel" aria-labelledby="proxyTitle">
      <div class="panel-head"><div><h2 id="proxyTitle" tabindex="-1">Proxy preferences</h2>
        <p>Sign in to choose a default engine and save trusted Cove servers on this device.</p>
      </div></div>
      <a class="button ghost" data-resume-auth href="#auth">Sign in</a>
    </section>`;
  }
  return `<section class="panel proxy-panel" aria-labelledby="proxyTitle">
    <div class="panel-head"><div><h2 id="proxyTitle" tabindex="-1">Proxy preferences</h2>
      <p>Saved on this device. Automatic follows each game’s default and uses Ultraviolet in Browser.</p>
    </div></div>
    ${proxySelectors('preferred', proxyPreference)}
    <div class="server-settings">
      <h3>Other Cove servers</h3>
      <p>Use another Cove installation you trust. It opens in a new tab and handles its own sign-in.</p>
      ${proxyPreference.servers.map(origin => `<div class="saved-server">
        <span>${esc(origin)}</span>
        <button type="button" class="button quiet small" data-remove-server="${esc(origin)}" aria-label="Remove ${esc(origin)}">Remove</button>
      </div>`).join('')}
      <form id="serverForm" novalidate>
        <label for="serverOrigin">Server address</label>
        <div class="server-form-row">
          <input id="serverOrigin" type="url" class="input" inputmode="url" spellcheck="false" autocomplete="off" placeholder="https://cove.example.com" aria-describedby="serverError" required>
          <button type="submit" class="button ghost">Add server</button>
        </div>
        <p id="serverError" class="form-error" role="alert" hidden></p>
      </form>
    </div>
  </section>`;
}

function wireServerSettings() {
  if (!$('serverForm')) return;
  wireProxySelectors('preferred', proxyPreference, key => {
    saveProxyPreferences();
    state.browser[key] = proxyPreference[key];
    if (!state.browser.engine) state.browser.engine = 'uv';
    if (key === 'server') state.browser.active = null;
    if (state.browser.active) state.browser.active = proxyViewerHref(state.browser.target, state.browser.engine, undefined, state.browser.transport);
    state.player.id = null;
  });
  $('serverForm').addEventListener('submit', event => {
    event.preventDefault();
    const input = $('serverOrigin');
    const origin = serverOrigin(input.value);
    if (!origin || origin === location.origin || proxyPreference.servers.includes(origin)) {
      const error = $('serverError');
      error.textContent = origin ? 'This server is already available.' : 'Enter an HTTPS origin, such as https://cove.example.com. Localhost can use HTTP.';
      error.hidden = false;
      input.setAttribute('aria-invalid', 'true');
      input.focus();
      return;
    }
    proxyPreference.servers.push(origin);
    updateServerList();
    toast('Server added', { timeout: 2300 });
  });
  document.querySelectorAll('[data-remove-server]').forEach(button => {
    button.addEventListener('click', () => {
      const origin = button.dataset.removeServer;
      proxyPreference.servers = proxyPreference.servers.filter(entry => entry !== origin);
      if (proxyPreference.server === origin) proxyPreference.server = '';
      if (state.browser.server === origin) state.browser.server = '';
      if (state.player.server === origin) state.player.server = '';
      updateServerList();
    });
  });
}

function updateServerList() {
  saveProxyPreferences();
  document.querySelector('.proxy-panel').outerHTML = serverSettings();
  wireServerSettings();
  $('preferredServer').focus({ preventScroll: true });
}

function wireProxySelectors(prefix, selection, onChange) {
  for (const key of ['server', 'engine', 'transport']) {
    const selector = $(prefix + key[0].toUpperCase() + key.slice(1));
    selector?.addEventListener('change', () => {
      selection[key] = selector.value;
      $(prefix + 'Transport').closest('label').hidden = selection.engine !== 'scramjet';
      onChange(key);
    });
  }
}

// A handoff from another installation pre-fills this server's controls. Opening
// an arbitrary link never launches a game, submits a URL or changes a default.
function receiveServerSelection() {
  const { name, param, query } = state.route;
  if (!state.auth.authenticated || !config.browserEnabled || !config.proxyEnabled) return;
  if (!['browser', 'play'].includes(name) || !query.has('engine')) return;
  const { engine, transport } = proxyPreferences(Object.fromEntries(query), location.origin);
  if (!engine) return;
  if (name === 'browser') {
    const address = query.get('address') || '';
    Object.assign(state.browser, { server: '', engine, transport, input: address, active: null, target: '', stack: [], index: -1 });
  } else if (param) {
    Object.assign(state.player, { server: '', engine, transport });
  }
  history.replaceState(null, '', location.hash.split('?')[0]);
  state.route.query = new URLSearchParams();
}

function openBrowser(target, { engine = state.browser.engine, push = true } = {}) {
  const href = target.href;
  if (state.browser.server) {
    window.open(otherServerLink(state.browser, null, href), '_blank', 'noopener,noreferrer');
    return;
  }
  if (push) {
    // The start page is the first history entry, so Back behaves like a browser
    // instead of dead-ending on the first destination.
    if (!state.browser.stack.length) {
      state.browser.stack = [''];
      state.browser.index = 0;
    }
    state.browser.stack = state.browser.stack.slice(0, state.browser.index + 1);
    state.browser.stack.push(href);
    state.browser.index = state.browser.stack.length - 1;
  }
  state.browser.engine = engine;
  state.browser.target = href;
  state.browser.input = href;
  state.browser.active = proxyViewerHref(href, engine, undefined, state.browser.transport);
  addHistory(href, hostName(href));
  renderCurrent();
}

function browserStep(delta) {
  const next = state.browser.index + delta;
  if (next < 0 || next >= state.browser.stack.length) return;
  state.browser.index = next;
  const href = state.browser.stack[next];
  state.browser.target = href || '';
  state.browser.input = href || '';
  state.browser.active = href ? proxyViewerHref(href, state.browser.engine, undefined, state.browser.transport) : null;
  renderCurrent();
}

// ---------- Auth ----------

async function loadAuth() {
  try {
    const status = await api('/api/auth/status', { csrf: false });
    state.auth = { ...state.auth, ...status };
  } catch {
    state.auth.authenticated = false;
  }
  renderAccountChrome();
}

async function loadProfile() {
  loadProxyPreferences();
  if (!state.auth.authenticated) {
    state.guest = local('aether6_guest', { saves: {}, saveMeta: {} });
    state.guest.saves ||= {};
    state.guest.saveMeta ||= {};
    setFavorites(profileMeta(META.favorites, local('aether6_favorites', [])));
    state.recents = profileMeta(META.recents, local('aether6_recents', []));
    mergeSettings(profileMeta(META.settings, { ...local('aether6_settings', {}), historyEnabled: false }));
    normalizeLegacyMeta();
    return;
  }
  const cached = local(cacheKey(), null);
  try {
    const data = await api('/api/profile');
    state.profile = { saves: data.profile.saves || {}, saveMeta: data.profile.saveMeta || {}, uuid: data.profile.uuid, updated: data.profile.updated };
    cacheProfile();
  } catch (error) {
    if (cached) { state.profile = { saves: cached.saves || {}, saveMeta: cached.saveMeta || {} }; toast('Showing your cached profile until Cove reconnects.', { error: true }); }
    else toast(error.message, { error: true });
  }
  setFavorites(profileMeta(META.favorites, state.auth.authenticated ? [] : local('aether6_favorites', [])));
  state.recents = profileMeta(META.recents, state.auth.authenticated ? [] : local('aether6_recents', []));
  mergeSettings(profileMeta(META.settings, { ...local('aether6_settings', {}), historyEnabled: false }));
  normalizeLegacyMeta();
  // Replay any changes made on this device while offline.
  if (Object.keys(readPending()).length) scheduleSync(50);
}

function resetAccount() {
  clearTimeout(state.sync.timer);
  state.sync.status = state.online ? 'idle' : 'offline';
  state.auth = { authenticated: false, account: null, csrf: null, providers: state.auth.providers, reauthRequired: false };
  state.profile = { saves: {}, saveMeta: {} };
  state.recoveryCodes = null;
  state.browserDraft = '';
  state.intendedRoute = null;
  state.admin = { tab: 'overview', page: 1, query: '' };
  state.settings.historyEnabled = false;
  resetLibraryFilters();
  if ($('searchDialog').open) $('searchDialog').close();
  if ($('confirmDialog').open) $('confirmDialog').close('cancel');
  void loadProfile();
  renderAccountChrome();
}

async function signOut(everywhere = false) {
  try { await api(everywhere ? '/api/auth/logout-all' : '/api/auth/logout', { method: 'POST' }); }
  catch (error) {
    if (error.status !== 401) {
      toast('Sign out failed. Check your connection and try again.', { error: true });
      return;
    }
  }
  resetAccount();
  if (location.hash === '#auth') route();
  else navigate('#auth');
}

function renderAccountChrome() {
  const account = state.auth.account;
  const label = account ? account.email.split('@')[0] : 'Guest';
  document.body.toggleAttribute('data-signin-required', Boolean(config.hosted && !state.auth.authenticated));
  $('accountLabel').textContent = label;
  $('accountButton').setAttribute('aria-label', account ? `Account menu, signed in as ${account.email}` : 'Guest account menu');
  $('accountAvatar').dataset.initial = account ? initials(account.email) : '';
  $('accountButton').classList.toggle('is-guest', !account);
  $('signOutButton').hidden = !account;
  $('signInButton').hidden = Boolean(account);
  document.querySelector('[data-menu="admin"]').hidden = !account?.roles?.includes('admin');
  const head = $('accountMenuHead');
  head.innerHTML = account
    ? `<strong>${esc(account.email)}</strong><span>${account.roles.includes('admin') ? 'Administrator · ' : ''}${account.emailVerified ? 'Verified email' : 'Email not verified'}</span>`
    : `<strong>Guest</strong><span>Sign in to sync your library</span>`;
}

// ---------- WebAuthn helpers ----------

function b64urlToBytes(value) {
  const base64 = String(value).replace(/-/g, '+').replace(/_/g, '/');
  const padded = base64 + '='.repeat((4 - base64.length % 4) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}
function bytesToB64url(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
const passkeysAvailable = () => Boolean(window.PublicKeyCredential && navigator.credentials);

async function registerPasskey() {
  if (!passkeysAvailable()) throw new Error('This browser does not support passkeys');
  const { options, challengeId } = await api('/api/auth/passkey/register/options', { method: 'POST', body: {} });
  const publicKey = {
    ...options,
    challenge: b64urlToBytes(options.challenge),
    user: { ...options.user, id: b64urlToBytes(options.user.id) },
    excludeCredentials: (options.excludeCredentials || []).map(item => ({ ...item, id: b64urlToBytes(item.id) })),
  };
  const credential = await navigator.credentials.create({ publicKey });
  if (!credential) throw new Error('Passkey creation was cancelled');
  await api('/api/auth/passkey/register/verify', {
    method: 'POST',
    body: {
      challengeId,
      name: navigator.userAgent.includes('Mobile') ? 'Mobile device' : 'This device',
      response: {
        id: credential.id, rawId: bytesToB64url(credential.rawId), type: credential.type,
        authenticatorAttachment: credential.authenticatorAttachment || undefined,
        clientExtensionResults: credential.getClientExtensionResults?.() || {},
        response: {
          clientDataJSON: bytesToB64url(credential.response.clientDataJSON),
          attestationObject: bytesToB64url(credential.response.attestationObject),
          transports: credential.response.getTransports?.() || [],
        },
      },
    },
  });
  toast('Passkey added');
}

async function loginWithPasskey(email = '') {
  if (!passkeysAvailable()) throw new Error('This browser does not support passkeys');
  const { options, challengeId } = await api('/api/auth/passkey/login/options', { method: 'POST', body: { email } });
  const publicKey = {
    ...options,
    challenge: b64urlToBytes(options.challenge),
    allowCredentials: (options.allowCredentials || []).map(item => ({ ...item, id: b64urlToBytes(item.id) })),
  };
  const credential = await navigator.credentials.get({ publicKey });
  if (!credential) throw new Error('Passkey sign-in was cancelled');
  const response = {
    id: credential.id, rawId: bytesToB64url(credential.rawId), type: credential.type,
    authenticatorAttachment: credential.authenticatorAttachment || undefined,
    clientExtensionResults: credential.getClientExtensionResults?.() || {},
    response: {
      clientDataJSON: bytesToB64url(credential.response.clientDataJSON),
      authenticatorData: bytesToB64url(credential.response.authenticatorData),
      signature: bytesToB64url(credential.response.signature),
      userHandle: credential.response.userHandle ? bytesToB64url(credential.response.userHandle) : undefined,
    },
  };
  const result = await api('/api/auth/passkey/login/verify', { method: 'POST', body: { challengeId, response } });
  await afterSignIn(result);
}

async function afterSignIn(result, { keepAuthView = false } = {}) {
  state.auth = { ...state.auth, authenticated: true, account: result.account, csrf: result.csrf, reauthRequired: false };
  renderAccountChrome();
  await loadProfile();
  await mergeGuestData();
  if (keepAuthView) renderCurrent();
  else finishAuth();
}

function finishAuth() {
  const intended = state.intendedRoute || '#home';
  state.intendedRoute = null;
  // Hosted sign-in can occupy the requested route without changing its hash.
  if (location.hash === intended) route();
  else navigate(intended);
}

// Guest favorites and recents made before sign-in are merged, never dropped.
// Track per-account merge status to make re-login idempotent.
async function mergeGuestData() {
  const guest = local('aether6_guest', null);
  if (!guest?.saves) return;
  const accountId = state.auth.account?.id;
  if (!accountId) return;
  const mergeKey = `aether6_guest_merged_${accountId}`;
  if (local(mergeKey, false)) return; // already merged for this account
  const guestFavorites = Array.isArray(guest.saves[META.favorites]) ? guest.saves[META.favorites] : [];
  const guestRecents = Array.isArray(guest.saves[META.recents]) ? guest.saves[META.recents] : [];
  if (guestFavorites.length) {
    const merged = [...new Set([...(profileMeta(META.favorites, []) || []), ...guestFavorites])];
    queueChange(META.favorites, merged);
    setFavorites(merged);
  }
  if (guestRecents.length) {
    const seen = new Set();
    const merged = [...guestRecents, ...(profileMeta(META.recents, []) || [])]
      .filter(entry => entry && entry.id && !seen.has(entry.id) && seen.add(entry.id))
      .sort((a, b) => (b.at || 0) - (a.at || 0))
      .slice(0, 12);
    queueChange(META.recents, merged);
  }
  store(mergeKey, true);
  // Clear merged data from guest so it doesn't re-merge on different account
  guest.saves[META.favorites] = [];
  guest.saves[META.recents] = [];
  store('aether6_guest', guest);
  toast('Your guest favorites and recents were merged into this account');
}

// ---------- Catalog ----------

async function loadCatalog() {
  state.catalog.error = null;
  try {
    const data = await api('/api/games', { csrf: false });
    state.catalog.items = data.games || [];
    state.catalog.summary = data.summary;
    state.catalog.byId = new Map(state.catalog.items.map(item => [item.id, item]));
    state.catalog.loaded = true;
  } catch (error) {
    state.catalog.error = error.message;
  }
}

function refreshCatalogViews() {
  if (['games', 'apps', 'play'].includes(state.route.name) && !$('playerFrame') && !$('signinEmail')) renderCurrent();
  if ($('homeSearch') && !$('homeSuggestions').hidden) renderSearchResults(true);
  if ($('searchDialog').open) renderSearchResults();
}

async function retryCatalog() {
  if (!state.catalog.error) return;
  const loading = loadCatalog();
  $('homeSearch')?.focus();
  if ($('searchDialog').open) $('searchInput').focus();
  refreshCatalogViews();
  await loading;
  refreshCatalogViews();
}

function itemById(id) { return state.catalog.byId.get(id) || null; }

function resetLibraryFilters(kind = 'game') {
  Object.assign(state.library, { query: '', category: 'all', collection: 'all', kind, limit: 60 });
}

function categories() {
  const counts = new Map();
  for (const item of state.catalog.items) {
    if (state.library.kind === 'app' && item.kind !== 'app') continue;
    if (state.library.kind === 'game' && item.kind !== 'game') continue;
    if (!item.category) continue;
    counts.set(item.category, (counts.get(item.category) || 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

function filteredItems() {
  const { query, category, sort, collection, kind } = state.library;
  const recents = collection === 'recent'
    ? new Map((Array.isArray(state.recents) ? state.recents : []).map((entry, index) => [entry?.id, index])) : null;

  const needle = query.trim().toLowerCase();
  let items = state.catalog.items.filter(item => {
    if (kind === 'game' && item.kind !== 'game') return false;
    if (kind === 'app' && item.kind !== 'app') return false;
    if (category !== 'all' && item.category !== category) return false;
    if (collection === 'favorites' && !state.favorites.has(item.id)) return false;
    if (recents && !recents.has(item.id)) return false;
    if (!needle) return true;
    return `${item.name} ${item.category} ${item.source} ${(item.tags || []).join(' ')} ${item.description}`.toLowerCase().includes(needle);
  });
  const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });
  const featured = item => Boolean(item.featured && item.category !== 'Portal');
  items = items.slice().sort((a, b) => {
    if (recents) return recents.get(a.id) - recents.get(b.id);
    if (sort === 'featured') return Number(featured(b)) - Number(featured(a)) || collator.compare(a.name, b.name);
    if (sort === 'category') return collator.compare(a.category || '', b.category || '') || collator.compare(a.name, b.name);
    if (sort === 'source') return collator.compare(a.source || '', b.source || '') || collator.compare(a.name, b.name);
    return collator.compare(a.name, b.name);
  });
  return items;
}

// ---------- Routing ----------

function parseHash() {
  const raw = location.hash.slice(1) || 'home';
  const [path, queryString] = raw.split('?');
  const [name, encoded] = path.split('/');
  let param;
  try { param = decodeURIComponent(encoded || ''); } catch { param = ''; }
  return { name: name || 'home', param: param || null, query: new URLSearchParams(queryString || '') };
}

function navigate(hash) {
  location.hash = hash;
}

function route() {
  state.route = parseHash();
  renderCurrent();
}

function renderCurrent() {
  const { name, param, query } = state.route;
  const main = $('main');
  const needsSignIn = config.hosted && !state.auth.authenticated && name !== 'auth';
  const view = needsSignIn ? 'auth' : name;
  const routeKey = `${view}/${param || ''}`;
  const routeChanged = state.lastRenderKey !== routeKey;
  state.lastRenderKey = routeKey;
  document.body.dataset.view = view;
  if (!['auth', 'browser'].includes(view)) state.browserDraft = '';
  if (!(name === 'tools' && param === 'soundboard')) stopAllSounds();
  const section = view === 'play' ? (itemById(param)?.kind === 'app' ? 'apps' : 'games') : view;
  document.querySelectorAll('[data-nav]').forEach(link => {
    if (link.dataset.nav === section) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
  const titles = {
    games: 'Games', apps: 'Apps', browser: 'Browser', play: itemById(param)?.name,
    tools: param === 'soundboard' ? 'Soundboard' : 'Tools', settings: 'Settings',
    profile: 'Profile', admin: 'Administration', auth: 'Account',
  };
  document.title = Object.hasOwn(titles, view) && titles[view] ? `${titles[view]} · Cove` : 'Cove';
  if (needsSignIn) {
    state.intendedRoute = location.hash;
    main.innerHTML = authView({ mode: 'signin' });
    wireAuth();
    return;
  }

  let html = '';
  switch (name) {
    case 'home': html = homeView(); break;
    case 'games':
    case 'apps': {
      const kind = name === 'apps' ? 'app' : 'game';
      if (kind !== state.library.kind) resetLibraryFilters(kind);
      html = gamesView();
      break;
    }
    case 'play': html = playerView(param); break;
    case 'browser':
      if (state.browserDraft && state.auth.authenticated) {
        Object.assign(state.browser, { input: state.browserDraft, active: null, target: '', stack: [], index: -1 });
        state.browserDraft = '';
      }
      receiveServerSelection();
      html = browserView();
      break;

    case 'tools': html = param === 'soundboard' ? soundboardView() : toolsView(); break;
    case 'profile': html = profileView(); break;
    case 'settings': html = settingsView(query); break;
    case 'auth': html = authView({ mode: query.get('mode') || 'signin', error: query.get('error') || '' }); break;
    case 'admin': html = adminView(); break;
    default: html = notFoundView(); break;
  }
  main.innerHTML = `<div class="view-enter${routeChanged ? ' is-new' : ''}">${html}</div>`;
  if (name !== 'games' && name !== 'apps') observeCovers();
  wireView(name);
  updateSyncIndicators();
  if (routeChanged) window.scrollTo({ top: 0, behavior: 'instant' });
}

// ---------- Shared UI pieces ----------

function availabilityLabel(item) {
  switch (item.availability) {
    case 'direct-embed-unverified': return 'Direct';
    case 'link-only': return 'External';
    case 'proxy': return item.canLocal ? 'Local' : config.browserEnabled && config.proxyEnabled ? 'Proxy' : 'External';
    case 'archived': return 'Archived';
    case 'local': return 'Local';
    default: return 'Unavailable';
  }
}

function availabilityCounts(counts) {
  const labels = { proxy: 'via proxy', local: 'local', quarantined: 'quarantined', 'link-only': 'external', 'direct-embed-unverified': 'direct' };
  return Object.entries(counts || {}).map(([key, count]) => `${count} ${labels[key] || key}`).join(' · ') || 'Empty';
}

function gameCard(item) {
  const favorite = state.favorites.has(item.id);
  return `<article class="game-card" data-card="${esc(item.id)}">
    <a class="game-entry" href="#play/${encodeURIComponent(item.id)}">
      ${cover(item, 'game-cover')}
      <div class="game-meta">
        <h3>${esc(item.name)}</h3>
        <p>${esc(item.category || 'Game')} <span aria-hidden="true">·</span> ${availabilityLabel(item)}</p>
      </div>
    </a>
    <button class="game-favorite" type="button" data-favorite="${esc(item.id)}" aria-pressed="${favorite}" aria-label="Favorite ${esc(item.name)}">${icon('star')}</button>
  </article>`;
}

function emptyState(title, body, action = '') {
  return `<div class="empty-state">${icon('games')}<h3>${esc(title)}</h3><p>${esc(body)}</p>${action}</div>`;
}

// ---------- Views ----------

function homeView() {
  const web = config.browserEnabled && config.proxyEnabled;
  const prompt = web ? 'Games, apps or a URL' : 'Search games and apps';
  return `<div class="home-page">
    <section class="home-center" aria-labelledby="homeTitle">
      <h1 class="wordmark hero-title" id="homeTitle" aria-label="Cove">cove</h1>
      <form class="home-search" role="search">
        ${icon('search')}
        <input id="homeSearch" type="search" placeholder="${prompt}" aria-label="${web ? 'Search games, apps or enter a URL' : prompt}" aria-keyshortcuts="/"
          role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="homeResults"
          autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="go">
        <button type="submit" aria-label="Open selected result">${icon('arrow-right')}</button>
        <div class="home-suggestions" id="homeSuggestions" hidden>
          <ul class="search-results" id="homeResults" role="listbox" aria-label="Search results"></ul>
          <p class="search-empty" role="status" id="homeEmpty" hidden></p>
          <button type="button" class="button ghost small" id="homeRetry" data-action="retry-catalog" hidden>Try again</button>
        </div>
      </form>
    </section>
  </div>`;
}

function catalogStatus() {
  if (state.catalog.error) {
    return emptyState(state.online ? 'The library could not load' : 'You’re offline', state.catalog.error,
      '<button class="button ghost" data-action="retry-catalog">Try again</button>');
  }
  return '<div class="loading-page" role="status"><span class="spinner"></span>Loading the library</div>';
}

function gamesView() {
  if (!state.catalog.loaded) return `<div class="page">${catalogStatus()}</div>`;

  const active = state.library;
  const kindLabel = active.kind === 'app' ? 'Apps' : 'Games';
  return `<div class="page library-page">
    <header class="page-head">
      <h1>${kindLabel}</h1>
    </header>
    <div class="library-toolbar">
      <form class="search-field compact" role="search" data-library-search>
        ${icon('search')}
        <input id="librarySearch" type="search" placeholder="Search ${kindLabel.toLowerCase()}" aria-label="Search ${kindLabel.toLowerCase()}" value="${esc(active.query)}" autocomplete="off">
      </form>
      <div class="library-filters">
        <button type="button" class="chip" data-collection="favorites" aria-pressed="${active.collection === 'favorites'}" aria-label="Favorites" title="Favorites">${icon('star')}<span>Favorites</span></button>
        <button type="button" class="chip" data-collection="recent" aria-pressed="${active.collection === 'recent'}" aria-label="Recent ${kindLabel.toLowerCase()}" title="Recent ${kindLabel.toLowerCase()}">${icon('clock')}<span>Recent</span></button>
        <select class="select" id="categorySelect" aria-label="Category">
          <option value="all">All categories</option>
          ${categories().map(([category]) => `<option value="${esc(category)}" ${active.category === category ? 'selected' : ''}>${esc(category)}</option>`).join('')}
        </select>
        <select class="select" id="sortSelect" aria-label="Sort">
          <option value="recent" hidden>Most recent</option>
          <option value="featured" ${active.sort === 'featured' ? 'selected' : ''}>Featured first</option>
          <option value="name" ${active.sort === 'name' ? 'selected' : ''}>A to Z</option>
          <option value="category" ${active.sort === 'category' ? 'selected' : ''}>By category</option>
          <option value="source" ${active.sort === 'source' ? 'selected' : ''}>By source</option>
        </select>
      </div>
    </div>

    <p class="toolbar-count" id="libraryCount" role="status"></p>
    <div id="libraryResults"></div>
  </div>`;
}

function renderLibraryResults(append = false) {
  const results = $('libraryResults');
  if (!results) return;
  const items = filteredItems();
  const { limit, kind, query, collection, category } = state.library;
  const label = kind === 'app' ? 'app' : 'game';
  const recent = collection === 'recent';
  $('sortSelect').disabled = recent;
  $('sortSelect').value = recent ? 'recent' : state.library.sort;
  $('libraryCount').textContent = `${items.length.toLocaleString()} ${label}${items.length === 1 ? '' : 's'}${query ? ` matching “${query}”` : ''}`;
  if (!items.length) {
    const emptyCollection = collection !== 'all' && !query && category === 'all';
    const heading = recent ? `No recent ${label}s` : `No favorite ${label}s yet`;
    const tip = recent ? `Open a ${label} to see it here.` : `Star a ${label} to see it here.`;
    results.innerHTML = emptyState(emptyCollection ? heading : 'Nothing matches',
      emptyCollection ? tip : 'Try a different search or clear the filters.',
      '<button class="button ghost" data-action="reset-library">Reset filters</button>');

  } else {
    if (!append) {
      results.innerHTML = `<h2 class="visually-hidden">${kind === 'game' ? 'Games' : 'Apps'}</h2>
        <div class="game-grid${kind === 'app' ? ' app-grid' : ''}"></div><div class="load-more-row"><button class="button ghost" data-action="load-more">Load more</button></div>`;
    }
    const grid = results.querySelector('.game-grid');
    const offset = grid.childElementCount;
    grid.insertAdjacentHTML('beforeend', items.slice(offset, limit).map(gameCard).join(''));
    results.querySelector('.load-more-row').hidden = items.length <= limit;
    if (append) grid.children[offset]?.querySelector('.game-entry').focus();
  }
  observeCovers();
}

function playerView(id) {
  if (!state.catalog.loaded) return `<div class="page">${catalogStatus()}</div>`;
  const item = id ? itemById(id) : null;
  if (!item) {
    return `<div class="page">${emptyState('This game is not available', 'It may have been archived or removed from the library.', '<a class="button ghost" href="#games">Back to games</a>')}</div>`;
  }
  if (!state.player.id || state.player.id !== item.id) {
    state.player.id = item.id;
    state.player.launchId = randomId();
    state.player.engine = proxyPreference.engine || (item.launch === 'rammer' ? 'rammer' : 'uv');
    state.player.transport = proxyPreference.transport;
    state.player.server = proxyPreference.server;
    addRecent(item.id);
    if (state.auth.authenticated) void api('/api/events/launch', { method: 'POST', body: { gameId: item.id } }).catch(() => {});
  }
  const incoming = state.route.query.has('engine');
  receiveServerSelection();
  const favorite = state.favorites.has(item.id);
  const title = `<div class="player-title"><h1>${esc(item.name)}</h1><span>${availabilityLabel(item)}</span></div>`;
  const bar = `<header class="player-bar">
    <a class="icon-button" href="#${item.kind === 'app' ? 'apps' : 'games'}" aria-label="Back to ${item.kind === 'app' ? 'apps' : 'games'}">${icon('back')}</a>
    ${title}
    <div class="player-actions">
      <button class="icon-button" type="button" data-action="exit-game" title="Return to launch options" aria-label="Return to launch options" hidden>${icon('close')}</button>
      <button class="icon-button" type="button" data-favorite="${esc(item.id)}" aria-pressed="${favorite}" aria-label="Favorite ${esc(item.name)}">${icon('star')}</button>
      <button class="icon-button" type="button" data-action="fullscreen" aria-label="Fullscreen">${icon('expand')}</button>
      <button class="icon-button" type="button" data-action="report" aria-label="Report a problem with ${esc(item.name)}">${icon('flag')}</button>
    </div>
  </header>`;

  // Landing on a game page never embeds or proxies a third-party page on its own;
  // the visitor chooses Play or the original site.
  const stage = launchPanel(item, { engines: Boolean(item.canProxy && config.browserEnabled && config.proxyEnabled), embed: Boolean(item.canEmbed), local: Boolean(item.canLocal), incoming });
  return `<div class="player">${bar}<div class="player-stage" id="playerStage">${stage}</div></div>`;
}

function launchPanel(item, { engines = false, embed = false, local = false, incoming = false } = {}) {
  const external = item.directLink || (item.url && /^https?:/i.test(item.url) ? item.url : null);
  const canUseProxy = engines && state.auth.authenticated;
  const action = item.kind === 'app' ? 'Open' : 'Play';
  return `<div class="launch-panel${item.kind === 'app' ? ' app-launch' : ''}">
    ${cover(item, 'launch-cover')}
    <div class="launch-copy">
      <p class="launch-category">${esc(item.category || 'Game')}${item.source ? ` · ${esc(item.source)}` : ''}</p>
      <h2>${esc(item.name)}</h2>
      ${item.description ? `<p class="launch-desc">${esc(item.description)}</p>` : ''}
      <div class="launch-actions">
        ${local ? `<button class="button" type="button" data-action="start-local">${icon('play')} Play local copy</button>`
          : canUseProxy ? `<button class="button" type="button" data-action="start-proxy">${icon('play')} ${action}</button>`
          : embed ? `<button class="button" type="button" data-action="start-embed">${icon('play')} ${action}</button>`
          : engines ? `<a class="button" href="#auth" data-resume-auth>Sign in to ${action.toLowerCase()}</a>` : ''}
        ${external ? `<a class="button ${local || engines || embed ? 'ghost' : ''}" href="${esc(external)}" target="_blank" rel="noopener noreferrer">${icon('external')} Publisher site</a>` : ''}
        <button class="icon-button" type="button" data-action="copy-link" aria-label="Copy link" title="Copy link">${icon('copy')}</button>
      </div>
      ${canUseProxy ? `<details class="launch-settings" ${incoming ? 'open' : ''}>
        <summary>Proxy options</summary>
        ${proxySelectors('player', state.player)}
        <a href="#settings?section=proxy" class="text-link server-manage">Manage servers ${icon('arrow-right')}</a>
        ${local ? `<button class="button ghost" type="button" data-action="start-proxy">${icon('globe')} Play through proxy</button>` : ''}
      </details>` : ''}
    </div>
  </div>`;
}

function toolsView() {
  return `<div class="page page-narrow">
    <h1 class="page-title">Tools</h1>
    <div class="tools-grid">
      <a class="tool-card" href="#tools/soundboard">
        <span class="tool-icon" aria-hidden="true"><svg viewBox="0 0 48 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="M1 8h4l2-5 3 10 3-8 3 6 2-3h5l2-4 3 8 2-4h13"/></svg></span>
        <span class="tool-body">
          <span class="tool-name">Meme Soundboard</span>
          <span class="tool-desc">Play sound effects, search the meme pack and replay recent clips.</span>
        </span>
        <span class="tool-open" aria-hidden="true">${icon('arrow-right')}</span>
      </a>
    </div>
  </div>`;
}

function browserView() {
  if (!config.browserEnabled) {
    return `<div class="page">${emptyState('The browser is disabled', 'An administrator turned off the Cove Browser on this instance.', '<a class="button ghost" href="#games">Browse games</a>')}</div>`;
  }
  if (!config.proxyEnabled) {
    return `<div class="page">${emptyState('The browser is unavailable', 'This build does not include the browser proxy. Games and publisher links still open normally.', '<a class="button ghost" href="#games">Browse games</a>')}</div>`;
  }
  if (!state.auth.authenticated) {
    return `<div class="browser-start">${icon('globe', 'icon browser-symbol')}<h1>Cove Browser</h1>
      <p>Sign in to browse with Cove and choose a proxy engine.</p>
      <a href="#auth" class="button" data-resume-auth>Sign in</a>
    </div>`;
  }
  const recent = (Array.isArray(profileMeta(META.history, [])) ? profileMeta(META.history, []) : [])
    .filter(entry => entry && typeof entry.url === 'string')
    .slice(0, 6);
  const canBack = state.browser.index > 0;
  const canForward = state.browser.index >= 0 && state.browser.index < state.browser.stack.length - 1;
  const address = `<div class="browser-address">
    ${icon('search')}
    <input id="browserUrl" type="text" inputmode="url" autocomplete="off" spellcheck="false" placeholder="Search or enter an address" aria-label="Address or search" value="${esc(state.browser.input)}" required>
    <button type="submit" class="browser-submit" aria-label="Open address">${icon('arrow-right')}</button>
  </div>`;
  const connections = `<div class="browser-options">
    ${proxySelectors('browser', state.browser)}
    <a href="#settings?section=proxy" class="text-link server-manage">Manage servers ${icon('arrow-right')}</a>
    <p class="server-destination" id="browserDestination" hidden></p>
  </div>`;
  if (!state.browser.active) {
    return `<div class="browser-start" id="browserView">
      <h1>Cove Browser</h1>
      <form id="browserForm">
        ${address}
        ${connections}
      </form>
      ${canForward ? `<button type="button" class="text-link" data-browser-nav="forward">${icon('forward')} Forward to ${esc(hostName(state.browser.stack[state.browser.index + 1]))}</button>` : ''}
      ${recent.length ? `<section class="browser-recents" aria-label="Recent pages">
        <h2>Recent pages</h2>
        ${recent.map(entry => `<button class="browser-recent" type="button" data-browser-open="${esc(entry.url)}">
          ${icon('globe')}
          <span class="browser-recent-title">${esc(entry.title || hostName(entry.url))}</span>
          ${entry.title && entry.title !== hostName(entry.url) ? `<span class="browser-recent-host">${esc(hostName(entry.url))}</span>` : ''}
          ${icon('arrow-right')}
        </button>`).join('')}
      </section>` : ''}
    </div>`;
  }
  return `<div class="browser-page">
    <h1 class="visually-hidden">Cove Browser</h1>
    <form class="browser-toolbar" id="browserForm">
      <div class="browser-nav">
        <button class="icon-button" type="button" data-browser-nav="back" aria-label="Back" ${canBack ? '' : 'disabled'}>${icon('back')}</button>
        <button class="icon-button" type="button" data-browser-nav="forward" aria-label="Forward" ${canForward ? '' : 'disabled'}>${icon('forward')}</button>
        <button class="icon-button" type="button" data-browser-nav="reload" aria-label="Reload page">${icon('refresh')}</button>
        <button class="icon-button" type="button" data-browser-nav="home" aria-label="Start page">${icon('home')}</button>
      </div>
      ${address}
      <div class="browser-actions">
        <button class="icon-button" type="button" id="browserOptions" aria-expanded="false" aria-label="Proxy options" title="Proxy options" aria-controls="connectionPanel">${icon('tools')}</button>
        <button class="icon-button" type="button" data-browser-nav="external" aria-label="Open the original site" title="Open the original site">${icon('external')}</button>
      </div>
      <div id="connectionPanel" hidden>${connections}</div>
    </form>
    <div class="browser-view" id="browserView">
      <iframe id="browserFrame" title="Browser session" src="${esc(state.browser.active)}" allow="fullscreen; autoplay; gamepad; clipboard-read; clipboard-write" allowfullscreen></iframe>
    </div>
  </div>`;
}

function profileView() {
  if (!state.auth.authenticated) {
    return `<div class="page page-narrow"><h1 class="page-title">Profile</h1><p class="page-lede">Sign in to sync favorites, recents, settings and supported saves.</p><div class="row" style="margin-top:var(--space-6)"><a class="button" href="#auth" data-resume-auth>Sign in</a><a class="button ghost" href="#auth?mode=register" data-resume-auth>Create an account</a></div></div>`;
  }
  const account = state.auth.account;
  const favoritesCount = state.favorites.size;
  const recentsCount = (state.recents || []).length;
  const history = profileMeta(META.history, []);
  const pending = Object.keys(readPending()).length;
  return `<div class="page page-narrow">
    <header class="page-head"><h1>Profile</h1></header>
    <div class="identity-row panel profile-identity">
      <div class="avatar-large" aria-hidden="true">${esc(initials(account.email))}</div>
      <div><h2>${esc(account.email)}</h2><p>${account.roles.includes('admin') ? 'Administrator' : 'Member'} · Joined ${esc(String(account.createdAt || '').slice(0, 10))}</p></div>
    </div>
    <div class="stack">
      <section class="panel" aria-labelledby="syncTitle">
        <div class="panel-head"><h2 id="syncTitle">Sync</h2><span class="muted" role="status" data-sync-status>Up to date</span></div>
        <dl class="key-value">
          <dt>Pending changes</dt><dd class="tabular" data-pending-count>${pending}</dd>
          <dt>Profile key</dt><dd class="mono">${esc(account.profileId || '')}</dd>
          <dt>Last profile write</dt><dd>${esc(state.profile.updated ? timeAgo(state.profile.updated) : 'not yet')}</dd>
        </dl>
        <div class="row" style="margin-top:var(--space-4)"><button class="button ghost small" data-action="sync-now">${icon('sync')} Sync now</button></div>
      </section>
      <section class="panel" aria-labelledby="libraryTitle">
        <div class="panel-head"><div><h2 id="libraryTitle">Your library</h2><p>Favorites and recents follow your account. Browser history is private and opt-in.</p></div></div>
        <div class="panel-grid">
          <dl class="stat"><dt>Favorites</dt><dd>${favoritesCount}</dd></dl>
          <dl class="stat"><dt>Recently played</dt><dd>${recentsCount}</dd></dl>
          <dl class="stat"><dt>Browser history</dt><dd class="small">${state.settings.historyEnabled ? `${history.length} saved` : 'Off'}</dd></dl>
        </div>
        <div class="row" style="margin-top:var(--space-5)"><a class="button ghost small" href="#games">Open the library</a><a class="button quiet small" href="#settings">Privacy settings</a></div>
      </section>
      <section class="panel" aria-labelledby="dataTitle">
        <div class="panel-head"><div><h2 id="dataTitle">Data</h2><p>Export a copy, import a 5.x recovery key, or clear this profile.</p></div></div>
        <div class="row">
          <a class="button ghost small" href="/api/profile/export">${icon('download')} Export profile</a>
          <a class="button ghost small" href="/api/auth/export">${icon('download')} Export account</a>
          <button class="button ghost small" data-action="import-legacy">${icon('upload')} Import 5.x profile</button>
        </div>
      </section>
      <section class="panel danger-zone" aria-labelledby="dangerTitle">
        <div class="panel-head"><div><h2 id="dangerTitle">Danger zone</h2><p>Clearing removes profile saves. Deleting removes the account. Neither can be undone without your export.</p></div></div>
        <div class="row">
          <button class="button ghost small" data-action="clear-profile">Clear profile data</button>
          <button class="button danger small" data-action="delete-account">Delete account</button>
        </div>
      </section>
    </div>
  </div>`;
}

function settingsView(query) {
  const account = state.auth.account;
  const settings = state.settings;
  const verified = query.get('verify');
  return `<div class="page page-narrow">
    <header class="page-head"><h1>Settings</h1></header>
    ${verified ? `<div class="panel" style="margin-bottom:var(--space-4)"><p class="${verified === 'ok' ? 'text-success' : 'text-danger'}">${verified === 'ok' ? 'Email verified.' : 'That verification link is invalid or expired.'}</p></div>` : ''}
    ${query.get('linked') ? `<div class="panel" style="margin-bottom:var(--space-4)"><p class="text-success">Google account linked.</p></div>` : ''}
    <div class="stack">
      <section class="panel" aria-labelledby="appearanceTitle">
        <div class="panel-head"><div><h2 id="appearanceTitle">Appearance</h2><p>System follows your device. An explicit choice is remembered on this device and in your profile.</p></div></div>
        <div class="setting-row"><div><h3>Theme</h3><p>Light, dark, or pure-black OLED.</p></div>
          <div class="segmented" role="group" aria-label="Theme">
            <button data-theme-choice="system" aria-pressed="${settings.theme === 'system'}">System</button>
            <button data-theme-choice="light" aria-pressed="${settings.theme === 'light'}">Light</button>
            <button data-theme-choice="dark" aria-pressed="${settings.theme === 'dark'}">Dark</button>
            <button data-theme-choice="oled" aria-pressed="${settings.theme === 'oled'}">OLED</button>
          </div>
        </div>
        <div class="setting-row"><div><h3>Motion</h3><p>Decorative animation only. Gameplay motion is unaffected.</p></div>
          <div class="segmented" role="group" aria-label="Motion">
            <button data-motion-choice="system" aria-pressed="${settings.motion === 'system'}">System</button>
            <button data-motion-choice="full" aria-pressed="${settings.motion === 'full'}">Full</button>
            <button data-motion-choice="reduced" aria-pressed="${settings.motion === 'reduced'}">Reduced</button>
          </div>
        </div>
      </section>
      ${config.proxyEnabled && config.browserEnabled ? serverSettings() : ''}
      <section class="panel" aria-labelledby="privacyTitle">
        <div class="panel-head"><div><h2 id="privacyTitle">Privacy</h2><p>Browser history is off by default, stays private, and is never included in aggregate analytics.</p></div></div>
        <div class="setting-row"><div><h3>Save browser history</h3><p>Only pages you open in the Cove Browser. Clear it at any time.</p></div>
          <button class="switch" role="switch" aria-checked="${settings.historyEnabled}" aria-label="Save browser history" data-action="toggle-history"></button>
        </div>
        <div class="row" style="margin-top:var(--space-4)"><button class="button ghost small" data-action="clear-history">Clear browser history</button></div>
      </section>
      <section class="panel" aria-labelledby="accountTitle">
        <div class="panel-head"><div><h2 id="accountTitle">Account and security</h2><p>${account ? `${esc(account.email)} · ${account.emailVerified ? 'verified email' : 'email not verified'}` : 'Sign in to manage security settings.'}</p></div></div>
        ${account ? accountSecurityPanel(account) : '<a class="button" href="#auth">Sign in</a>'}
      </section>
      <section class="panel" aria-labelledby="aboutTitle">
        <div class="panel-head"><div><h2 id="aboutTitle">About</h2><p>Cove ${esc(config.version)}</p></div></div>
        <p class="muted">Game pages link back to their publishers.</p>
      </section>
    </div>
  </div>`;
}

function accountSecurityPanel(account) {
  return `<div class="stack">
    <div class="setting-row"><div><h3>Password</h3><p>${account.hasPassword ? 'Change your password. Other sessions are signed out.' : 'Add a password to this account.'}</p></div><button class="button ghost small" data-action="change-password">Change</button></div>
    <div class="setting-row"><div><h3>Passkeys</h3><p>${account.passkeyCount || 0} registered. Passkeys sign you in without a password.</p></div><button class="button ghost small" data-action="add-passkey" ${passkeysAvailable() ? '' : 'disabled'}>${icon('passkey')} Add</button></div>
    <div class="setting-row"><div><h3>Google</h3><p>${account.googleLinked ? 'Linked.' : config.googleEnabled ? 'Link for one-tap sign-in.' : 'Not configured on this instance.'}</p></div>${account.googleLinked ? '' : `<button class="button ghost small" data-action="link-google" ${config.googleEnabled ? '' : 'disabled'}>Link</button>`}</div>
    <div class="setting-row"><div><h3>Recovery codes</h3><p>One-time codes for password recovery without email.</p></div><button class="button ghost small" data-action="regen-recovery">Regenerate</button></div>
    <div><h3 style="font-size:var(--text-base);margin:var(--space-5) 0 var(--space-2)">Sessions</h3><div id="sessionList"><p class="muted">Loading sessions…</p></div></div>
    <div class="row" style="margin-top:var(--space-4)"><button class="button ghost small" data-action="logout-all">Sign out everywhere</button><button class="button quiet small" data-action="signout">Sign out</button></div>
  </div>`;
}

function authView({ mode = 'signin', error = '' } = {}) {
  const register = mode === 'register';
  const recovery = mode === 'recovery';
  const codes = state.recoveryCodes?.length;
  const title = codes ? 'Recovery codes' : recovery ? 'Recover your account' : register ? 'Create an account' : 'Sign in';
  return `<div class="auth-page">
    <div class="auth-panel">
      <div class="auth-box">
        <h1>${title}</h1>
        ${codes ? recoveryCodePanel() : `
          ${recovery ? '<p>Use a recovery code to set a new password.</p>' : '<p>Sync your favorite games and saves across devices.</p>'}

          <div id="authError" class="form-error" role="alert" ${error ? '' : 'hidden'}>${esc(error)}</div>
          ${!recovery && (passkeysAvailable() || config.googleEnabled) ? `
            <div class="auth-alt">
              ${config.googleEnabled ? `<a class="button ghost wide" tabindex="0" href="/api/auth/oidc/google/start">${icon('globe')} Continue with Google</a>` : ''}
              ${passkeysAvailable() ? `<button class="button ghost wide" data-action="passkey-signin">${icon('passkey')} Use a passkey</button>` : ''}
            </div>
            <div class="form-divider">or</div>` : ''}
          ${recovery ? recoveryForm() : register ? registerForm() : signinForm()}
          <div class="auth-links">
            ${register || recovery ? '<button type="button" class="text-link" data-auth-mode="signin">Back to sign in</button>'
              : '<button type="button" class="text-link" data-auth-mode="register">Create account</button><button type="button" class="text-link" data-auth-mode="recovery">Use a recovery code</button>'}
          </div>
          ${!recovery && !config.emailDelivery ? '<p class="form-note">Keep your recovery codes. Password resets by email are unavailable on this server.</p>' : ''}`}
      </div>
    </div>
  </div>`;
}

function recoveryCodePanel() {
  return `<p>Save each single-use code somewhere private. You won’t see them again.</p>
    <div class="recovery-codes"><div class="code-list">${state.recoveryCodes.map(code => `<code>${esc(code)}</code>`).join('')}</div></div>
    <div class="auth-links">
      <button class="button ghost small" data-action="copy-codes">${icon('copy')} Copy</button>
      <button class="button ghost small" data-action="download-codes">${icon('download')} Download</button>
    </div>
    <button class="button wide" data-action="continue-after-codes">I saved my codes</button>`;
}

function signinForm() {
  return `<form data-auth-form="signin" novalidate>
    <div class="field"><label for="signinEmail">Email</label><input class="input" id="signinEmail" name="email" type="email" autocomplete="username webauthn" required></div>
    <div class="field"><label for="signinPassword">Password</label><input class="input" id="signinPassword" name="password" type="password" autocomplete="current-password" required></div>
    <button class="button wide" type="submit">Sign in</button>
  </form>`;
}
function registerForm() {
  return `<form data-auth-form="register" novalidate>
    <div class="field"><label for="registerEmail">Email</label><input class="input" id="registerEmail" name="email" type="email" autocomplete="username" required></div>
    <div class="field"><label for="registerPassword">Password</label><input class="input" id="registerPassword" name="password" type="password" autocomplete="new-password" minlength="10" required><span class="hint">At least 10 characters.</span></div>
    <div class="field"><label for="registerConfirm">Confirm password</label><input class="input" id="registerConfirm" name="confirm" type="password" autocomplete="new-password" required></div>
    <button class="button wide" type="submit">Create account</button>
  </form>`;
}
function recoveryForm() {
  return `<form data-auth-form="recovery" novalidate>
    <div class="field"><label for="recoveryEmail">Email</label><input class="input" id="recoveryEmail" name="email" type="email" autocomplete="username" required></div>
    <div class="field"><label for="recoveryCode">Recovery code</label><input class="input" id="recoveryCode" name="code" type="text" autocomplete="one-time-code" placeholder="XXXX-XXXX" required></div>
    <div class="field"><label for="recoveryPassword">New password</label><input class="input" id="recoveryPassword" name="newPassword" type="password" autocomplete="new-password" minlength="10" required></div>
    <button class="button wide" type="submit">Set new password</button>
  </form>`;
}

function adminView() {
  if (!state.auth.authenticated) return `<div class="page">${emptyState('Administration', 'Sign in with an administrator account.', '<a class="button" href="#auth">Sign in</a>')}</div>`;
  if (!state.auth.account?.roles?.includes('admin')) return `<div class="page">${emptyState('Not available', 'Only administrators can open this page.')}</div>`;
  const tabs = [['overview', 'Overview'], ['users', 'Users'], ['catalog', 'Catalog'], ['reports', 'Reports'], ['flags', 'Flags'], ['audit', 'Audit log'], ['backup', 'Backup']];
  return `<div class="page">
    <header class="page-head"><h1>Administration</h1></header>
    <div class="admin-shell">
      <nav class="admin-nav" aria-label="Admin sections">${tabs.map(([id, label]) => `<button type="button" data-admin-tab="${id}" aria-current="${state.admin.tab === id}">${label}</button>`).join('')}</nav>
      <div class="admin-content" id="adminContent"><p class="muted">Loading…</p></div>
    </div>
  </div>`;
}

function notFoundView() {
  return `<div class="page">${emptyState('Page not found', 'That address does not exist in Cove.', '<a class="button ghost" href="#home">Go home</a>')}</div>`;
}

// ---------- View wiring ----------

function wireView(name) {
  document.querySelectorAll('[data-resume-auth]').forEach(link => link.addEventListener('click', () => {
    state.intendedRoute = location.hash;
  }));
  if (name === 'home') wireSearch(true);
  if (name === 'games' || name === 'apps') {

    renderLibraryResults();
    $('librarySearch')?.addEventListener('input', event => {
      state.library.query = event.target.value;
      state.library.limit = 60;
      renderLibraryResults();
    });
    for (const [id, key] of [['sortSelect', 'sort'], ['categorySelect', 'category']]) {
      $(id)?.addEventListener('change', event => {
        state.library[key] = event.target.value;
        state.library.limit = 60;
        renderLibraryResults();
      });
    }
    document.querySelector('[data-library-search]')?.addEventListener('submit', event => event.preventDefault());
  }
  if (name === 'play') {
    const updateProxyAction = () => {
      const play = document.querySelector('[data-action="start-proxy"]');
      if (!play) return;
      if (state.player.server) {
        const host = new URL(state.player.server).host;
        play.innerHTML = `${icon('external')} Open on ${esc(host)}`;
      } else {
        const item = itemById(state.player.id);
        play.innerHTML = item?.canLocal ? `${icon('globe')} Play through proxy`
          : item?.kind === 'app' ? `${icon('arrow-right')} Open` : `${icon('play')} Play`;
      }
    };
    wireProxySelectors('player', state.player, updateProxyAction);
    updateProxyAction();
  }

  if (name === 'auth') wireAuth();
  if (name === 'tools' && state.route.param === 'soundboard') wireSoundboard();
  if (name === 'browser') wireBrowser();
  if (name === 'settings') {
    void loadSessions();
    wireServerSettings();
    if (state.route.query.get('section') === 'proxy' && $('proxyTitle')) {
      requestAnimationFrame(() => {
        $('proxyTitle')?.scrollIntoView({ block: 'center' });
        $('proxyTitle')?.focus({ preventScroll: true });
      });
    }
  }

  if (name === 'admin') {
    void loadAdminTab(state.admin.tab);
  }
}

function wireBrowser() {
  $('browserForm')?.addEventListener('submit', event => {
    event.preventDefault();
    const target = browserTarget($('browserUrl')?.value || '');
    if (!target) { toast('Enter an address or search term', { error: true }); return; }
    openBrowser(target);
  });
  $('browserUrl')?.addEventListener('focus', event => event.target.select());
  $('browserUrl')?.addEventListener('input', event => { state.browser.input = event.target.value; });
  document.querySelectorAll('[data-browser-nav]').forEach(button => {
    button.addEventListener('click', () => {
      const action = button.dataset.browserNav;
      if (action === 'back') return browserStep(-1);
      if (action === 'forward') return browserStep(1);
      if (action === 'reload') return renderCurrent();
      if (action === 'home') {
        state.browser.active = null;
        state.browser.target = '';
        state.browser.input = '';
        state.browser.stack = [];
        state.browser.index = -1;
        return renderCurrent();
      }
      if (action === 'external' && state.browser.target) window.open(state.browser.target, '_blank', 'noopener');
    });
  });
  if (!$('browserForm')) return;
  $('browserOptions')?.addEventListener('click', () => {
    const panel = $('connectionPanel');
    panel.hidden = !panel.hidden;
    $('browserOptions').setAttribute('aria-expanded', String(!panel.hidden));
  });
  const updateDestination = () => {
    const destination = $('browserDestination');
    const submit = document.querySelector('.browser-submit');
    const server = state.browser.server;
    destination.hidden = !server;
    destination.textContent = server ? `Open on ${new URL(server).host} in a new tab` : '';
    submit.setAttribute('aria-label', server ? destination.textContent : 'Open address');
    submit.innerHTML = icon(server ? 'external' : 'arrow-right');
  };
  wireProxySelectors('browser', state.browser, key => {
    proxyPreference[key] = state.browser[key];
    saveProxyPreferences();
    state.player.id = null;
    updateDestination();
    if (!state.browser.active || state.browser.server || key === 'server') return;
    state.browser.active = proxyViewerHref(state.browser.target, state.browser.engine, undefined, state.browser.transport);
    $('browserFrame').src = state.browser.active;
  });
  updateDestination();

  document.querySelectorAll('[data-browser-open]').forEach(button => {
    button.addEventListener('click', () => {
      const target = browserTarget(button.dataset.browserOpen);
      if (target) openBrowser(target);
    });
  });
}

function authError(error) {
  const node = $('authError');
  if (!node) { toast(error.message, { error: true }); return; }
  node.textContent = error.message;
  node.hidden = false;
}

function wireAuth() {
  document.querySelectorAll('[data-auth-mode]').forEach(button => {
    button.addEventListener('click', () => navigate(`#auth${button.dataset.authMode === 'signin' ? '' : `?mode=${button.dataset.authMode}`}`));
  });
  document.querySelectorAll('[data-auth-form]').forEach(form => {
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const kind = form.dataset.authForm;
      const data = Object.fromEntries(new FormData(form));
      const submit = form.querySelector('button[type="submit"]');
      submit.disabled = true;
      try {
        if (kind === 'signin') {
          const result = await api('/api/auth/login', { method: 'POST', csrf: false, body: { email: data.email, password: data.password } });
          await afterSignIn(result);
        } else if (kind === 'register') {
          if (data.password !== data.confirm) throw new Error('Passwords do not match');
          const result = await api('/api/auth/register', { method: 'POST', csrf: false, body: { email: data.email, password: data.password, confirm: data.confirm } });
          state.recoveryCodes = result.recoveryCodes || [];
          await afterSignIn(result, { keepAuthView: true });
        } else if (kind === 'recovery') {
          const result = await api('/api/auth/recovery', { method: 'POST', csrf: false, body: { email: data.email, code: data.code, newPassword: data.newPassword } });
          state.recoveryCodes = result.recoveryCodes || [];
          await afterSignIn(result, { keepAuthView: true });
        }
      } catch (error) { authError(error); }
      finally { submit.disabled = false; }
    });
  });
}

// ---------- Player wiring ----------

function startPlayerFrame(item, src, message, { embed = false, proxy = false } = {}) {
  const stage = $('playerStage');
  if (!stage) return;
  const restrictions = embed
    ? 'sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals allow-downloads allow-pointer-lock" credentialless referrerpolicy="strict-origin-when-cross-origin"'
    : '';
  stage.innerHTML = `<iframe class="player-frame" id="playerFrame" title="${esc(item.name)}"
      allow="fullscreen; autoplay; gamepad; clipboard-read; clipboard-write" allowfullscreen ${restrictions}></iframe>
    <div class="player-loading" id="playerLoading">
      <span class="spinner" aria-hidden="true"></span>
      <span id="playerLoadingText" role="status">${esc(message)}</span>
      <button class="text-link" type="button" data-action="cancel-launch">Cancel</button>
    </div>`;
  document.querySelector('[data-action="exit-game"]').hidden = false;
  stage.scrollTop = 0;
  const frame = $('playerFrame');
  const loading = $('playerLoading');
  if (!proxy) {
    frame.addEventListener('load', () => {
      try { if (frame.contentWindow?.location.href === 'about:blank') return; } catch { /* Cross-origin embed. */ }
      loading.remove();
    });
  }
  setTimeout(() => {
    if (!loading.isConnected || !loading.querySelector('.spinner')) return;
    loading.querySelector('.spinner').remove();
    loading.querySelector('[role="status"]').textContent = 'Still waiting for the game. You can keep waiting or return to launch options.';
  }, 30_000);
  frame.src = src;
  frame.focus({ preventScroll: true });
}

function startLocalLaunch() {
  const item = itemById(state.player.id);
  if (item?.canLocal && item.localPath) startPlayerFrame(item, item.localPath, 'Starting the local copy');
}

function startProxyLaunch() {
  const item = itemById(state.player.id);
  if (!item?.canProxy || !config.browserEnabled || !config.proxyEnabled || !state.auth.authenticated) return;
  if (state.player.server) {
    window.open(otherServerLink(state.player, item.id), '_blank', 'noopener,noreferrer');
    return;
  }
  const engine = state.player.engine;
  const engineName = PROXY_ENGINES.find(([id]) => engine === id)?.[1] || 'proxy';
  state.player.launchId = randomId();
  const viewer = proxyViewerHref(item.url, engine, state.player.launchId, state.player.transport);
  startPlayerFrame(item, viewer, `Starting ${engineName}`, { proxy: true });
}

function startEmbedLaunch() {
  const item = itemById(state.player.id);
  if (item?.canEmbed) startPlayerFrame(item, item.url, `Connecting to ${hostName(item.url)}`, { embed: true });
}

async function toggleFullscreen() {
  const stage = $('playerStage');
  if (!stage) return;
  if (document.fullscreenElement) return document.exitFullscreen();
  // Some mobile browsers only offer native fullscreen for video. Keep the
  // player controls accessible in an expanded layout on those devices.
  if (document.fullscreenEnabled && stage.requestFullscreen) {
    try { await stage.requestFullscreen(); return; } catch { /* Use the layout fallback. */ }
  }
  const expanded = stage.closest('.player').classList.toggle('is-expanded');
  const button = document.querySelector('[data-action="fullscreen"]');
  button.setAttribute('aria-pressed', String(expanded));
  button.setAttribute('aria-label', expanded ? 'Exit fullscreen' : 'Fullscreen');
  button.innerHTML = icon(expanded ? 'collapse' : 'expand');
}

window.addEventListener('message', event => {
  if (event.origin !== location.origin) return;
  const frame = $('playerFrame');
  if (!frame || event.source !== frame.contentWindow) return;
  const data = event.data;
  if (!data || data.type !== 'aether-proxy-status' || data.launchId !== state.player.launchId) return;
  if (!['preparing', 'engine-ready', 'document-loaded', 'error'].includes(data.stage)) return;
  if (data.message !== undefined && typeof data.message !== 'string') return;
  const text = $('playerLoadingText');
  const loading = $('playerLoading');
  if (!loading) return;
  if (data.stage === 'error') {
    text.textContent = data.message || 'The browser engine could not start';
    loading.querySelector('.spinner')?.remove();
    loading.querySelector('[data-action="cancel-launch"]').textContent = 'Back to options';
  } else if (data.stage === 'document-loaded') {
    loading.remove();
  } else {
    text.textContent = data.stage === 'engine-ready' ? 'Engine ready, waiting for the page' : data.stage === 'preparing' ? 'Preparing the browser' : data.message || 'Loading';
  }
});

// ---------- Sessions and security actions ----------

async function loadSessions() {
  if (!state.auth.authenticated) return;
  const target = $('sessionList');
  if (!target) return;
  try {
    const data = await api('/api/auth/sessions');
    target.innerHTML = `<div class="stack-sm">${(data.sessions || []).map(session => `<div class="setting-row" style="padding:8px 0"><div><h3 style="font-size:var(--text-sm)">${session.current ? 'This device' : esc(session.userAgent || 'Unknown browser')}</h3><p>Last active ${esc(timeAgo(session.lastSeenAt))} · expires ${esc(String(session.expiresAt).slice(0, 10))}</p></div>${session.current ? '' : `<button class="button quiet small" data-revoke-session="${esc(session.id)}">Revoke</button>`}</div>`).join('') || '<p class="muted">No active sessions.</p>'}</div>`;
  } catch (error) {
    target.innerHTML = `<p class="muted">${esc(error.message)}</p>`;
  }
}

function promptPassword(title = 'Confirm your password', body = 'Administrator and security actions require a fresh confirmation.') {
  return modalDialog({ title, body, accept: 'Confirm', input: { type: 'password', autocomplete: 'current-password', label: 'Password' } });
}

async function withReauth(action) {
  try { return await action(); }
  catch (error) {
    if (error.status === 403 && /Confirm your password/i.test(error.message)) {
      const password = await promptPassword();
      if (!password) throw new Error('Action cancelled');
      await api('/api/auth/reauth', { method: 'POST', body: { password } });
      return action();
    }
    throw error;
  }
}

function modalDialog({ title, body = '', accept = 'Confirm', danger = false, input = null }) {
  const dialog = $('confirmDialog');
  $('confirmTitle').textContent = title;
  $('confirmBody').innerHTML = `${body ? `<p>${esc(body)}</p>` : ''}${input ? `<label class="visually-hidden" for="modalInput">${esc(input.label || 'Value')}</label><input class="input" id="modalInput" type="${input.type || 'text'}" autocomplete="${input.autocomplete || 'off'}" style="margin-top:var(--space-3)">` : ''}`;
  const acceptButton = $('confirmAccept');
  acceptButton.textContent = accept;
  acceptButton.className = `button ${danger ? 'danger' : ''}`;
  dialog.returnValue = '';
  dialog.showModal();
  if (input) {
    setTimeout(() => {
      const field = $('modalInput');
      field?.focus();
      field?.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); dialog.close('confirm'); } });
    }, 0);
  }
  return new Promise(resolve => {
    dialog.addEventListener('close', () => {
      if (dialog.returnValue !== 'confirm') return resolve(null);
      resolve(input ? ($('modalInput')?.value || '') : true);
    }, { once: true });
  });
}

// ---------- Admin wiring ----------

const adminTables = {
  users: {
    title: 'Users', key: 'accounts', search: 'Search by email or ID', inputId: 'adminUsersSearch',
    headers: ['Email', 'Roles', 'Created', 'Passkeys', 'Actions'],
    row: account => `<tr>
      <td>${esc(account.email)}</td>
      <td>${account.roles.map(role => `<span class="badge">${esc(role)}</span>`).join(' ')}</td>
      <td>${esc(String(account.createdAt).slice(0, 10))}</td><td>${account.passkeyCount}</td>
      <td><button class="button quiet small" data-admin-roles="${esc(account.id)}" data-current-roles="${esc(account.roles.join(','))}">
        ${account.roles.includes('admin') ? 'Demote' : 'Make admin'}
      </button></td></tr>`,
  },
  catalog: {
    title: 'Catalog', key: 'items', search: 'Filter by name or ID', inputId: 'adminCatalogSearch',
    headers: ['Game or app', 'Availability', 'Visibility', 'Actions'],
    row: item => {
      const hidden = item.quarantine || item.override?.quarantined;
      return `<tr>
        <td><strong>${esc(item.name)}</strong><br><span class="mono muted">${esc(item.id)}</span></td>
        <td>${esc(item.availability)}</td>
        <td>${hidden ? `<span class="text-danger">${esc(item.quarantine?.reason || item.override?.reason || 'Quarantined')}</span>` : 'Visible'}</td>
        <td><button class="button quiet small" data-admin-quarantine="${esc(item.id)}" data-quarantined="${Boolean(hidden)}">
          ${hidden ? 'Restore' : 'Quarantine'}</button></td></tr>`;
    },
  },
  reports: {
    title: 'Reports', key: 'reports', headers: ['Game', 'Reason', 'Details', 'When', 'Status', 'Actions'],
    row: report => `<tr>
      <td>${esc(report.gameId)}</td><td>${esc(report.reason)}</td><td>${esc(report.details)}</td>
      <td>${esc(timeAgo(report.at))}</td><td>${esc(report.status)}</td>
      <td>${report.status === 'open' ? `<button class="button quiet small" data-resolve-report="${esc(report.id)}">Resolve</button>` : ''}</td></tr>`,
  },
  audit: {
    title: 'Audit log', key: 'entries', headers: ['Time', 'Action', 'Actor', 'Target', 'Detail'],
    row: entry => `<tr>
      <td class="mono">${esc(entry.at)}</td><td>${esc(entry.action)}</td>
      <td class="mono">${esc(String(entry.actor || '').slice(0, 8))}</td><td class="mono">${esc(String(entry.target || '').slice(0, 8))}</td>
      <td class="mono">${esc(entry.detail ? JSON.stringify(entry.detail) : '')}</td></tr>`,
  },
};

async function adminTable(target, tab) {
  const table = adminTables[tab];
  const position = state.admin;
  const limit = 50;
  let timer, revision = 0, catalog;
  target.innerHTML = `<h2 tabindex="-1">${table.title}</h2>
    <div class="admin-toolbar">
      ${table.search ? `<input class="input" id="${table.inputId}" type="search" placeholder="${table.search}" aria-label="${table.search}" value="${esc(position.query)}">` : ''}
      <span class="muted" role="status">Loading…</span>
      <div class="admin-pager" hidden>
        <button type="button" class="button ghost small" data-prev>Previous</button>
        <button type="button" class="button ghost small" data-next>Next</button>
      </div>
    </div>
    <div class="table-wrap" role="region" tabindex="0" aria-label="${table.title}">
      <table><thead><tr>${table.headers.map(label => `<th scope="col">${label}</th>`).join('')}</tr></thead><tbody></tbody></table>
    </div>`;
  const body = target.querySelector('tbody');
  const summary = target.querySelector('[role="status"]');
  const prev = target.querySelector('[data-prev]');
  const next = target.querySelector('[data-next]');
  async function update(page) {
    if (!target.isConnected) return;
    const request = ++revision;
    const { query } = position;
    const start = (page - 1) * limit;
    body.setAttribute('aria-busy', 'true');
    try {
      let rows, total;
      if (tab === 'catalog') {
        // The catalog endpoint returns all entries. Fetch once per visit and
        // page locally, including matches outside the first page.
        catalog ??= (await api('/api/admin/catalog')).items;
        const needle = query.toLowerCase();
        const exact = needle && catalog.find(item => item.id === query);
        const matches = !needle ? catalog : exact ? [exact] : catalog.filter(item => `${item.name} ${item.id}`.toLowerCase().includes(needle));
        rows = matches.slice(start, start + limit);
        total = matches.length;
      } else {
        const params = new URLSearchParams({ limit, page, q: query });
        const data = await api(`/api/admin/${tab}?${params}`);
        total = data.total;
        rows = data[table.key];
      }
      if (!target.isConnected || request !== revision) return;
      if (page > 1 && !rows.length) return update(Math.max(1, Math.ceil(total / limit)));
      position.page = page;
      body.innerHTML = rows.map(table.row).join('') || `<tr><td colspan="${table.headers.length}" class="muted">${query ? 'No matches.' : 'No entries yet.'}</td></tr>`;
      summary.textContent = total ? `${start + 1}–${start + rows.length} of ${total.toLocaleString()}` : '0 entries';
      prev.disabled = page === 1;
      next.disabled = start + rows.length >= total;
      prev.parentElement.hidden = total <= limit;
      target.querySelector('.table-wrap').scrollLeft = 0;
    } catch (error) {
      if (request === revision) summary.textContent = error.message;
    } finally {
      if (request === revision) body.removeAttribute('aria-busy');
    }
  }
  target.querySelector('input')?.addEventListener('input', event => {
    clearTimeout(timer);
    revision++;
    position.query = event.target.value.trim();
    if (tab === 'catalog' && catalog) void update(1);
    else timer = setTimeout(() => update(1), 200);
  });
  prev.onclick = () => update(position.page - 1);
  next.onclick = () => update(position.page + 1);
  await update(position.page);
}

async function loadAdminTab(tab) {
  if (tab !== state.admin.tab) state.admin = { tab, page: 1, query: '' };
  document.querySelectorAll('[data-admin-tab]').forEach(button => button.setAttribute('aria-current', String(button.dataset.adminTab === tab)));
  const content = $('adminContent');
  if (!content) return;
  // A late response from the previous tab can only update its detached view.
  const target = document.createElement('div');
  content.replaceChildren(target);
  target.innerHTML = '<p class="muted" role="status">Loading…</p>';
  try {
    if (Object.hasOwn(adminTables, tab)) return await adminTable(target, tab);

    if (tab === 'overview') {
      const data = await api('/api/admin/overview');
      target.innerHTML = `<h2>Overview</h2><div class="panel-grid">
        <dl class="stat"><dt>Accounts</dt><dd>${data.accounts}</dd></dl>
        <dl class="stat"><dt>Profiles</dt><dd>${data.profiles}</dd></dl>
        <dl class="stat"><dt>Profile storage</dt><dd>${formatBytes(data.profileBytes)}</dd></dl>
        <dl class="stat"><dt>Active sessions</dt><dd>${data.activeSessions}</dd></dl>
        <dl class="stat"><dt>Open reports</dt><dd>${data.openReports}</dd></dl>
        <dl class="stat"><dt>Uptime</dt><dd>${Math.round(data.uptimeSeconds / 60)} min</dd></dl>
      </div><dl class="key-value" style="margin-top:var(--space-6)">
        <dt>Version</dt><dd>${esc(data.version)} · ${esc(data.deployment)}</dd>
        <dt>Catalog</dt><dd>${esc(availabilityCounts(data.catalog.availability))}</dd>
        <dt>Maintenance</dt><dd>${data.flags.maintenance ? 'On' : 'Off'}</dd>
        <dt>Memory (RSS)</dt><dd>${(data.memory / 1024 / 1024).toFixed(0)} MB</dd>
      </dl>`;
    } else if (tab === 'flags') {
      const data = await api('/api/admin/flags');
      target.innerHTML = `<h2>Flags</h2>${Object.entries(data.flags).map(([key, value]) => `<div class="flag-row"><div><h3 style="font-size:var(--text-base)">${esc(key)}</h3><p class="muted" style="font-size:var(--text-sm)">${esc(flagDescription(key))}</p></div><button class="switch" role="switch" aria-checked="${value}" aria-label="${esc(key)}" data-flag="${esc(key)}"></button></div>`).join('')}
        <p class="form-note" style="margin-top:var(--space-4)">During maintenance, only administrators can open Cove.</p>`;
    } else if (tab === 'backup') {
      const data = await api('/api/admin/backup/status');
      target.innerHTML = `<h2>Backup</h2>
        <div class="panel"><div class="panel-head"><div><h2>Local snapshots</h2><p>Profiles, system state and accounts with a SHA-256 manifest. Kept inside userdata/backups; never uploaded.</p></div><button class="button small" data-action="create-backup">Create backup</button></div>
        ${data.backups.length ? `<div class="table-wrap"><table><thead><tr><th>Backup</th><th>Created</th><th>Files</th><th>Size</th><th>SHA-256</th></tr></thead><tbody>${data.backups.map(backup => `<tr><td class="mono">${esc(backup.name)}</td><td class="mono">${esc(backup.createdAt)}</td><td class="tabular">${backup.files}</td><td class="tabular">${formatBytes(backup.bytes)}</td><td class="mono">${esc(String(backup.sha256).slice(0, 16))}…</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted">No snapshots yet.</p>'}
        <p class="form-note">${esc(data.restore)}</p></div>`;
    }
  } catch (error) {
    target.innerHTML = `<div class="form-error">${esc(error.message)}</div>`;
  }
}

function flagDescription(key) {
  return ({
    maintenance: 'Serve the maintenance page to everyone except administrators.',
    registrations: 'Allow new account creation.',
    browser: 'Show the Browser entry (local deployment only).',
    party: 'Legacy Party socket feature. Not linked in 6.0 navigation.',
  })[key] || '';
}

// ---------- Global interactions ----------

function bindShell() {
  const accountButton = $('accountButton');
  const menu = $('accountMenu');
  const closeMenu = () => { menu.hidden = true; accountButton.setAttribute('aria-expanded', 'false'); };
  accountButton.addEventListener('click', () => {
    const open = menu.hidden;
    menu.hidden = !open;
    accountButton.setAttribute('aria-expanded', String(open));
    if (open) menu.querySelector('a, button')?.focus();
  });
  document.addEventListener('click', event => {
    if (!menu.hidden && !menu.contains(event.target) && !accountButton.contains(event.target)) closeMenu();
  });
  document.addEventListener('focusin', event => {
    if (!menu.hidden && !menu.contains(event.target) && !accountButton.contains(event.target)) closeMenu();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !menu.hidden) { closeMenu(); accountButton.focus(); }
    if (event.key === 'Escape' && document.querySelector('.player.is-expanded') && !document.querySelector('dialog[open]')) {
      void toggleFullscreen();
      return;
    }
    const typing = document.activeElement?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
    const slash = event.key === '/' && state.route.name !== 'browser';
    if ((slash || ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k')) && !typing && !document.querySelector('dialog[open]')) {
      event.preventDefault();
      openSearch();
    }
    // Browser shortcuts: Ctrl/Cmd+L focuses the address bar, Alt+arrows move
    // through the in-app history, and / jumps to the address bar.
    if (state.route.name !== 'browser' || !$('browserUrl') || document.querySelector('dialog[open]')) return;
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'l') {
      event.preventDefault(); $('browserUrl')?.focus(); $('browserUrl')?.select(); return;
    }
    if (event.altKey && event.key === 'ArrowLeft' && state.browser.index > 0) { event.preventDefault(); browserStep(-1); return; }
    if (event.altKey && event.key === 'ArrowRight' && state.browser.index < state.browser.stack.length - 1) { event.preventDefault(); browserStep(1); return; }
    if (event.key === '/' && !typing && !document.querySelector('dialog[open]')) {
      event.preventDefault(); $('browserUrl')?.focus();
    }
  });
  $('signOutButton').addEventListener('click', () => { closeMenu(); void signOut(); });
  $('globalSearch')?.addEventListener('click', openSearch);
  menu.querySelectorAll('a[data-menu]').forEach(link => link.addEventListener('click', closeMenu));
  // The skip link must move focus, not change the hash: the hash router would
  // otherwise render "#main" as an unknown route and destroy the page.
  document.querySelector('.skip-link')?.addEventListener('click', event => {
    event.preventDefault();
    $('main').focus();
    $('main').scrollIntoView();
  });

  window.addEventListener('hashchange', () => {
    if ($('searchDialog').open) $('searchDialog').close();
    if ($('confirmDialog').open) $('confirmDialog').close('cancel');
    closeMenu();
    route();
    if (!document.querySelector('dialog[open]')) $('main').focus({ preventScroll: true });
  });
  window.addEventListener('online', () => { state.online = true; state.sync.status = 'pending'; updateSyncIndicators(); scheduleSync(200); toast('Back online. Syncing saved changes.'); });
  window.addEventListener('offline', () => { state.online = false; state.sync.status = 'offline'; updateSyncIndicators(); toast('Offline. Changes stay on this device.', { error: true }); });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (state.settings.theme === 'system') applyTheme('system'); });
  matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', () => { if (state.settings.motion === 'system') applyMotion('system'); });

  // One delegated handler for the whole app.
  document.addEventListener('click', event => {
    const target = event.target.closest('[data-action], [data-favorite], [data-collection], [data-admin-tab], [data-admin-quarantine], [data-admin-roles], [data-resolve-report], [data-flag], [data-revoke-session], [data-theme-choice], [data-motion-choice], [data-auth-mode]');
    if (!target) return;
    if (target.dataset.themeChoice) {
      void persistSettings({ theme: target.dataset.themeChoice });
      if (menu.contains(target)) { closeMenu(); accountButton.focus(); }
      return;
    }
    if (target.dataset.motionChoice) { void persistSettings({ motion: target.dataset.motionChoice }); return; }
    if (target.dataset.favorite) { toggleFavorite(target.dataset.favorite); return; }
    if (target.dataset.collection) {
      const { collection } = target.dataset;
      state.library.collection = state.library.collection === collection ? 'all' : collection;
      state.library.limit = 60;
      document.querySelectorAll('[data-collection]').forEach(button => {
        button.setAttribute('aria-pressed', String(button.dataset.collection === state.library.collection));
      });
      renderLibraryResults();
      return;
    }

    if (target.dataset.adminTab) { void loadAdminTab(target.dataset.adminTab); return; }
    if (target.dataset.revokeSession) { void withReauth(() => api(`/api/auth/sessions/${encodeURIComponent(target.dataset.revokeSession)}/revoke`, { method: 'POST' })).then(() => { toast('Session revoked'); loadSessions(); }).catch(error => toast(error.message, { error: true })); return; }
    if (target.dataset.flag) {
      const key = target.dataset.flag; const value = target.getAttribute('aria-checked') !== 'true';
      void api('/api/admin/flags', { method: 'PATCH', body: { [key]: value } }).then(() => { target.setAttribute('aria-checked', String(value)); toast(`${key} ${value ? 'enabled' : 'disabled'}`); }).catch(error => toast(error.message, { error: true }));
      return;
    }
    if (target.dataset.adminQuarantine) {
      const id = target.dataset.adminQuarantine;
      const quarantined = target.dataset.quarantined === 'true';
      void (async () => {
        let body;
        if (quarantined) body = { quarantined: false, reason: '' };
        else {
          const reason = await modalDialog({ title: 'Quarantine entry', body: 'It stays in the catalog with a reason but is hidden from players.', accept: 'Quarantine', danger: true, input: { label: 'Reason', type: 'text' } });
          if (!reason) return;
          body = { quarantined: true, reason };
        }
        await withReauth(() => api(`/api/admin/catalog/${encodeURIComponent(id)}`, { method: 'PATCH', body }));
        toast('Catalog updated');
        await loadAdminTab('catalog');
      })().catch(error => toast(error.message, { error: true }));
      return;
    }
    if (target.dataset.adminRoles) {
      const id = target.dataset.adminRoles; const roles = target.dataset.currentRoles.split(',');
      const next = roles.includes('admin') ? roles.filter(role => role !== 'admin') : [...roles, 'admin'];
      void withReauth(() => api(`/api/admin/users/${encodeURIComponent(id)}/roles`, { method: 'PATCH', body: { roles: next, confirm: id } })).then(() => { toast('Roles updated'); loadAdminTab('users'); }).catch(error => toast(error.message, { error: true }));
      return;
    }
    if (target.dataset.resolveReport) {
      void api(`/api/admin/reports/${encodeURIComponent(target.dataset.resolveReport)}`, { method: 'PATCH', body: { status: 'resolved', resolution: 'Reviewed' } }).then(() => { toast('Report resolved'); loadAdminTab('reports'); }).catch(error => toast(error.message, { error: true }));
      return;
    }
    switch (target.dataset.action) {
      case 'retry-catalog': void retryCatalog(); break;
      case 'reset-library': {
        resetLibraryFilters(state.library.kind);

        renderCurrent();
        $('librarySearch')?.focus();
        break;
      }
      case 'load-more': {
        state.library.limit += 60;
        renderLibraryResults(true);
        break;
      }
      case 'fullscreen': void toggleFullscreen(); break;
      case 'report': void reportGame(); break;
      case 'copy-link': void navigator.clipboard?.writeText(location.href).then(() => toast('Link copied')).catch(() => toast('Could not copy', { error: true })); break;
      case 'start-proxy': startProxyLaunch(); break;
      case 'start-local': startLocalLaunch(); break;
      case 'start-embed': startEmbedLaunch(); break;
      case 'exit-game':
      case 'cancel-launch':
        state.player.launchId = randomId();
        renderCurrent();
        document.querySelector('.launch-actions .button')?.focus();
        break;
      case 'sync-now': void flushSync(); break;
      case 'toggle-history':
        void persistSettings({ historyEnabled: !state.settings.historyEnabled });
        target.setAttribute('aria-checked', String(state.settings.historyEnabled));
        break;
      case 'clear-history': void clearHistory(); break;
      case 'add-passkey': void withReauth(() => registerPasskey()).then(() => refreshAuth()).catch(error => toast(error.message, { error: true })); break;
      case 'change-password': void changePassword(); break;
      case 'link-google': void withReauth(() => api('/api/auth/oidc/google/link', { method: 'POST' })).then(result => { if (result?.redirect) location.href = result.redirect; }).catch(error => toast(error.message, { error: true })); break;
      case 'regen-recovery':
        void withReauth(() => api('/api/auth/recovery-codes', { method: 'POST' })).then(result => {
          state.recoveryCodes = result.recoveryCodes;
          state.intendedRoute = '#settings';
          navigate('#auth');
        }).catch(error => toast(error.message, { error: true }));
        break;
      case 'logout-all': void signOut(true); break;
      case 'signout': void signOut(); break;
      case 'import-legacy': void importLegacy(); break;
      case 'clear-profile': void clearProfileData(); break;
      case 'delete-account': void deleteAccount(); break;
      case 'copy-codes': void navigator.clipboard?.writeText((state.recoveryCodes || []).join('\n')).then(() => toast('Codes copied')).catch(() => toast('Could not copy', { error: true })); break;
      case 'download-codes': downloadText('cove-recovery-codes.txt', (state.recoveryCodes || []).join('\n')); break;
      case 'continue-after-codes': state.recoveryCodes = null; finishAuth(); break;
      case 'create-backup': void api('/api/admin/backup/create', { method: 'POST' }).then(() => { toast('Backup created'); loadAdminTab('backup'); }).catch(error => toast(error.message, { error: true })); break;
      case 'passkey-signin': void loginWithPasskey($('signinEmail')?.value || '').catch(error => authError(error)); break;
    }
  });

  wireSearch(false);
  $('searchDialog').addEventListener('close', () => {
    $('searchInput').value = '';
    $('searchResults').replaceChildren();
    observeCovers();
  });
}

function openSearch() {
  const home = $('homeSearch');
  if (home) {
    home.focus();
    home.select();
    return;
  }
  const dialog = $('searchDialog');
  if (!dialog || dialog.open || (config.hosted && !state.auth.authenticated)) return;
  dialog.showModal();
  $('searchInput').value = '';
  renderSearchResults();
  $('searchInput').focus();
}

function searchElements(inline) {
  return {
    input: $(inline ? 'homeSearch' : 'searchInput'),
    list: $(inline ? 'homeResults' : 'searchResults'),
    empty: $(inline ? 'homeEmpty' : 'searchEmpty'),
    retry: $(inline ? 'homeRetry' : 'searchRetry'),
    popup: inline ? $('homeSuggestions') : $('searchDialog'),
  };
}

function wireSearch(inline) {
  const { input, list, popup } = searchElements(inline);
  const form = input.form;
  const close = () => {
    if (inline) popup.hidden = true;
    else popup.close();
    input.removeAttribute('aria-activedescendant');
    input.setAttribute('aria-expanded', 'false');
  };
  const choose = option => {
    if (!option) return;
    close();
    if (option.hasAttribute('data-browser-draft')) {
      // Hand off the draft in memory. Only the browser form can send it.
      state.browserDraft = input.value.trim();
      navigate('#browser');
    } else {
      navigate(`#play/${encodeURIComponent(option.dataset.id)}`);
    }
  };
  const submit = () => {
    if (inline && popup.hidden) {
      input.focus();
      renderSearchResults(true);
      if (!input.value.trim()) return;
    }
    choose(list.querySelector('[aria-selected="true"]'));
  };
  // Keep focus on the combobox when a pointer selects a suggestion.
  list.addEventListener('mousedown', event => {
    if (event.target.closest('[role="option"]')) event.preventDefault();
  });
  list.addEventListener('click', event => choose(event.target.closest('[role="option"]')));
  form.addEventListener('submit', event => {
    if (event.submitter?.value === 'close') return;
    event.preventDefault();
    submit();
  });
  if (inline) {
    form.addEventListener('focusout', event => {
      if (!form.contains(event.relatedTarget)) close();
    });
    input.addEventListener('focus', () => {
      if (input.value.trim()) renderSearchResults(true);
    });
  }
  input.addEventListener('input', () => {
    if (inline && !input.value.trim()) close();
    else renderSearchResults(inline);
  });
  input.addEventListener('keydown', event => {
    if (event.isComposing) return;
    if (event.key === 'Escape') {
      if (inline && popup.hidden) return;
      event.preventDefault();
      close();
    } else if (event.key === 'Enter') {
      event.preventDefault();
      submit();
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (inline && popup.hidden) {
        renderSearchResults(true);
        return;
      }
      const options = [...list.querySelectorAll('[role="option"]')];
      if (!options.length) return;
      const current = options.findIndex(option => option.getAttribute('aria-selected') === 'true');
      const next = event.key === 'ArrowDown' ? Math.min(options.length - 1, current + 1) : Math.max(0, current - 1);
      options.forEach((option, index) => option.setAttribute('aria-selected', String(index === next)));
      input.setAttribute('aria-activedescendant', options[next].id);
      options[next].scrollIntoView({ block: 'nearest' });
    }
  });
}

function renderSearchResults(inline = false) {
  const { input, list, empty, retry, popup } = searchElements(inline);
  const text = input.value.trim();
  const query = text.toLowerCase();
  const results = state.catalog.items
    .map(item => {
      const name = item.name.toLowerCase();
      const rank = !query ? (state.favorites.has(item.id) ? 0 : item.featured ? 1 : 2)
        : name === query ? 0 : name.startsWith(query) ? 1 : name.includes(query) ? 2
        : `${item.category} ${item.source} ${(item.tags || []).join(' ')}`.toLowerCase().includes(query) ? 3 : Infinity;
      return { item, rank };
    })
    .filter(result => Number.isFinite(result.rank))
    .sort((a, b) => a.rank - b.rank || Number(a.item.kind === 'app') - Number(b.item.kind === 'app'))
    .slice(0, inline ? 5 : 8);
  const rows = results.map(({ item }) => item);
  const prefix = inline ? 'home' : 'search';
  if (inline && config.browserEnabled && config.proxyEnabled && browserTarget(text)) {
    // An exact game or app name wins over a dotted title such as "1v1.LOL".
    const address = /^https?:\/\//i.test(text) || (!/\s/.test(text) && text.includes('.') && results[0]?.rank !== 0);
    if (address) rows.unshift(null);
    else rows.push(null);
  }
  list.innerHTML = rows.map((item, index) => {
    const id = `${prefix}-option-${index}`;
    if (!item) return `<li role="option" id="${id}" data-browser-draft aria-selected="${index === 0}">
      <span class="result-web">${icon('globe')}</span><span class="result-title">Continue in Browser</span>
      <span class="result-source">${state.auth.authenticated ? icon('arrow-right') : 'Sign in'}</span>
    </li>`;
    return `<li role="option" id="${id}" data-id="${esc(item.id)}" aria-selected="${index === 0}">
      ${cover(item, 'result-cover')}<span class="result-title">${esc(item.name)}</span>
      <span class="result-source">${item.kind === 'app' ? 'App' : esc(item.category || 'Game')}</span>
    </li>`;
  }).join('');

  list.scrollTop = 0;
  list.hidden = !rows.length;
  empty.textContent = state.catalog.error ? 'The library could not load.'
    : !state.catalog.loaded ? 'Loading the library' : 'No games or apps match that search.';
  empty.hidden = !state.catalog.error && rows.length > 0;
  retry.hidden = !state.catalog.error;
  input.setAttribute('aria-expanded', String(rows.length > 0));
  if (rows.length) input.setAttribute('aria-activedescendant', `${prefix}-option-0`);
  else input.removeAttribute('aria-activedescendant');
  if (inline) popup.hidden = false;
  observeCovers();
}

async function refreshAuth() {
  await loadAuth();
  renderCurrent();
}

async function clearHistory() {
  const confirmed = await modalDialog({ title: 'Clear browser history', body: 'This removes saved browser history from your profile. It cannot be undone.', accept: 'Clear', danger: true });
  if (!confirmed) return;
  queueChange(META.history, []);
  toast('Browser history cleared');
  renderCurrent();
}

async function changePassword() {
  const currentPassword = state.auth.account?.hasPassword ? await modalDialog({ title: 'Change password', body: 'Enter your current password.', accept: 'Continue', input: { type: 'password', autocomplete: 'current-password', label: 'Current password' } }) : '';
  if (currentPassword === null) return;
  const newPassword = await modalDialog({ title: 'New password', body: 'At least 10 characters. Other sessions will be signed out.', accept: 'Update password', input: { type: 'password', autocomplete: 'new-password', label: 'New password' } });
  if (!newPassword) return;
  try {
    if (currentPassword) await api('/api/auth/reauth', { method: 'POST', body: { password: currentPassword } });
    const result = await api('/api/auth/password', { method: 'POST', body: { currentPassword, newPassword } });
    state.auth.csrf = result.csrf;
    toast('Password updated');
    renderCurrent();
  } catch (error) { toast(error.message, { error: true }); }
}

async function importLegacy() {
  const key = await modalDialog({ title: 'Import a 5.x profile', body: 'Enter the recovery key (profile UUID) from Aether 5.x. Nothing is deleted; saves are copied and conflicts keep your current value.', accept: 'Preview import', input: { label: 'Recovery key', type: 'text' } });
  if (!key) return;
  try {
    const preview = await api('/api/profile/import', { method: 'POST', body: { recoveryKey: key.trim(), dryRun: true } });
    const confirmed = await modalDialog({ title: 'Preview', body: `${preview.saveCount} saves (${(preview.bytes / 1024).toFixed(1)} KB) from ${preview.profileId}. Checksum ${preview.checksum}. Copy them into this profile?`, accept: 'Import' });
    if (!confirmed) return;
    const result = await api('/api/profile/import', { method: 'POST', body: { recoveryKey: key.trim() } });
    toast(`Imported ${result.imported} saves (${result.skipped} already present)`);
    await loadProfile();
    renderCurrent();
  } catch (error) { toast(error.message, { error: true }); }
}

async function clearProfileData() {
  const password = await promptPassword('Clear profile data', 'This deletes favorites, recents, settings and saves in your profile. Export first if you need a copy.');
  if (!password) return;
  try {
    await api('/api/auth/reauth', { method: 'POST', body: { password } });
    const confirmed = await modalDialog({ title: 'Are you sure?', body: 'Type CLEAR to remove all profile saves.', accept: 'Clear', danger: true, input: { label: 'Type CLEAR', type: 'text' } });
    if (confirmed !== 'CLEAR') return;
    await api('/api/profile', { method: 'DELETE', body: { confirm: 'CLEAR' } });
    state.profile = { saves: {}, saveMeta: {} };
    setFavorites([]); state.recents = [];
    toast('Profile data cleared');
    renderCurrent();
  } catch (error) { toast(error.message, { error: true }); }
}

async function deleteAccount() {
  const password = await promptPassword('Delete account', 'This removes your account and profile from this Cove instance.');
  if (!password) return;
  try {
    await api('/api/auth/reauth', { method: 'POST', body: { password } });
    const confirmed = await modalDialog({ title: 'Delete this account?', body: 'Type DELETE to confirm. Export your data first if you may want it later.', accept: 'Delete account', danger: true, input: { label: 'Type DELETE', type: 'text' } });
    if (confirmed !== 'DELETE') return;
    await api('/api/auth/account', { method: 'DELETE', body: { confirm: 'DELETE' } });
    removeLocal(proxyKey());
    resetAccount();
    toast('Account deleted');
    navigate('#auth');
  } catch (error) { toast(error.message, { error: true }); }
}

async function reportGame() {
  const details = await modalDialog({ title: 'Report a problem', body: 'It goes to the administrator with the game id. No browsing history or personal data is attached.', accept: 'Send report', input: { label: 'What went wrong?', type: 'text' } });
  if (details === null) return;
  try {
    await api('/api/reports', { method: 'POST', body: { gameId: state.player.id, reason: 'broken', details } });
    toast('Report sent. Thank you.');
  } catch (error) { toast(error.message, { error: true }); }
}

function downloadText(filename, text) {
  const blob = new Blob([text], { type: 'text/plain' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

// ---------- Boot ----------

async function boot() {
  bindShell();
  if (!config.browserEnabled || !config.proxyEnabled) {
    document.querySelectorAll('[data-nav="browser"]').forEach(node => { node.hidden = true; });
  }
  migrateLegacyLocal();
  mergeSettings(local('aether6_settings', {}));
  // The start page and account controls don't depend on the full catalog.
  const catalog = loadCatalog();
  await loadAuth();
  await loadProfile();
  renderAccountChrome();
  updateSyncIndicators();
  route();
  if ($('searchDialog').open) renderSearchResults();
  if (!state.catalog.loaded && !state.catalog.error) {
    await catalog;
    refreshCatalogViews();
  }
}

void boot();

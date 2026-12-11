/* Aether 6.0 client. Vanilla ES module, no build step, no third-party runtime. */

import { soundboardView, wireSoundboard, stopAllSounds } from './soundboard.js?v=6.0.0-20261211';

const config = window.AETHER_CONFIG || { version: 'dev', deployment: 'local', hosted: false, proxyEnabled: false };
const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]));
const icon = (name, className = 'icon') => `<svg class="${className}" aria-hidden="true"><use href="#i-${name}"/></svg>`;
const reducedMotion = () => document.documentElement.dataset.motion === 'reduced' ||
  (document.documentElement.dataset.motion !== 'full' && matchMedia('(prefers-reduced-motion: reduce)').matches);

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
  settings: { theme: 'system', motion: 'system', historyEnabled: false },
  favorites: new Set(),
  recents: [],
  route: { name: 'home', param: null, query: new URLSearchParams() },
  library: { query: '', category: 'all', sort: 'name', favorites: false, kind: 'game', limit: 60 },
  player: { id: null, launchId: null, engine: null, transport: 'libcurl', loading: null },
  browser: { engine: 'uv', transport: 'libcurl', input: '', target: '', active: null, stack: [], index: -1 },
  sync: { inFlight: false, timer: null, status: navigator.onLine ? 'idle' : 'offline' },
  online: navigator.onLine,
  clientId: local('aether6_client', null) || (() => { const id = randomId(); store('aether6_client', id); return id; })(),
  recoveryCodes: null,
  intendedRoute: null,
  admin: { tab: 'overview', data: {} },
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

function monogram(item) {
  const words = String(item.name || '?').trim().split(/\s+/);
  return (words[0]?.[0] || '?') + (words[1]?.[0] || '');
}

function artworkSrc(item) {
  const logo = typeof item.logo === 'string' ? item.logo : '';
  if (item.artwork?.status === 'remote') {
    try { const url = new URL(logo); if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) return ''; url.hash = ''; return `/api/artwork?url=${encodeURIComponent(url.href)}`; } catch { return ''; }
  }
  // Original Aether cover artwork is served straight from the app bundle.
  if (item.artwork?.status === 'local' && /^\/assets\/catalog\/[a-z0-9][a-z0-9._-]*\.svg$/i.test(logo)) return logo;
  return '';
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
  store('aether6_theme', preference);
  const dark = matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = preference === 'system' ? (dark ? 'dark' : 'light') : preference;
  document.documentElement.dataset.themePreference = preference;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content',
    document.documentElement.dataset.theme === 'light' ? '#f5f5f2' : document.documentElement.dataset.theme === 'oled' ? '#000000' : '#0e0e0f');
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
  store('aether6_settings', state.settings);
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
  const pending = readPending();
  const keys = Object.keys(pending);
  if (!keys.length) { state.sync.status = 'synced'; updateSyncIndicators(); return; }
  state.sync.inFlight = true;
  state.sync.status = 'syncing';
  updateSyncIndicators();
  try {
    const result = await api('/api/profile/sync', { method: 'POST', body: { changes: pending, clientId: state.clientId } });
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
    state.sync.status = error.status === 0 || !state.online ? 'offline' : 'error';
    if (error.status === 401) {
      state.auth.authenticated = false; state.auth.account = null; state.auth.csrf = null;
      renderCurrent();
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
  const badge = document.querySelector('[data-sync-badge]');
  if (badge) badge.textContent = state.sync.status === 'offline' ? 'Offline' : Object.keys(readPending()).length ? 'Pending sync' : 'Synced';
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
  const shelf = $('homeFavorites');
  if (shelf) {
    const hadFocus = shelf.contains(document.activeElement);
    shelf.innerHTML = homeShelf(homeFavorites(), 'Star a game to keep it close', 'Your favorites will appear here.');
    if (hadFocus) $('favoritesTitle').focus();
  }
  queueChange(META.favorites, list);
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
    return ['http:', 'https:'].includes(url.protocol) ? url : null;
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
  return viewer.pathname + viewer.search;
}

function openBrowser(target, { engine = state.browser.engine, push = true } = {}) {
  const href = target.href;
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
  if (!state.auth.authenticated) {
    state.guest = local('aether6_guest', { saves: {}, saveMeta: {} });
    state.guest.saves ||= {};
    state.guest.saveMeta ||= {};
    setFavorites(profileMeta(META.favorites, local('aether6_favorites', [])));
    state.recents = profileMeta(META.recents, local('aether6_recents', []));
    mergeSettings(profileMeta(META.settings, local('aether6_settings', {})));
    normalizeLegacyMeta();
    return;
  }
  const cached = local(cacheKey(), null);
  try {
    const data = await api('/api/profile');
    state.profile = { saves: data.profile.saves || {}, saveMeta: data.profile.saveMeta || {}, uuid: data.profile.uuid, updated: data.profile.updated };
    cacheProfile();
  } catch (error) {
    if (cached) { state.profile = { saves: cached.saves || {}, saveMeta: cached.saveMeta || {} }; toast('Showing your cached profile until Aether reconnects.', { error: true }); }
    else toast(error.message, { error: true });
  }
  setFavorites(profileMeta(META.favorites, state.auth.authenticated ? [] : local('aether6_favorites', [])));
  state.recents = profileMeta(META.recents, state.auth.authenticated ? [] : local('aether6_recents', []));
  mergeSettings(profileMeta(META.settings, local('aether6_settings', {})));
  normalizeLegacyMeta();
  // Replay any changes made on this device while offline.
  if (Object.keys(readPending()).length) scheduleSync(50);
}

async function signOut() {
  try { await api('/api/auth/logout', { method: 'POST' }); } catch {}
  state.auth = { authenticated: false, account: null, csrf: null, providers: state.auth.providers, reauthRequired: false };
  state.profile = { saves: {}, saveMeta: {} };
  state.favorites = new Set(); state.recents = [];
  state.settings = { theme: 'system', motion: 'system', historyEnabled: false };
  renderAccountChrome();
  navigate('#auth');
}

function renderAccountChrome() {
  const account = state.auth.account;
  const label = account ? account.email.split('@')[0] : 'Sign in';
  $('accountLabel').textContent = label;
  $('accountButton').setAttribute('aria-label', account ? `Account menu, signed in as ${account.email}` : 'Account menu, signed out');
  $('accountAvatar').dataset.initial = account ? initials(account.email) : 'A';
  $('signOutButton').hidden = !account;
  $('signInButton').hidden = Boolean(account);
  document.querySelector('[data-menu="admin"]').hidden = !account?.roles?.includes('admin');
  const head = $('accountMenuHead');
  head.innerHTML = account
    ? `<strong>${esc(account.email)}</strong><span>${account.roles.includes('admin') ? 'Administrator · ' : ''}${account.emailVerified ? 'Verified email' : 'Email not verified'}</span>`
    : `<strong>Not signed in</strong><span>Local browsing as a guest</span>`;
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
  const intended = state.intendedRoute;
  state.intendedRoute = null;
  if (keepAuthView) renderCurrent();
  else navigate(intended || '#home');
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
  try {
    const data = await api('/api/games', { csrf: false });
    state.catalog.items = data.games || [];
    state.catalog.summary = data.summary;
    state.catalog.byId = new Map(state.catalog.items.map(item => [item.id, item]));
    state.catalog.loaded = true;
    state.catalog.error = null;
  } catch (error) {
    state.catalog.error = error.message;
  }
}

function itemById(id) { return state.catalog.byId.get(id) || null; }

function resetLibraryFilters(query = '') {
  Object.assign(state.library, { query, category: 'all', favorites: false, kind: 'game', limit: 60 });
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
  const { query, category, sort, favorites, kind } = state.library;
  const needle = query.trim().toLowerCase();
  let items = state.catalog.items.filter(item => {
    if (kind === 'game' && item.kind !== 'game') return false;
    if (kind === 'app' && item.kind !== 'app') return false;
    if (category !== 'all' && item.category !== category) return false;
    if (favorites && !state.favorites.has(item.id)) return false;
    if (!needle) return true;
    return `${item.name} ${item.category} ${item.source} ${(item.tags || []).join(' ')} ${item.description}`.toLowerCase().includes(needle);
  });
  const collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true });
  items = items.slice().sort((a, b) => {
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
  const [name, param] = path.split('/');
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
  const routeKey = `${name}/${param || ''}`;
  state.lastRenderKey = routeKey;
  if (!(name === 'tools' && state.route.param === 'soundboard')) stopAllSounds();
  document.querySelectorAll('[data-nav]').forEach(link => {
    const target = link.dataset.nav;
    const active = target === name || (target === 'games' && name === 'play') || (target === 'profile' && ['settings'].includes(name));
    if (active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });

  if (config.hosted && !state.auth.authenticated && name !== 'auth') {
    state.intendedRoute = location.hash;
    main.innerHTML = authView({ mode: 'signin' });
    wireAuth();
    return;
  }

  let html = '';
  switch (name) {
    case 'home': html = homeView(); break;
    case 'games': html = gamesView(); break;
    case 'play': html = playerView(param); break;
    case 'browser': html = browserView(); break;
    case 'tools': html = param === 'soundboard' ? soundboardView() : toolsView(); break;
    case 'profile': html = profileView(); break;
    case 'settings': html = settingsView(query); break
    case 'auth': html = authView({ mode: query.get('mode') || 'signin', error: query.get('error') || '' }); break;
    case 'admin': html = adminView(); break;
    default: html = notFoundView(); break;
  }
  main.innerHTML = `<div class="view-enter">${html}</div>`;
  wireView(name);
  window.scrollTo({ top: 0, behavior: 'instant' });
}

// ---------- Shared UI pieces ----------

function orbitFigure(extraClass = '') {
  return `<svg class="orbit-figure ${extraClass}" viewBox="0 0 440 440" role="img" aria-label="An orbital diagram: three rings around a center point">
    <g class="orbit-spin">
      <circle class="orbit-ring faint" cx="220" cy="220" r="196"/>
      <circle class="orbit-dot" cx="220" cy="24" r="2.4"/>
    </g>
    <g class="orbit-spin-reverse">
      <circle class="orbit-ring" cx="220" cy="220" r="150" stroke-dasharray="1 5"/>
      <circle class="orbit-dot" cx="370" cy="220" r="1.8"/>
    </g>
    <g class="orbit-drift">
      <circle class="orbit-ring" cx="220" cy="220" r="98"/>
      <ellipse class="orbit-ring faint" cx="220" cy="220" rx="98" ry="34" transform="rotate(-24 220 220)"/>
      <ellipse class="orbit-ring faint" cx="220" cy="220" rx="98" ry="34" transform="rotate(56 220 220)"/>
      <circle class="orbit-node" cx="220" cy="122" r="3"/>
      <circle class="orbit-node" cx="305" cy="255" r="2"/>
      <circle class="orbit-node" cx="146" cy="262" r="2"/>
      <circle class="orbit-dot" cx="220" cy="220" r="3.2"/>
    </g>
    <line class="orbit-axis" x1="24" y1="220" x2="416" y2="220"/>
    <line class="orbit-axis" x1="220" y1="24" x2="220" y2="416"/>
    <text class="orbit-label" x="220" y="430" text-anchor="middle">AETHER · 6.0</text>
  </svg>`;
}

function availabilityLabel(item) {
  switch (item.availability) {
    case 'direct-embed-unverified': return 'Direct';
    case 'link-only': return 'External';
    case 'proxy': return 'Proxy';
    case 'archived': return 'Archived';
    case 'local': return 'Local';
    default: return 'Unavailable';
  }
}

function availabilityCounts(counts) {
  const labels = { proxy: 'playable', local: 'local copy', quarantined: 'quarantined', 'link-only': 'external', 'direct-embed-unverified': 'direct' };
  return Object.entries(counts || {}).map(([key, count]) => `${count} ${labels[key] || key}`).join(' · ') || 'Empty';
}

function gameCard(item) {
  const art = artworkSrc(item);
  const favorite = state.favorites.has(item.id);
  return `<article class="game-card" data-card="${esc(item.id)}">
    <a class="game-cover" href="#play/${encodeURIComponent(item.id)}" aria-label="Open ${esc(item.name)}. ${esc(availabilityLabel(item))}">
      <span class="game-mono" aria-hidden="true" data-mono="${esc(monogram(item))}"></span>
      ${art ? `<img data-art src="${esc(art)}" alt="" loading="lazy" decoding="async">` : ''}
      <span class="game-availability"><span class="status-dot"></span>${availabilityLabel(item)}</span>
    </a>
    <button class="game-favorite" type="button" data-favorite="${esc(item.id)}" aria-pressed="${favorite}" aria-label="Favorite ${esc(item.name)}">${icon('star')}</button>
    <div class="game-meta">
      <h3><a href="#play/${encodeURIComponent(item.id)}">${esc(item.name)}</a></h3>
      <p>${esc(item.category || 'Game')}<span aria-hidden="true">·</span>${esc(item.source || '')}</p>
    </div>
  </article>`;
}

function emptyState(title, body, action = '') {
  return `<div class="empty-state">${icon('games')}<h3>${esc(title)}</h3><p>${esc(body)}</p>${action}</div>`;
}

// ---------- Views ----------

function homeFavorites() {
  return [...state.favorites].map(itemById).filter(Boolean).slice(0, 8);
}

function homeShelf(items, title, description) {
  return items.length
    ? `<div class="home-rail">${items.map(gameCard).join('')}</div>`
    : `<div class="home-shelf-empty"><strong>${esc(title)}</strong><p>${esc(description)}</p></div>`;
}

function homeFeatured() {
  const candidates = state.catalog.items.filter(item => item.kind === 'game' && item.featured &&
    item.category !== 'Portal' && ['local', 'proxy', 'direct-embed-unverified'].includes(item.availability));
  const categories = new Set();
  const picks = [];
  // Keep the shelf varied, and prefer actual cover images over monograms.
  for (const item of [...candidates.filter(item => artworkSrc(item)?.startsWith('/api/')), ...candidates]) {
    if (categories.has(item.category)) continue;
    categories.add(item.category);
    picks.push(item);
    if (picks.length === 4) break;
  }
  return picks;
}

function homeNavLink(href, glyph, label, current = false) {
  return `<a href="${href}"${current ? ' aria-current="page"' : ''}>${icon(glyph)}<span>${label}</span></a>`;
}

function homeShortcut(href, glyph, label) {
  return `<li><a href="${href}"><span class="home-shortcut-icon">${icon(glyph)}</span><span>${label}</span></a></li>`;
}

function homeView() {
  const recents = (state.recents || []).map(entry => itemById(entry.id)).filter(Boolean).slice(0, 8);
  const featured = homeFeatured();
  const gameCount = state.catalog.items.filter(item => item.kind === 'game').length;
  return `<div class="home-page">
    <nav class="home-sidebar" aria-label="Arcade navigation">
      <div class="home-sidebar-group">
        <p>Workspace</p>
        ${homeNavLink('#home', 'home', 'Home', true)}
      </div>
      <div class="home-sidebar-group">
        <p>Explore</p>
        ${homeNavLink('#games', 'games', 'Games')}
        ${config.browserEnabled ? homeNavLink('#browser', 'globe', 'Browser') : ''}
        ${homeNavLink('#tools/soundboard', 'audio', 'Soundboard')}
      </div>
      <div class="home-sidebar-group home-sidebar-account">
        ${homeNavLink('#profile', 'user', 'Profile')}
        ${homeNavLink('#settings', 'settings', 'Settings')}
      </div>
    </nav>
    <div class="home-main">
      <section class="home-hero" aria-labelledby="homeTitle">
        <div class="home-hero-copy">
          <svg class="home-hero-mark" viewBox="0 0 32 32" aria-hidden="true"><use href="#i-orbit"/></svg>
          <h1 id="homeTitle">Aether</h1>
          <p class="home-hero-lede">Your browser arcade</p>
          <form class="home-search" role="search" aria-label="Game library" data-home-search>
            ${icon('search')}
            <label for="homeSearch" class="visually-hidden">Search games</label>
            <input id="homeSearch" type="search" placeholder="Search games" autocomplete="off" required>
            <button type="submit" aria-label="Submit game search">${icon('arrow-right')}</button>
          </form>
          <nav class="home-shortcuts" aria-label="Quick links">
            <ul>
              ${homeShortcut('#games', 'games', 'Games')}
              ${config.browserEnabled ? homeShortcut('#browser', 'globe', 'Browser') : ''}
              ${homeShortcut('#tools/soundboard', 'audio', 'Soundboard')}
              ${homeShortcut('#profile', 'user', 'Profile')}
              ${homeShortcut('#settings', 'settings', 'Settings')}
            </ul>
          </nav>
        </div>
        ${gameCount ? `<p class="home-hero-count">${gameCount.toLocaleString()} games in the library</p>` : ''}
      </section>
      ${featured.length ? `<section class="home-section" aria-labelledby="featuredTitle">
        <div class="home-section-head">
          <h2 id="featuredTitle">Featured games</h2>
          <a class="home-link" href="#games">All games ${icon('arrow-right')}</a>
        </div>
        <div class="home-featured">${featured.map(gameCard).join('')}</div>
      </section>` : ''}
      <section class="home-section" aria-labelledby="continueTitle">
        <div class="home-section-head"><h2 id="continueTitle">Continue playing</h2></div>
        ${homeShelf(recents, 'No recent games yet', 'Games you open will appear here.')}
      </section>
      <section class="home-section" aria-labelledby="favoritesTitle">
        <div class="home-section-head"><h2 id="favoritesTitle" tabindex="-1">Favorites</h2></div>
        <div id="homeFavorites">${homeShelf(homeFavorites(), 'Star a game to keep it close', 'Your favorites will appear here.')}</div>
      </section>
    </div>
  </div>`;
}

function gamesView() {
  if (!state.catalog.loaded && !state.catalog.error) {
    return `<div class="page"><div class="loading-page"><span class="spinner"></span>Loading the library</div></div>`;
  }
  if (state.catalog.error) {
    return `<div class="page">${emptyState('The library could not load', state.catalog.error, '<button class="button ghost" data-action="retry-catalog">Try again</button>')}</div>`;
  }
  const items = filteredItems();
  const shown = items.slice(0, state.library.limit);
  const cats = categories().slice(0, 14);
  const active = state.library;
  const playableGames = state.catalog.items.filter(item => item.kind === 'game').length;
  const playableApps = state.catalog.items.filter(item => item.kind === 'app').length;
  return `<div class="page">
    <header class="page-head">
      <div>
        <p class="eyebrow">Library</p>
        <h1>Games</h1>
        <p class="page-lede">${playableGames} games and ${playableApps} apps, playable in the Aether Browser with a link back to each source.</p>
      </div>
      <div class="row">
        <a class="button ghost small" href="#browser">${icon('globe')} Browser</a>
        ${state.auth.authenticated ? `<span class="badge" data-sync-badge>Synced</span>` : `<a class="button ghost small" href="#auth">Sign in to sync</a>`}
      </div>
    </header>
    <div class="library-toolbar">
      <form class="search-field compact" role="search" data-library-search>
        ${icon('search')}
        <input id="librarySearch" type="search" placeholder="Search games" aria-label="Search games" value="${esc(active.query)}" autocomplete="off">
      </form>
      <div class="chip-row" role="group" aria-label="Categories">
        <button class="chip" data-category="all" aria-pressed="${active.category === 'all'}">All</button>
        ${cats.map(([category, count]) => `<button class="chip" data-category="${esc(category)}" aria-pressed="${active.category === category}">${esc(category)} <span class="muted">${count}</span></button>`).join('')}
      </div>
      <div class="toolbar-spacer"></div>
      <button class="chip" data-favorites-filter aria-pressed="${active.favorites}">${icon('star')} Favorites</button>
      <button class="chip" data-kind="app" aria-pressed="${active.kind === 'app'}">Apps</button>
      <label class="visually-hidden" for="sortSelect">Sort games</label>
      <select class="select" id="sortSelect" style="width:auto;height:30px;font-size:var(--text-sm)">
        <option value="name" ${active.sort === 'name' ? 'selected' : ''}>A to Z</option>
        <option value="category" ${active.sort === 'category' ? 'selected' : ''}>By category</option>
        <option value="source" ${active.sort === 'source' ? 'selected' : ''}>By source</option>
      </select>
    </div>
    <p class="toolbar-count" role="status">${items.length} ${active.kind === 'app' ? 'apps' : 'games'}${active.query ? ` matching “${esc(active.query)}”` : ''}</p>
    ${items.length ? `<h2 class="visually-hidden">All games</h2><div class="game-grid" style="margin-top:var(--space-4)">${shown.map(item => gameCard(item)).join('')}</div>` : emptyState('Nothing matches', 'Try a different search or clear the filters.', '<button class="button ghost" data-action="reset-library">Reset filters</button>')}
    ${items.length > shown.length ? `<div class="load-more-row"><button class="button ghost" data-action="load-more">Load more (${items.length - shown.length})</button></div>` : ''}
  </div>`;
}

function playerView(id) {
  const item = id ? itemById(id) : null;
  if (!item) {
    return `<div class="page">${emptyState('This game is not available', 'It may have been archived or removed from the library.', '<a class="button ghost" href="#games">Back to games</a>')}</div>`;
  }
  if (!state.player.id || state.player.id !== item.id) {
    state.player.id = item.id;
    state.player.launchId = randomId();
    state.player.engine = item.launch === 'rammer' ? 'rammer' : 'uv';
    state.player.loading = null;
    addRecent(item.id);
    if (state.auth.authenticated) void api('/api/events/launch', { method: 'POST', body: { gameId: item.id } }).catch(() => {});
  }
  const favorite = state.favorites.has(item.id);
  const title = `<div class="player-title"><h1>${esc(item.name)}</h1><span>${esc(item.category || 'Game')} · ${availabilityLabel(item)}</span></div>`;
  const bar = `<header class="player-bar">
    <a class="icon-button" href="#games" aria-label="Back to games">${icon('back')}</a>
    ${title}
    <div class="player-actions">
      <button class="icon-button" type="button" data-favorite="${esc(item.id)}" aria-pressed="${favorite}" aria-label="Favorite ${esc(item.name)}">${icon('star')}</button>
      <button class="icon-button" type="button" data-action="fullscreen" aria-label="Fullscreen">${icon('expand')}</button>
      <button class="icon-button" type="button" data-action="report" aria-label="Report a problem with ${esc(item.name)}">${icon('flag')}</button>
    </div>
  </header>`;

  // Landing on a game page never embeds or proxies a third-party page on its own;
  // the visitor chooses Play or the original site.
  const stage = launchPanel(item, { engines: Boolean(item.canProxy), embed: Boolean(item.canEmbed), local: Boolean(item.canLocal) });
  return `<div class="player">${bar}<div class="player-stage" id="playerStage">${stage}</div></div>`;
}

function launchPanel(item, { engines = false, embed = false, local = false } = {}) {
  const external = item.directLink || (item.url && /^https?:/i.test(item.url) ? item.url : null);
  const engine = state.player.engine || (item.launch === 'rammer' ? 'rammer' : 'uv');
  const art = artworkSrc(item);
  return `<div class="launch-panel">
    <div class="launch-mono" aria-hidden="true"><span class="art-mono">${esc(monogram(item))}</span>${art ? `<img data-art src="${esc(art)}" alt="" loading="lazy" decoding="async">` : ''}</div>
    <h2>${esc(item.name)}</h2>
    <p class="launch-desc">${esc(item.description || 'A game from the open web.')}</p>
    <p class="launch-note">${local
      ? 'A local copy runs on this Aether server. No proxy and no publisher page needed.'
      : engines ? 'Runs in the Aether Browser. Loading depends on the publisher; some sites refuse to be proxied.'
      : 'Opens on the original publisher site.'}</p>
    ${engines ? `<div class="route-picker" role="group" aria-label="Browser engine">
      <button class="chip" type="button" data-engine="uv" aria-pressed="${engine === 'uv'}">Ultraviolet</button>
      <button class="chip" type="button" data-engine="scramjet" aria-pressed="${engine === 'scramjet'}">Scramjet</button>
      <button class="chip" type="button" data-engine="rammer" aria-pressed="${engine === 'rammer'}">Rammerhead</button>
      <button class="chip" type="button" data-engine="fern" aria-pressed="${engine === 'fern'}">Fern</button>
      <button class="chip" type="button" data-engine="wisp" aria-pressed="${engine === 'wisp'}">Wisp</button>
      <button class="chip" type="button" data-engine="bare" aria-pressed="${engine === 'bare'}">Bare</button>
    </div>` : ''}
    <div class="launch-actions">
      ${local ? `<button class="button" type="button" data-action="start-local">${icon('play')} Play local copy</button>`
        : engines ? `<button class="button" type="button" data-action="start-proxy">${icon('play')} Play</button>`
        : embed ? `<button class="button" type="button" data-action="start-embed">${icon('play')} Play</button>` : ''}
      ${local && engines ? `<button class="button ghost" type="button" data-action="start-proxy">${icon('globe')} Use the proxy instead</button>` : ''}
      ${external ? `<a class="button ${local || engines || embed ? 'ghost' : ''}" href="${esc(external)}" target="_blank" rel="noopener noreferrer">${icon('external')} Open source site</a>` : ''}
      <button class="button quiet" type="button" data-action="copy-link">${icon('copy')} Copy link</button>
    </div>
  </div>`;
}

function toolsView() {
  return `<div class="page page-narrow">
    <p class="eyebrow">Tools</p>
    <h1 class="page-title">Small utilities</h1>
    <p class="page-lede">Local-first extras that do not need the network.</p>
    <div class="tools-grid">
      <a class="tool-card" href="#tools/soundboard">
        <span class="tool-icon" aria-hidden="true"><svg viewBox="0 0 48 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><path d="M1 8h4l2-5 3 10 3-8 3 6 2-3h5l2-4 3 8 2-4h13"/></svg></span>
        <span class="tool-body">
          <span class="tool-name">Meme Soundboard</span>
          <span class="tool-desc">Fourteen comic effects, category filters and a hard voice cap.</span>
        </span>
        <span class="tool-open">Open</span>
      </a>
    </div>
  </div>`;
}

function browserView() {
  if (!config.browserEnabled) {
    return `<div class="page">${emptyState('The browser is disabled', 'An administrator turned off the Aether Browser on this instance.', '<a class="button ghost" href="#games">Browse games</a>')}</div>`;
  }
  if (!config.proxyEnabled) {
    return `<div class="page">${emptyState('The browser is unavailable', 'This build does not include the browser proxy. Games and publisher links still open normally.', '<a class="button ghost" href="#games">Browse games</a>')}</div>`;
  }
  const recent = (Array.isArray(profileMeta(META.history, [])) ? profileMeta(META.history, []) : [])
    .filter(entry => entry && typeof entry.url === 'string')
    .slice(0, 6);
  const canBack = state.browser.index > 0;
  const canForward = state.browser.index >= 0 && state.browser.index < state.browser.stack.length - 1;
  const engines = [
    ['uv', 'Ultraviolet'],
    ['scramjet', 'Scramjet'],
    ['rammer', 'Rammerhead'],
    ['fern', 'Fern'],
    ['wisp', 'Wisp'],
    ['bare', 'Bare'],
  ];
  const start = `<div class="browser-start">
    <p class="eyebrow">Browser</p>
    <h1>Every site, one window</h1>
    <p>Enter an address or a search. Pages open through Aether's proxy in a separate session, and the original site stays one click away.</p>
    ${recent.length ? `<div class="browser-recents" aria-label="Recent pages">
      ${recent.map(entry => `<button class="browser-recent" type="button" data-browser-open="${esc(entry.url)}">
        ${icon('globe')}
        <span class="browser-recent-title">${esc(entry.title || hostName(entry.url))}</span>
        <span class="browser-recent-host">${esc(hostName(entry.url))}</span>
      </button>`).join('')}
    </div>` : ''}
    <p class="browser-note">Respect each site's terms. Aether does not solve CAPTCHAs or evade rate limits.</p>
  </div>`;
  return `<div class="browser-page">
    ${state.browser.active ? '<h1 class="visually-hidden">Aether Browser</h1>' : ''}
    <form class="browser-toolbar" id="browserForm">
      <div class="browser-nav">
        <button class="icon-button" type="button" data-browser-nav="back" aria-label="Back" ${canBack ? '' : 'disabled'}>${icon('back')}</button>
        <button class="icon-button" type="button" data-browser-nav="forward" aria-label="Forward" ${canForward ? '' : 'disabled'}>${icon('forward')}</button>
        <button class="icon-button" type="button" data-browser-nav="reload" aria-label="Reload page" ${state.browser.active ? '' : 'disabled'}>${icon('refresh')}</button>
        <button class="icon-button" type="button" data-browser-nav="home" aria-label="Start page">${icon('home')}</button>
      </div>
      <div class="browser-address">
        ${icon('globe')}
        <input id="browserUrl" type="text" inputmode="url" autocomplete="off" spellcheck="false" placeholder="Search or enter address" aria-label="Address or search" value="${esc(state.browser.input)}">
        <button class="browser-submit" type="submit" aria-label="Open address">${icon('forward')}</button>
      </div>
      <div class="browser-actions">
        <label class="visually-hidden" for="browserEngine">Browser engine</label>
        <select class="select browser-engine" id="browserEngine">
          ${engines.map(([value, label]) => `<option value="${value}" ${state.browser.engine === value ? 'selected' : ''}>${label}</option>`).join('')}
        </select>
        ${state.browser.engine === 'scramjet' ? `<label class="visually-hidden" for="browserTransport">Scramjet transport</label>
        <select class="select browser-transport" id="browserTransport">
          <option value="libcurl" ${state.browser.transport === 'libcurl' ? 'selected' : ''}>Libcurl</option>
          <option value="epoxy" ${state.browser.transport === 'epoxy' ? 'selected' : ''}>Epoxy v3</option>
          <option value="wisp" ${state.browser.transport === 'wisp' ? 'selected' : ''}>Wisp</option>
        </select>` : ''}
        <button class="icon-button" type="button" data-browser-nav="external" aria-label="Open the original site" ${state.browser.target ? '' : 'disabled'}>${icon('external')}</button>
      </div>
    </form>
    <div class="browser-view" id="browserView">
      ${state.browser.active
        ? `<iframe id="browserFrame" title="Browser session" src="${esc(state.browser.active)}" allow="fullscreen; autoplay; gamepad; clipboard-read; clipboard-write" allowfullscreen></iframe>`
        : start}
    </div>
  </div>`;
}

function profileView() {
  if (!state.auth.authenticated) {
    return `<div class="page page-narrow"><p class="eyebrow">Profile</p><h1 style="font-size:var(--text-3xl);letter-spacing:var(--tracking-display)">Your progress, everywhere</h1><p class="page-lede">Sign in to keep favorites, recents, settings and supported game saves in sync across devices.</p><div class="row" style="margin-top:var(--space-6)"><a class="button" href="#auth">Sign in</a><a class="button ghost" href="#auth?mode=register">Create an account</a></div></div>`;
  }
  const account = state.auth.account;
  const favoritesCount = state.favorites.size;
  const recentsCount = (state.recents || []).length;
  const history = profileMeta(META.history, []);
  const pending = Object.keys(readPending()).length;
  return `<div class="page page-narrow">
    <p class="eyebrow">Profile</p>
    <div class="identity-row" style="margin-bottom:var(--space-8)">
      <div class="avatar-large" aria-hidden="true">${esc(initials(account.email))}</div>
      <div><h1>${esc(account.email)}</h1><p>${account.roles.includes('admin') ? 'Administrator' : 'Member'} · joined ${esc(String(account.createdAt || '').slice(0, 10))}</p></div>
    </div>
    <div class="stack">
      <section class="panel" aria-labelledby="syncTitle">
        <div class="panel-head"><div><h2 id="syncTitle">Sync</h2><p>Profile changes are written per key with the newest timestamp winning.</p></div><span class="badge" data-sync-badge>Synced</span></div>
        <dl class="key-value">
          <dt>Status</dt><dd data-sync-status>Up to date</dd>
          <dt>Pending changes</dt><dd class="tabular">${pending}</dd>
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
    <p class="eyebrow">Settings</p>
    <h1 style="font-size:var(--text-3xl);letter-spacing:var(--tracking-display);margin-bottom:var(--space-8)">Make Aether yours</h1>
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
      <section class="panel" aria-labelledby="privacyTitle">
        <div class="panel-head"><div><h2 id="privacyTitle">Privacy</h2><p>Browser history is off by default, stays private, and is never included in aggregate analytics.</p></div></div>
        <div class="setting-row"><div><h3>Save browser history</h3><p>Only pages you open in the Aether Browser. Clear it at any time.</p></div>
          <button class="switch" role="switch" aria-checked="${settings.historyEnabled}" aria-label="Save browser history" data-action="toggle-history"></button>
        </div>
        <div class="row" style="margin-top:var(--space-4)"><button class="button ghost small" data-action="clear-history">Clear browser history</button></div>
      </section>
      <section class="panel" aria-labelledby="accountTitle">
        <div class="panel-head"><div><h2 id="accountTitle">Account and security</h2><p>${account ? `${esc(account.email)} · ${account.emailVerified ? 'verified email' : 'email not verified'}` : 'Sign in to manage security settings.'}</p></div></div>
        ${account ? accountSecurityPanel(account) : '<a class="button" href="#auth">Sign in</a>'}
      </section>
      <section class="panel" aria-labelledby="aboutTitle">
        <div class="panel-head"><div><h2 id="aboutTitle">About</h2><p>Aether ${esc(config.version)} · ${esc(config.deployment)} deployment${config.proxyEnabled ? ' · local browser enabled' : ' · direct links only'}</p></div></div>
        <p class="muted" style="font-size:var(--text-sm)">A monochrome browser arcade. Game links belong to their creators and publishers; Aether does not redistribute third-party game clients.</p>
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
  if (state.recoveryCodes) {
    return `<div class="auth-page"><aside class="auth-aside"><div><p class="eyebrow">One-time codes</p><h1>Keep these somewhere safe.</h1><p>Each code signs you back in once if you lose your password. They will not be shown again.</p></div>${orbitFigure()}</aside>
      <div class="auth-panel"><div class="auth-box"><h2>Recovery codes</h2><p>Store them offline, then continue to Aether.</p><div class="recovery-codes"><div class="code-list">${state.recoveryCodes.map(code => `<code>${esc(code)}</code>`).join('')}</div></div><div class="row" style="margin-top:var(--space-4)"><button class="button ghost small" data-action="copy-codes">${icon('copy')} Copy</button><button class="button ghost small" data-action="download-codes">${icon('download')} Download</button></div><button class="button wide" style="margin-top:var(--space-6)" data-action="continue-after-codes">I saved them · continue</button></div></div></div>`;
  }
  const register = mode === 'register';
  const recovery = mode === 'recovery';
  return `<div class="auth-page">
    <aside class="auth-aside">
      <div>
        <p class="eyebrow"><span class="status-dot live"></span>Aether 6.0</p>
        <h1>A quiet arcade for the open web.</h1>
        <p>One account keeps your favorites, recents, settings and supported saves together. No feed, no noise.</p>
      </div>
      ${orbitFigure()}
    </aside>
    <div class="auth-panel">
      <div class="auth-box">
        <h2>${recovery ? 'Recover your account' : register ? 'Create your account' : 'Welcome back'}</h2>
        <p>${recovery ? 'Use one recovery code to set a new password.' : register ? 'One account, every device. Recovery codes work without email.' : 'Sign in to sync your library.'}</p>
        ${error ? `<div class="form-error" role="alert">${esc(error)}</div>` : ''}
        ${recovery ? '' : `<div class="auth-tabs" role="tablist" aria-label="Authentication mode">
          <button role="tab" data-auth-mode="signin" aria-selected="${!register}">Sign in</button>
          <button role="tab" data-auth-mode="register" aria-selected="${register}">Create account</button>
        </div>`}
        <div id="authError" class="form-error" role="alert" hidden></div>
        ${recovery ? recoveryForm() : register ? registerForm() : signinForm()}
        ${recovery ? '<button class="button quiet wide" style="margin-top:var(--space-3)" data-auth-mode="signin">Back to sign in</button>' : `
          <div class="form-divider">or</div>
          <div class="auth-alt">
            ${passkeysAvailable() ? `<button class="button ghost wide" data-action="passkey-signin">${icon('passkey')} Use a passkey</button>` : ''}
            ${config.googleEnabled ? `<a class="button ghost wide" href="/api/auth/oidc/google/start">${icon('globe')} Continue with Google</a>` : ''}
            <button class="button quiet wide" data-auth-mode="recovery">Use a recovery code</button>
          </div>
          <p class="form-note">${config.emailDelivery ? 'Email verification is available on this instance.' : 'Email delivery is not configured, so Aether uses one-time recovery codes instead of email resets.'}</p>`}
      </div>
    </div>
  </div>`;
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
  if (!state.auth.account?.roles?.includes('admin')) return `<div class="page">${emptyState('Not available', 'This area requires an administrator role. The server enforces the same rule on every admin endpoint.')}</div>`;
  const tabs = [['overview', 'Overview'], ['users', 'Users'], ['catalog', 'Catalog'], ['reports', 'Reports'], ['flags', 'Flags'], ['audit', 'Audit log'], ['backup', 'Backup']];
  const content = $('adminContent');
  return `<div class="page">
    <header class="page-head"><div><p class="eyebrow">Administration</p><h1>Operations</h1><p class="page-lede">Role-gated controls. Every action is written to the redacted audit log.</p></div></header>
    <div class="admin-shell">
      <nav class="admin-nav" aria-label="Admin sections">${tabs.map(([id, label]) => `<button type="button" data-admin-tab="${id}" aria-current="${state.admin.tab === id}">${label}</button>`).join('')}</nav>
      <div class="admin-content" id="adminContent"><p class="muted">Loading…</p></div>
    </div>
  </div>`;
}

function notFoundView() {
  return `<div class="page">${emptyState('Page not found', 'That address does not exist in Aether.', '<a class="button ghost" href="#home">Go home</a>')}</div>`;
}

// ---------- View wiring ----------

function wireView(name) {
  if (name === 'home') {
    const form = document.querySelector('[data-home-search]');
    form?.addEventListener('submit', event => {
      event.preventDefault();
      const query = $('homeSearch').value.trim();
      if (!query) return;
      resetLibraryFilters(query);
      navigate('#games');
    });
    document.querySelectorAll('.home-page a[href="#games"]').forEach(link => link.addEventListener('click', event => {
      if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) resetLibraryFilters();
    }));
  }
  if (name === 'games') {
    $('librarySearch')?.addEventListener('input', event => {
      state.library.query = event.target.value; state.library.limit = 60; renderCurrent();
      const input = $('librarySearch'); if (input) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); }
    });
    $('sortSelect')?.addEventListener('change', event => { state.library.sort = event.target.value; renderCurrent(); });
  }
  if (name === 'play') {
    const frame = $('playerFrame');
    const loading = $('playerLoading');
    if (frame && loading && frame.src.startsWith('http')) {
      frame.addEventListener('load', () => {
        try { if (frame.contentWindow?.location.href === 'about:blank') return; } catch {}
        loading.remove();
      }, { once: true });
      setTimeout(() => {
        if (!document.body.contains(loading)) return;
        loading.querySelector('.spinner')?.remove();
        const text = $('playerLoadingText') || loading.querySelector('span:not(.spinner)');
        if (text) text.textContent = 'Still waiting for the page. Some sites refuse to be embedded.';
        if (!loading.querySelector('[data-action="cancel-launch"]') && !loading.querySelector('a')) {
          const button = document.createElement('button');
          button.type = 'button'; button.className = 'text-link'; button.dataset.action = 'cancel-launch';
          button.textContent = 'Back to options'; button.style.marginLeft = 'auto';
          loading.append(button);
        }
      }, 18_000);
    }
  }
  if (name === 'auth') wireAuth();
  if (name === 'tools' && state.route.param === 'soundboard') wireSoundboard();
  if (name === 'browser') wireBrowser();
  if (name === 'settings') {
    void loadSessions();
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
  $('browserEngine')?.addEventListener('change', event => {
    state.browser.engine = event.target.value;
    if (!state.browser.target) return;
    state.browser.active = proxyViewerHref(state.browser.target, state.browser.engine, undefined, state.browser.transport);
    renderCurrent();
  });
  $('browserTransport')?.addEventListener('change', event => {
    state.browser.transport = event.target.value;
    if (!state.browser.target) return;
    state.browser.active = proxyViewerHref(state.browser.target, state.browser.engine, undefined, state.browser.transport);
    renderCurrent();
  });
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

function startLocalLaunch() {
  const item = itemById(state.player.id);
  if (!item?.localPath) return;
  const stage = $('playerStage');
  const name = esc(item.name);
  stage.innerHTML = `<iframe class="player-frame" id="playerFrame" src="${esc(item.localPath)}" title="${name}" allow="fullscreen; autoplay; gamepad; clipboard-read; clipboard-write" allowfullscreen></iframe>
    <div class="player-loading" id="playerLoading"><span class="spinner"></span><span id="playerLoadingText">Starting the local copy</span><button class="text-link" type="button" data-action="cancel-launch" style="margin-left:auto">Cancel</button></div>`;
  const frame = $('playerFrame');
  const clear = () => $('playerLoading')?.remove();
  frame.addEventListener('load', clear, { once: true });
  setTimeout(clear, 4000);
}

function startProxyLaunch() {
  const item = itemById(state.player.id);
  if (!item) return;
  const viewer = proxyViewerHref(item.url, state.player.engine || 'uv', state.player.launchId);
  const stage = $('playerStage');
  stage.innerHTML = `<iframe class="player-frame" id="playerFrame" src="${esc(viewer)}" title="${esc(item.name)}" allow="fullscreen; autoplay; gamepad; clipboard-read; clipboard-write" allowfullscreen></iframe>
    <div class="player-loading" id="playerLoading"><span class="spinner"></span><span id="playerLoadingText">Starting ${esc(state.player.engine === 'rammer' ? 'Rammerhead' : state.player.engine === 'scramjet' ? 'Scramjet' : 'Ultraviolet')}</span><button class="text-link" type="button" data-action="cancel-launch" style="margin-left:auto">Cancel</button></div>`;
}

function startEmbedLaunch() {
  const item = itemById(state.player.id);
  if (!item?.canEmbed) return;
  const stage = $('playerStage');
  const external = esc(item.directLink || item.url);
  stage.innerHTML = `<iframe class="player-frame" id="playerFrame" src="${esc(item.url)}" title="${esc(item.name)}" allow="fullscreen; autoplay; gamepad; clipboard-read; clipboard-write" allowfullscreen sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-modals allow-downloads allow-pointer-lock" credentialless referrerpolicy="strict-origin-when-cross-origin"></iframe>
    <div class="player-loading" id="playerLoading"><span class="spinner"></span><span>Connecting to ${esc(hostName(item.url))}</span><a class="text-link" href="${external}" target="_blank" rel="noopener noreferrer" style="margin-left:auto">Open source site</a></div>`;
}

window.addEventListener('message', event => {
  if (event.origin !== location.origin) return;
  const frame = $('playerFrame');
  if (!frame || event.source !== frame.contentWindow) return;
  const data = event.data;
  if (!data || data.type !== 'aether-proxy-status' || data.launchId !== state.player.launchId) return;
  const text = $('playerLoadingText');
  const loading = $('playerLoading');
  if (!loading) return;
  if (data.stage === 'error') {
    text.textContent = data.message || 'The browser engine could not start';
    loading.querySelector('.spinner')?.remove();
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

async function loadAdminTab(tab) {
  state.admin.tab = tab;
  document.querySelectorAll('[data-admin-tab]').forEach(button => button.setAttribute('aria-current', String(button.dataset.adminTab === tab)));
  const target = $('adminContent');
  if (!target) return;
  target.innerHTML = '<p class="muted">Loading…</p>';
  try {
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
    } else if (tab === 'users') {
      const userRows = accounts => accounts.map(account => `<tr><td>${esc(account.email)}</td><td>${account.roles.map(role => `<span class="badge ${role === 'admin' ? 'warning' : ''}">${esc(role)}</span>`).join(' ')}</td><td class="mono">${esc(String(account.createdAt).slice(0, 10))}</td><td class="tabular">${account.passkeyCount}</td><td class="table-actions"><button class="button quiet small" data-admin-roles="${esc(account.id)}" data-current-roles="${esc(account.roles.join(','))}">${account.roles.includes('admin') ? 'Demote' : 'Make admin'}</button></td></tr>`).join('') || '<tr><td colspan="5" class="muted">No accounts match.</td></tr>';
      const renderUsers = async (query = '') => {
        const result = await api(`/api/admin/users?limit=50&q=${encodeURIComponent(query)}`);
        const body = $('adminUsersBody');
        if (!body) return;
        body.innerHTML = userRows(result.accounts);
        $('adminUsersCount').textContent = query ? `${result.total} matching` : String(result.total);
      };
      const data = await api('/api/admin/users?limit=50');
      target.innerHTML = `<h2>Users <span class="muted" id="adminUsersCount" style="font-size:var(--text-sm)">${data.total}</span></h2>
        <div class="admin-toolbar"><input class="input" id="adminUsersSearch" type="search" placeholder="Search by email or id" aria-label="Search users" style="max-width:320px"></div>
        <div class="table-wrap"><table><thead><tr><th>Email</th><th>Roles</th><th>Created</th><th>Passkeys</th><th></th></tr></thead><tbody id="adminUsersBody">
        ${userRows(data.accounts)}
        </tbody></table></div>`;
      let usersTimer;
      $('adminUsersSearch')?.addEventListener('input', event => {
        clearTimeout(usersTimer);
        const query = event.target.value.trim();
        usersTimer = setTimeout(() => { void renderUsers(query); }, 250);
      });
    } else if (tab === 'catalog') {
      const catalogRows = items => items.map(item => `<tr><td><strong>${esc(item.name)}</strong><br><span class="mono muted">${esc(item.id)}</span></td><td>${esc(item.availability)}</td><td>${item.quarantine?.reason ? `<span class="badge danger">${esc(item.quarantine.reason)}</span>` : item.override?.quarantined ? `<span class="badge danger">${esc(item.override.reason || 'Admin quarantine')}</span>` : '<span class="muted">Visible</span>'}</td><td class="table-actions"><button class="button quiet small" data-admin-quarantine="${esc(item.id)}" data-quarantined="${Boolean(item.quarantine || item.override?.quarantined)}">${item.quarantine || item.override?.quarantined ? 'Restore' : 'Quarantine'}</button></td></tr>`).join('') || '<tr><td colspan="4" class="muted">No entries match.</td></tr>';
      const renderCatalog = async (query = '') => {
        const result = await api(`/api/admin/catalog?q=${encodeURIComponent(query)}`);
        const body = $('adminCatalogBody');
        if (!body) return;
        const shownItems = result.items.slice(0, 120);
        body.innerHTML = catalogRows(shownItems);
        $('adminCatalogNote').textContent = `Showing ${shownItems.length} of ${result.items.length} matching entries. Source entries are never deleted; quarantine is an overlay in userdata.`;
      };
      const data = await api('/api/admin/catalog?q=');
      const items = data.items.slice(0, 120);
      target.innerHTML = `<h2>Catalog</h2>
        <div class="admin-toolbar"><input class="input" id="adminCatalogSearch" type="search" placeholder="Filter by name or id" aria-label="Filter catalog" style="max-width:320px"><span class="badge">${data.summary.total} entries</span></div>
        <div class="table-wrap"><table><thead><tr><th>Game</th><th>Availability</th><th>Quarantine</th><th></th></tr></thead><tbody id="adminCatalogBody">
        ${catalogRows(items)}
        </tbody></table></div><p class="form-note" id="adminCatalogNote">Showing ${items.length} of ${data.summary.total}. Source entries are never deleted; quarantine is an overlay in userdata.</p>`;
      let catalogTimer;
      $('adminCatalogSearch')?.addEventListener('input', event => {
        clearTimeout(catalogTimer);
        const query = event.target.value.trim();
        catalogTimer = setTimeout(() => { void renderCatalog(query); }, 250);
      });
    } else if (tab === 'reports') {
      const data = await api('/api/admin/reports?limit=50');
      target.innerHTML = `<h2>Reports <span class="muted" style="font-size:var(--text-sm)">${data.total}</span></h2>
        <div class="table-wrap"><table><thead><tr><th>Game</th><th>Reason</th><th>Details</th><th>When</th><th>Status</th><th></th></tr></thead><tbody>
        ${data.reports.map(report => `<tr><td>${esc(report.gameId)}</td><td><span class="badge ${report.reason === 'broken' ? 'warning' : 'danger'}">${esc(report.reason)}</span></td><td>${esc(report.details || '')}</td><td class="mono">${esc(timeAgo(report.at))}</td><td>${esc(report.status)}</td><td class="table-actions">${report.status === 'open' ? `<button class="button quiet small" data-resolve-report="${report.id}">Resolve</button>` : ''}</td></tr>`).join('') || '<tr><td colspan="6" class="muted">No reports.</td></tr>'}
        </tbody></table></div>`;
    } else if (tab === 'flags') {
      const data = await api('/api/admin/flags');
      target.innerHTML = `<h2>Flags</h2>${Object.entries(data.flags).map(([key, value]) => `<div class="flag-row"><div><h3 style="font-size:var(--text-base)">${esc(key)}</h3><p class="muted" style="font-size:var(--text-sm)">${esc(flagDescription(key))}</p></div><button class="switch" role="switch" aria-checked="${value}" aria-label="${esc(key)}" data-flag="${esc(key)}"></button></div>`).join('')}
        <p class="form-note" style="margin-top:var(--space-4)">Maintenance mode blocks the shell for everyone except administrators. Party is not part of the 6.0 navigation.</p>`;
    } else if (tab === 'audit') {
      const data = await api('/api/admin/audit?limit=50');
      target.innerHTML = `<h2>Audit log <span class="muted" style="font-size:var(--text-sm)">latest ${data.entries.length} of ${data.total}</span></h2>
        <div class="table-wrap"><table><thead><tr><th>Time</th><th>Action</th><th>Actor</th><th>Target</th><th>Detail</th></tr></thead><tbody>
        ${data.entries.map(entry => `<tr><td class="mono">${esc(entry.at)}</td><td>${esc(entry.action)}</td><td class="mono">${esc((entry.actor || '').slice(0, 8))}</td><td class="mono">${esc((entry.target || '').slice(0, 8))}</td><td class="mono">${esc(entry.detail ? JSON.stringify(entry.detail) : '')}</td></tr>`).join('') || '<tr><td colspan="5" class="muted">No entries yet.</td></tr>'}
        </tbody></table></div>`;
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
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !menu.hidden) { closeMenu(); accountButton.focus(); }
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName || '');
    const slash = event.key === '/' && state.route.name !== 'browser';
    if ((slash || ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k')) && !typing && !document.querySelector('dialog[open]')) {
      event.preventDefault();
      openSearch();
    }
    // Browser shortcuts: Ctrl/Cmd+L focuses the address bar, Alt+arrows move
    // through the in-app history, and / jumps to the address bar.
    if (state.route.name !== 'browser') return;
    if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'l') {
      event.preventDefault(); $('browserUrl')?.focus(); $('browserUrl')?.select(); return;
    }
    if (event.altKey && event.key === 'ArrowLeft') { event.preventDefault(); browserStep(-1); return; }
    if (event.altKey && event.key === 'ArrowRight') { event.preventDefault(); browserStep(1); return; }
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
    route();
    if (!document.querySelector('dialog[open]')) $('main').focus({ preventScroll: true });
  });
  window.addEventListener('online', () => { state.online = true; state.sync.status = 'pending'; updateSyncIndicators(); scheduleSync(200); toast('Back online. Syncing saved changes.'); });
  window.addEventListener('offline', () => { state.online = false; state.sync.status = 'offline'; updateSyncIndicators(); toast('Offline. Changes stay on this device.', { error: true }); });
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (state.settings.theme === 'system') applyTheme('system'); });

  // One delegated handler for the whole app.
  document.addEventListener('click', event => {
    const target = event.target.closest('[data-action], [data-favorite], [data-category], [data-favorites-filter], [data-kind], [data-engine], [data-admin-tab], [data-admin-quarantine], [data-admin-roles], [data-resolve-report], [data-flag], [data-revoke-session], [data-theme-choice], [data-motion-choice], [data-auth-mode]');
    if (!target) return;
    if (target.dataset.themeChoice) { void persistSettings({ theme: target.dataset.themeChoice }); $('accountMenu').hidden = true; $('accountButton').setAttribute('aria-expanded', 'false'); renderCurrent(); return; }
    if (target.dataset.motionChoice) { void persistSettings({ motion: target.dataset.motionChoice }); renderCurrent(); return; }
    if (target.dataset.favorite) { toggleFavorite(target.dataset.favorite); return; }
    if (target.dataset.category) { state.library.category = target.dataset.category; state.library.limit = 60; renderCurrent(); return; }
    if (target.hasAttribute('data-favorites-filter')) { state.library.favorites = !state.library.favorites; state.library.limit = 60; renderCurrent(); return; }
    if (target.dataset.kind) { state.library.kind = state.library.kind === 'app' ? 'game' : 'app'; state.library.category = 'all'; state.library.limit = 60; renderCurrent(); return; }
    if (target.dataset.engine) { state.player.engine = target.dataset.engine; document.querySelectorAll('[data-engine]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.engine === state.player.engine))); return; }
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
      case 'retry-catalog': void loadCatalog().then(renderCurrent); break;
      case 'reset-library': resetLibraryFilters(); renderCurrent(); break;
      case 'load-more': state.library.limit += 60; renderCurrent(); break;
      case 'fullscreen': {
        const stage = $('playerStage');
        if (!document.fullscreenElement) stage?.requestFullscreen?.().catch(() => toast('Fullscreen is not available', { error: true }));
        else document.exitFullscreen?.();
        break;
      }
      case 'report': void reportGame(); break;
      case 'copy-link': void navigator.clipboard?.writeText(location.href).then(() => toast('Link copied')).catch(() => toast('Could not copy', { error: true })); break;
      case 'start-proxy': startProxyLaunch(); break;
      case 'start-local': startLocalLaunch(); break;
      case 'start-embed': startEmbedLaunch(); break;
      case 'cancel-launch': state.player.launchId = randomId(); renderCurrent(); break;
      case 'sync-now': void flushSync(); break;
      case 'toggle-history': void persistSettings({ historyEnabled: !state.settings.historyEnabled }).then(renderCurrent); break;
      case 'clear-history': void clearHistory(); break;
      case 'add-passkey': void withReauth(() => registerPasskey()).then(() => refreshAuth()).catch(error => toast(error.message, { error: true })); break;
      case 'change-password': void changePassword(); break;
      case 'link-google': void withReauth(() => api('/api/auth/oidc/google/link', { method: 'POST' })).then(result => { if (result?.redirect) location.href = result.redirect; }).catch(error => toast(error.message, { error: true })); break;
      case 'regen-recovery': void withReauth(() => api('/api/auth/recovery-codes', { method: 'POST' })).then(result => { state.recoveryCodes = result.recoveryCodes; renderCurrent(); }).catch(error => toast(error.message, { error: true })); break;
      case 'logout-all': void withReauth(() => api('/api/auth/logout-all', { method: 'POST' })).then(() => signOut()).catch(error => toast(error.message, { error: true })); break;
      case 'signout': void signOut(); break;
      case 'import-legacy': void importLegacy(); break;
      case 'clear-profile': void clearProfileData(); break;
      case 'delete-account': void deleteAccount(); break;
      case 'copy-codes': void navigator.clipboard?.writeText((state.recoveryCodes || []).join('\n')).then(() => toast('Codes copied')).catch(() => toast('Could not copy', { error: true })); break;
      case 'download-codes': downloadText('aether-recovery-codes.txt', (state.recoveryCodes || []).join('\n')); break;
      case 'continue-after-codes': state.recoveryCodes = null; navigate('#home'); break;
      case 'create-backup': void api('/api/admin/backup/create', { method: 'POST' }).then(() => { toast('Backup created'); loadAdminTab('backup'); }).catch(error => toast(error.message, { error: true })); break;
      case 'passkey-signin': void loginWithPasskey($('signinEmail')?.value || '').catch(error => authError(error)); break;
    }
  });

  document.addEventListener('error', event => {
    if (event.target instanceof HTMLImageElement && event.target.matches('img[data-art]')) event.target.classList.add('is-missing');
  }, true);

  const searchInput = $('searchInput');
  searchInput?.addEventListener('input', () => renderSearchResults());
  searchInput?.addEventListener('keydown', event => {
    const options = [...document.querySelectorAll('#searchResults [role="option"]')];
    const current = options.findIndex(option => option.getAttribute('aria-selected') === 'true');
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (!options.length) return;
      const next = event.key === 'ArrowDown' ? Math.min(options.length - 1, current + 1) : Math.max(0, current - 1);
      options.forEach((option, index) => option.setAttribute('aria-selected', String(index === next)));
      $('searchInput').setAttribute('aria-activedescendant', options[next].id);
      options[next].scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Enter') {
      const selected = options.find(option => option.getAttribute('aria-selected') === 'true') || options[0];
      if (selected) { event.preventDefault(); $('searchDialog').close(); navigate(`#play/${encodeURIComponent(selected.dataset.id)}`); }
    }
  });
  $('searchDialog')?.addEventListener('close', () => { $('searchInput').value = ''; });
}

function openSearch() {
  const dialog = $('searchDialog');
  if (!dialog || dialog.open) return;
  dialog.showModal();
  $('searchInput').value = '';
  renderSearchResults();
  $('searchInput').focus();
}

function renderSearchResults() {
  const query = $('searchInput').value.trim().toLowerCase();
  const results = state.catalog.items
    .filter(item => !query || `${item.name} ${item.category} ${item.source}`.toLowerCase().includes(query))
    .slice(0, 8);
  const list = $('searchResults');
  list.innerHTML = results.map((item, index) => `<li role="option" id="search-option-${index}" data-id="${esc(item.id)}" aria-selected="${index === 0}" tabindex="-1"><span class="result-mono" aria-hidden="true">${esc(monogram(item))}</span><span>${esc(item.name)}</span><span class="result-source">${esc(item.category || '')}</span></li>`).join('');
  $('searchEmpty').hidden = results.length > 0;
  $('searchInput').setAttribute('aria-expanded', String(results.length > 0));
  $('searchInput').setAttribute('aria-activedescendant', results.length ? 'search-option-0' : '');
  list.querySelectorAll('[role="option"]').forEach(option => option.addEventListener('click', () => { $('searchDialog').close(); navigate(`#play/${encodeURIComponent(option.dataset.id)}`); }));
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
  const password = await promptPassword('Delete account', 'This removes your account and profile from this Aether instance.');
  if (!password) return;
  try {
    await api('/api/auth/reauth', { method: 'POST', body: { password } });
    const confirmed = await modalDialog({ title: 'Delete this account?', body: 'Type DELETE to confirm. Export your data first if you may want it later.', accept: 'Delete account', danger: true, input: { label: 'Type DELETE', type: 'text' } });
    if (confirmed !== 'DELETE') return;
    await api('/api/auth/account', { method: 'DELETE', body: { confirm: 'DELETE' } });
    state.auth = { authenticated: false, account: null, csrf: null, providers: state.auth.providers, reauthRequired: false };
    state.profile = { saves: {}, saveMeta: {} };
    renderAccountChrome();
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
  if (!config.browserEnabled) document.querySelectorAll('[data-nav="browser"]').forEach(node => { node.hidden = true; });
  migrateLegacyLocal();
  mergeSettings(local('aether6_settings', {}));
  await Promise.allSettled([loadAuth(), loadCatalog()]);
  await loadProfile();
  renderAccountChrome();
  updateSyncIndicators();
  route();
}

void boot();

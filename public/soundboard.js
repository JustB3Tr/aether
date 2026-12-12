/* Aether 6.0 Meme Soundboard - plays bundled, original synthesized WAV files from
   /sounds/. No external audio, no uploads, no runtime audio dependencies. */

import SOUND_MANIFEST from './sounds/manifest.js';

const RECENT_KEY = 'aether6_soundboard_recent';
const VOLUME_KEY = 'aether6_soundboard_volume';
const MAX_RECENT = 10;
const MAX_VOICES = 6;
const GROUPS = ['Farts', 'Reactions', 'Cartoon', 'Meme pack'];
const SOUND_PAGE = 120;

const state = {
  context: null,
  master: null,
  voices: new Map(),
  playbackSession: 0,
  buffers: new Map(),
  recent: readJSON(RECENT_KEY, []),
  privateSounds: [],
  privateQuery: '',
  privateLimit: SOUND_PAGE,
  memeQuery: '',
  memes: null,
  memeLimit: SOUND_PAGE,
  filter: 'all',
  volume: Number.isFinite(Number(readJSON(VOLUME_KEY, null))) ? Number(readJSON(VOLUME_KEY, 0.3)) : 0.3,
  wired: false,
};

function readJSON(key, fallback) {
  try { const value = localStorage.getItem(key); return value === null ? fallback : JSON.parse(value); } catch { return fallback; }
}
function writeJSON(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); } catch {} }
function escapeHTML(value) { return String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char])); }

async function context() {
  if (!state.context) {
    const AudioContextClass = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextClass) throw new Error('This browser does not support Web Audio');
    state.context = new AudioContextClass();
    state.master = state.context.createGain();
    state.master.gain.value = state.volume;
    state.master.connect(state.context.destination);
  }
  if (state.context.state === 'suspended') {
    try { await state.context.resume(); } catch {}
  }
  return state.context;
}

// One voice per pad press; the oldest voice stops once the cap is reached.
function beginVoice() {
  const group = new Set();
  state.voices.set(Symbol('voice'), group);
  while (state.voices.size > MAX_VOICES) {
    const [oldestId, oldest] = state.voices.entries().next().value;
    for (const node of oldest) { try { node.stop(); } catch {} }
    state.voices.delete(oldestId);
  }
  return group;
}

async function playSound(id) {
  const sound = SOUND_MANIFEST.find(item => item.id === id) || state.memes?.find(item => item.id === id) || state.privateSounds.find(item => item.id === id);
  if (!sound) return;
  const session = state.playbackSession;
  const ctx = await context();
  let buffer = state.buffers.get(id);
  if (!buffer) {
    const response = await fetch(sound.file, { credentials: 'same-origin' });
    if (response.status === 401) throw new Error('Sign in to play sounds from the meme pack.');
    if (!response.ok) throw new Error(`${sound.name} could not be loaded (${response.status})`);
    buffer = await ctx.decodeAudioData(await response.arrayBuffer());
    state.buffers.set(id, buffer);
  }
  // Stop all and leaving the page also cancel sounds that were still decoding.
  if (session !== state.playbackSession) return;
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(state.master);
  const group = beginVoice();
  group.add(source);
  source.onended = () => group.delete(source);
  source.start();
  remember(sound);
}

function remember(sound) {
  state.recent = [{ id: sound.id, name: sound.name, at: Date.now() }, ...state.recent.filter(item => item.id !== sound.id)].slice(0, MAX_RECENT);
  writeJSON(RECENT_KEY, state.recent);
  renderRecents();
}

function renderRecents() {
  const target = document.querySelector('[data-sound-recents]');
  if (!target) return;
  if (!state.recent.length) { target.innerHTML = '<span class="muted sound-recents-empty">Played sounds appear here</span>'; return; }
  target.innerHTML = state.recent.map(entry =>
    `<button type="button" class="sound-recent" data-recent-id="${escapeHTML(entry.id)}">${escapeHTML(entry.name || entry.id)}</button>`).join('');
}

export function stopAllSounds() {
  state.playbackSession++;
  for (const group of state.voices.values()) {
    for (const node of group) { try { node.stop(); } catch {} }
  }
  state.voices.clear();
}

// Each pad gets deterministic cover art from the server, derived from its id.
// It is decorative: the button already carries the accessible name.
function art(sound) {
  return `<img class="sound-art" src="/sound-art/${encodeURIComponent(sound.id)}" alt="" width="320" height="180" loading="lazy" decoding="async">`;
}

function pad(sound) {
  return `<button type="button" class="sound-pad" data-sound="${escapeHTML(sound.id)}" data-group="${escapeHTML(sound.group)}" aria-label="Play ${escapeHTML(sound.name)}, ${escapeHTML(sound.group)}">
    ${art(sound)}
    <span class="sound-name">${escapeHTML(sound.name)}</span>
  </button>`;
}

function audioSupported() {
  return typeof window !== 'undefined' && Boolean(window.AudioContext || window.webkitAudioContext);
}

export function soundboardView() {
  const supported = audioSupported();
  return `<div class="page page-narrow soundboard-page">
    <a class="text-link" href="#tools">Back to tools</a>
    <div class="row-between soundboard-head">
      <div>
        <h1>Meme Soundboard</h1>
        <p class="page-lede">Play classic effects or search the meme pack.</p>
      </div>
    </div>
    ${supported ? '' : '<p class="form-error" role="alert">This browser does not support Web Audio. Use a browser with Web Audio to play sounds.</p>'}

    <section class="panel soundboard-controls" aria-label="Soundboard controls">
      <div class="sound-recents-row">
        <span class="sound-label">Recent</span>
        <div class="sound-recents" data-sound-recents></div>
      </div>
      <div class="sound-actions">
        <label class="sound-volume">Volume
          <input id="soundVolume" type="range" min="0" max="1" step="0.05" value="${state.volume}" aria-label="Volume">
        </label>
        <button type="button" class="button small sound-stop" data-action="stop-sounds">Stop all</button>
      </div>
    </section>

    <div class="sound-filters" role="group" aria-label="Filter sounds">
      <button type="button" class="chip" data-filter="all" aria-pressed="${state.filter === 'all'}">All</button>
      ${GROUPS.map(group => `<button type="button" class="chip" data-filter="${escapeHTML(group)}" aria-pressed="${state.filter === group}">${escapeHTML(group)}</button>`).join('')}
    </div>

    ${['Farts', 'Reactions', 'Cartoon'].map(group => `<section class="sound-section" data-sound-section="${escapeHTML(group)}" aria-labelledby="sound-${group.toLowerCase()}">
      <h2 id="sound-${group.toLowerCase()}">${escapeHTML(group)}</h2>
      <div class="sound-grid">${SOUND_MANIFEST.filter(sound => sound.group === group).map(pad).join('')}</div>
    </section>`).join('')}

    <section class="sound-section" data-sound-section="Meme pack" aria-labelledby="sound-meme-pack">
      <div class="row-between"><h2 id="sound-meme-pack">Meme pack</h2><span class="muted sound-count" data-meme-count></span></div>
      <label class="visually-hidden" for="memeSearch">Search the meme pack</label>
      <input class="input" id="memeSearch" type="search" placeholder="Search the meme pack" value="${escapeHTML(state.memeQuery)}" style="max-width:320px;margin-bottom:var(--space-3)">
      <div class="sound-grid" data-meme-grid></div>
      <div class="sound-more" data-meme-more></div>
      <p class="form-note" data-meme-note role="status">Loading sounds</p>
    </section>

    <p class="form-note">Sign in to play the meme pack. The game credits include attribution and takedown details.</p>
    <div data-private-anchor></div>
  </div>`;
}

function applyFilter() {
  document.querySelectorAll('[data-sound-section]').forEach(section => {
    section.hidden = state.filter !== 'all' && section.dataset.soundSection !== state.filter;
  });
  document.querySelectorAll('[data-private-anchor]').forEach(anchor => { anchor.hidden = state.filter !== 'all'; });
  document.querySelectorAll('[data-filter]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.filter === state.filter)));
}

async function loadMemePack() {
  try {
    // Keep the large manifest off Home, library and game launch requests.
    state.memes ??= (await import('./sounds/meme-manifest.js')).default;
    renderMemePads();
  } catch {
    const note = document.querySelector('[data-meme-note]');
    if (note) note.textContent = 'The meme pack could not load. Reload the page to try again.';
  }
}

function renderMemePads(append = false) {
  const grid = document.querySelector('[data-meme-grid]');
  const more = document.querySelector('[data-meme-more]');
  const note = document.querySelector('[data-meme-note]');
  if (!grid || !state.memes) return;
  document.querySelector('[data-meme-count]').textContent = `${state.memes.length.toLocaleString()} sounds`;
  const query = state.memeQuery.trim().toLowerCase();
  const matches = query ? state.memes.filter(sound => sound.name.toLowerCase().includes(query)) : state.memes;
  const shown = matches.slice(0, state.memeLimit);
  if (!append) grid.replaceChildren();
  const offset = grid.childElementCount;
  grid.insertAdjacentHTML('beforeend', shown.slice(offset).map(pad).join(''));
  if (append) grid.children[offset]?.focus();
  if (more) {
    more.innerHTML = matches.length > shown.length
      ? `<button type="button" class="button ghost" data-action="load-more-sounds">Load more sounds</button>`
      : '';
  }
  if (note) note.textContent = matches.length > shown.length
    ? `Showing ${shown.length} of ${matches.length} matching sounds.`
    : matches.length ? `${matches.length} matching sounds.` : 'No sounds match that search.';
}

// Owner-only overlay: personal-use audio in the gitignored /sounds/private folder is
// loaded only on a local deployment and is never part of a release.
async function loadPrivateSounds() {
  if (window.AETHER_CONFIG?.hosted) return [];
  try {
    const module = await import('./sounds/private/manifest.js');
    return Array.isArray(module.default) ? module.default : [];
  } catch { return []; }
}

function renderPrivateSounds() {
  const anchor = document.querySelector('[data-private-anchor]');
  if (!anchor || !state.privateSounds.length) return;
  const query = state.privateQuery.trim().toLowerCase();
  const matches = query ? state.privateSounds.filter(sound => sound.name.toLowerCase().includes(query)) : state.privateSounds;
  const shown = matches.slice(0, state.privateLimit);
  anchor.innerHTML = `<section class="sound-section" data-sound-section="Private" aria-labelledby="sound-private">
    <div class="row-between"><h2 id="sound-private">Private</h2><span class="muted sound-count">${state.privateSounds.length} local files · not shipped</span></div>
    <label class="visually-hidden" for="privateSearch">Search private sounds</label>
    <input class="input" id="privateSearch" type="search" placeholder="Search private sounds" value="${escapeHTML(state.privateQuery)}" style="max-width:320px;margin-bottom:var(--space-3)">
    <div class="sound-grid">${shown.map(sound => `<button type="button" class="sound-pad" data-sound="${escapeHTML(sound.id)}" aria-label="Play ${escapeHTML(sound.name)}, Private">
      ${art(sound)}
      <span class="sound-name">${escapeHTML(sound.name)}</span>
    </button>`).join('')}</div>
    ${matches.length > shown.length ? `<div class="sound-more"><button type="button" class="button ghost" data-action="load-more-private">Load more sounds</button></div>` : ''}
    ${matches.length ? `<p class="form-note">Showing ${shown.length} of ${matches.length} private sounds.</p>` : '<p class="form-note">No sounds match that search.</p>'}
  </section>`;
  document.querySelector('#privateSearch')?.addEventListener('input', event => {
    state.privateQuery = event.target.value;
    state.privateLimit = SOUND_PAGE;
    renderPrivateSounds();
    const next = document.querySelector('#privateSearch');
    next?.focus();
    next?.setSelectionRange(next.value.length, next.value.length);
  });
}

export function wireSoundboard() {
  renderRecents();
  applyFilter();
  void loadMemePack();
  void loadPrivateSounds().then(sounds => { state.privateSounds = sounds; renderPrivateSounds(); });
  if (state.wired) return;
  state.wired = true;

  document.addEventListener('click', event => {
    const filter = event.target.closest('[data-filter]');
    if (filter) { state.filter = filter.dataset.filter; applyFilter(); return; }
    if (event.target.closest('[data-action="load-more-sounds"]')) {
      state.memeLimit += SOUND_PAGE;
      renderMemePads(true);
      return;
    }
    if (event.target.closest('[data-action="load-more-private"]')) {
      state.privateLimit += SOUND_PAGE;
      renderPrivateSounds();
      return;
    }
    const padButton = event.target.closest('[data-sound], [data-recent-id]');
    if (padButton) {
      const id = padButton.dataset.sound || padButton.dataset.recentId;
      void playSound(id).catch(error => {
        if (!padButton.isConnected) return;
        const message = document.createElement('div');
        message.className = 'toast error';
        message.textContent = error.message || 'The sound could not play.';
        document.getElementById('toastRegion').append(message);
        setTimeout(() => message.remove(), 4200);
      });
      padButton.classList.remove('is-playing');
      void padButton.offsetWidth;
      padButton.classList.add('is-playing');
      setTimeout(() => padButton.classList.remove('is-playing'), 280);
      return;
    }
    if (event.target.closest('[data-action="stop-sounds"]')) stopAllSounds();
  });

  document.addEventListener('input', event => {
    if (event.target.id !== 'memeSearch') return;
    state.memeQuery = event.target.value;
    state.memeLimit = SOUND_PAGE;
    renderMemePads();
  });

  document.addEventListener('change', event => {
    if (event.target.id !== 'soundVolume') return;
    state.volume = Number(event.target.value);
    writeJSON(VOLUME_KEY, state.volume);
    if (state.master) state.master.gain.value = state.volume;
  });
}

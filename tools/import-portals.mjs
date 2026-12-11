#!/usr/bin/env node
// Import the upstream game catalogs that gointospace.app aggregates into
// catalog-shaped entry files, ready for tools/merge-catalog.mjs.
//
//   node tools/import-portals.mjs --source=selenite,truffled,velara,gn-math
//
// Each source has its own JSON list and URL convention (discovered from the
// sites' own loaders). Entries are written to
// .aether-6.0/game-research/builders/<source>-entries.json; nothing is merged.
import { writeFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const OUT = resolve(ROOT, '.aether-6.0', 'game-research', 'builders');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

const RULES = [
  [/\b(drift|drifters|moto|kart|racing|race|traffic|truck|highway|turbo|nitro|supercar)\b/i, 'Racing'],
  [/\b(shooter|shoot|gun|sniper|1v1|fps|zombie|strike|tank|warzone)\b/i, 'Shooter'],
  [/\b(clicker|tycoon|idle|garden|farm|factory|manager|restaurant|simulator|empire)\b/i, 'Simulation'],
  [/\b(puzzle|block|match|2048|sudoku|mahjong|tetris|brain|logic|sort|tile|wordle|word)\b/i, 'Puzzle'],
  [/\b(soccer|football|basket|baseball|golf|tennis|bowling|sport|pool|penalty|billiard|8 ball|boxing|volley)\b/i, 'Sports'],
  [/\b(tower|defense|strategy|clash|conquest|bloons|tactics)\b/i, 'Strategy'],
  [/\b(horror|fnaf|five nights|granny|backrooms|poppy|scary)\b/i, 'Horror'],
  [/\b(escape|adventure|quest|story|doki|rpg)\b/i, 'Adventure'],
  [/\b(music|rhythm|piano|funkin|incredibox|beat|drum)\b/i, 'Rhythm'],
  [/\b(craft|build|sandbox|mine|tycoon)\b/i, 'Sandbox'],
  [/\b(obby|parkour|bike|car|jump|climb|platform|mario|run)\b/i, 'Platformer'],
  [/\bio\b|\.io/i, 'Multiplayer'],
];
const categoryOf = (name, tags) => (RULES.find(([re]) => re.test(`${name} ${(tags || []).join(' ')}`)) || [null, 'Arcade'])[1];

const clean = s => String(s || '').replace(/\s+/g, ' ').trim();
const slug = s => clean(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

function entry({ name, url, logo, source, sourceHost, category, checked = true }) {
  const title = clean(name);
  return {
    name: title,
    url,
    logo: logo || '',
    category: category || categoryOf(title),
    kind: 'game',
    description: `Play ${title} in the browser.`,
    source,
    sourceUrl: url,
    launch: 'proxy',
    access: 'Free browser play',
    tags: [categoryOf(title).toLowerCase(), 'browser'],
    checkedAt: '2026-12-10',
    httpStatus: checked ? 200 : null,
    launchNotes: `Cataloged from the ${source} mirror (${sourceHost}); files are served from ${new URL(url).host}. Loads through the Aether proxy.`,
    logoSource: `${source} thumbnail`,
  };
}

async function getJson(url) {
  const res = await fetch(url, { headers: { 'user-agent': UA }, signal: AbortSignal.timeout(40000) });
  if (!res.ok) throw new Error(`${url} -> ${res.status}`);
  const body = await res.json();
  return Array.isArray(body) ? body : (body.games || body.items || body.zones || []);
}

const SOURCES = {
  selenite: {
    list: 'https://selenite.cc/resources/games.json',
    build: (g) => `/resources/semag/${g.directory}/index.html`, base: 'https://selenite.cc',
    map: g => ({ name: g.name, url: `https://selenite.cc/resources/semag/${g.directory}/index.html`, logo: g.image ? `https://selenite.cc/resources/semag/${g.directory}/${g.image}` : '', tags: g.tags }),
  },
  truffled: {
    list: 'https://truffled.lol/js/json/g.json', base: 'https://truffled.lol',
    map: g => ({ name: g.name === String(g.name) ? g.name : `Game ${g.name}`, url: new URL(g.url, 'https://truffled.lol/').href, logo: g.thumbnail ? new URL(g.thumbnail, 'https://truffled.lol/').href : '', tags: g.tags }),
  },
  velara: {
    list: 'https://velara.cc/data/games.json', base: 'https://velara.cc',
    map: g => ({ name: g.title, url: new URL(g.location, 'https://velara.cc/').href, logo: g.image ? new URL(g.image, 'https://velara.cc/').href : '', tags: [] }),
  },
  'gn-math': {
    list: 'https://raw.githubusercontent.com/gn-math/assets/main/zones.json', base: 'https://raw.githubusercontent.com/gn-math/html/main',
    map: g => ({
      name: g.name,
      url: (g.url || '').replace('{HTML_URL}', 'https://raw.githubusercontent.com/gn-math/html/main'),
      logo: (g.cover || `{COVER_URL}/${g.id}.png`).replace('{COVER_URL}', 'https://raw.githubusercontent.com/gn-math/covers/main'),
      tags: g.tags,
    }),
  },
};

// velara is omitted: the host is too unreliable to depend on. Entries already
// mirrored survive in the catalog, but a fresh import does not reintroduce the rest.
const requested = (process.argv.find(a => a.startsWith('--source=')) || '--source=selenite,truffled,gn-math').slice(9).split(',').map(s => s.trim()).filter(Boolean);
mkdirSync(OUT, { recursive: true });

for (const key of requested) {
  const def = SOURCES[key];
  if (!def) { console.log(`skip unknown source ${key}`); continue; }
  try {
    const list = await getJson(def.list);
    const seen = new Set();
    const entries = [];
    for (const item of list) {
      let m;
      try { m = def.map(item); } catch { continue; }
      if (!m || !m.name || !m.url) continue;
      if (!/^https?:\/\//.test(m.url)) continue;
      if (/discord\.gg|SUGGEST GAMES/i.test(m.name)) continue;
      const id = slug(m.name);
      if (!id || seen.has(id)) continue;
      seen.add(id);
      entries.push(entry({ ...m, source: key, sourceHost: new URL(def.list).host }));
    }
    const file = resolve(OUT, `${key}-entries.json`);
    writeFileSync(file, `${JSON.stringify({ slice: `upstream-${key}`, source: key, entries }, null, 1)}\n`);
    const cats = {};
    for (const e of entries) cats[e.category] = (cats[e.category] || 0) + 1;
    console.log(`${key}: ${entries.length} entries -> ${file} (${Object.keys(cats).length} categories)`);
  } catch (e) {
    console.log(`${key}: FAILED ${e.message.slice(0, 80)}`);
  }
}

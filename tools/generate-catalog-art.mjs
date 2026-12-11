// Generates original cover artwork for catalog entries that have no usable
// remote logo. Each icon is a deterministic SVG (same id -> same artwork) in
// the Aether Originals style: graphite field, one muted accent, orbit motif.
// Existing hand-made artwork in public/assets/catalog is never overwritten.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const GAMES_FILE = join(ROOT, 'data', 'games.json');
const ART_DIR = join(ROOT, 'public', 'assets', 'catalog');
const GENERATED_MARKER = 'AETHER-GENERATED-ART';
const ART_PREFIX = '/assets/catalog/';

const data = JSON.parse(readFileSync(GAMES_FILE, 'utf8'));
mkdirSync(ART_DIR, { recursive: true });

function effectiveId(item) {
  if (typeof item.id === 'string' && item.id) return item.id;
  const slug = String(item.name || 'entry').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'entry';
  return `${slug}-${createHash('sha256').update(String(item.url || item.name || '')).digest('hex').slice(0, 6)}`;
}

function monogram(item) {
  const words = String(item.name || '?').trim().split(/\s+/);
  return ((words[0]?.[0] || '?') + (words[1]?.[0] || '')).toUpperCase();
}

function displayName(name) {
  const text = String(name || 'Untitled').trim();
  return text.length > 24 ? `${text.slice(0, 23)}…` : text;
}

function artwork(item, id) {
  const digest = createHash('sha256').update(id).digest();
  const hue = (digest[0] * 256 + digest[1]) % 360;
  const angle = ((digest[2] * 256 + digest[3]) % 360) * Math.PI / 180;
  const accent = `hsl(${hue} 38% 62%)`;
  const accent2 = `hsl(${(hue + 40) % 360} 42% 48%)`;
  const dotX = (200 + Math.cos(angle) * 60).toFixed(1);
  const dotY = (116 + Math.sin(angle) * 60).toFixed(1);
  const title = String(item.name || 'Aether catalog entry').replace(/[<>&"]/g, '');
  const initials = monogram(item);
  const label = displayName(item.name).replace(/[<>&"]/g, '');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="240" viewBox="0 0 400 240" role="img" aria-label="${title} artwork">
  <title>${title} artwork</title>
  <metadata>${GENERATED_MARKER}</metadata>
  <defs>
    <linearGradient id="bg" x2="1" y2="1"><stop stop-color="#1a1e23"/><stop offset="1" stop-color="#0c0e11"/></linearGradient>
    <linearGradient id="ac" x2="1" y2="1"><stop stop-color="${accent}"/><stop offset="1" stop-color="${accent2}"/></linearGradient>
  </defs>
  <rect width="400" height="240" fill="url(#bg)"/>
  <circle cx="200" cy="116" r="78" fill="url(#ac)" opacity=".06"/>
  <circle cx="200" cy="116" r="60" fill="none" stroke="${accent}" opacity=".2"/>
  <ellipse cx="200" cy="116" rx="86" ry="30" fill="none" stroke="${accent}" opacity=".16" transform="rotate(-18 200 116)"/>
  <circle cx="${dotX}" cy="${dotY}" r="3.5" fill="${accent}"/>
  <path d="M24 45h43m-43 0v23m309 123h43m0 0v-23" fill="none" stroke="${accent}" opacity=".32"/>
  <text x="200" y="131" text-anchor="middle" fill="#e9edf0" font-family="Outfit,system-ui,sans-serif" font-size="50" font-weight="600" letter-spacing="3">${initials}</text>
  <text x="23" y="27" fill="#82909c" font-family="system-ui,sans-serif" font-size="9" font-weight="700" letter-spacing="2.5">AETHER / PLAY</text>
  <text x="200" y="214" text-anchor="middle" fill="#d8dee3" font-family="Outfit,system-ui,sans-serif" font-size="20" font-weight="600">${label}</text>
</svg>
`;
}

const summary = { kept: 0, existing: 0, generated: 0 };
const seen = new Set();
for (const item of [...(data.games || []), ...(data.apps || [])]) {
  const logo = typeof item.logo === 'string' ? item.logo : '';
  if (/^https?:\/\//i.test(logo)) { summary.kept++; continue; } // Real publisher artwork stays.
  const id = effectiveId(item);
  if (seen.has(id)) throw new Error(`Duplicate catalog id while generating art: ${id}`);
  seen.add(id);
  const file = join(ART_DIR, `${id}.svg`);
  const path = `${ART_PREFIX}${id}.svg`;
  if (logo.startsWith(ART_PREFIX) && existsSync(join(ROOT, 'public', logo))) { summary.existing++; continue; }
  if (existsSync(file)) {
    const source = readFileSync(file, 'utf8');
    if (!source.includes(GENERATED_MARKER)) { item.logo = path; summary.existing++; continue; } // Hand-made art wins.
  }
  writeFileSync(file, artwork(item, id));
  item.logo = path;
  summary.generated++;
}

writeFileSync(GAMES_FILE, `${JSON.stringify(data, null, 2)}\n`);
console.log(`catalog art: ${summary.generated} generated, ${summary.existing} existing local, ${summary.kept} remote kept`);

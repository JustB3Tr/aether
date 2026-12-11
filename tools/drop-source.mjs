#!/usr/bin/env node
// Drop catalog entries from a source that has no local copy.
//
// Some mirror hosts are too unreliable to depend on. Entries from such a source
// stay only when a copy already exists on disk (then the host no longer matters);
// the rest are removed from data/games.json and their empty directories deleted.
//
//   node tools/drop-source.mjs --source=velara [--dry-run]
import { readFileSync, writeFileSync, readdirSync, existsSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createHash } from 'node:crypto';

const ROOT = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const source = (args.find(a => a.startsWith('--source=')) || '').slice(9);
const dryRun = args.includes('--dry-run');
if (!source) { console.error('usage: node tools/drop-source.mjs --source=<name> [--dry-run]'); process.exit(1); }

const GAMES = join(ROOT, 'data', 'games.json');
const LOCAL = join(ROOT, 'aether', 'local', 'games');
const data = JSON.parse(readFileSync(GAMES, 'utf8'));

const slug = v => String(v || 'entry').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'entry';
const idOf = item => item.id || `${slug(item.name)}-${createHash('sha256').update(String(item.url || item.name || '')).digest('hex').slice(0, 6)}`;
const hasCopy = id => existsSync(join(LOCAL, id, 'index.html'));

const keep = [];
const removed = [];
const keptWithCopy = [];
for (const game of data.games) {
  if (game.source !== source) { keep.push(game); continue; }
  const id = idOf(game);
  if (hasCopy(id)) { keep.push(game); keptWithCopy.push(id); continue; }
  removed.push({ id, name: game.name });
  if (!dryRun) rmSync(join(LOCAL, id), { recursive: true, force: true });
}

if (!dryRun) {
  data.games = keep;
  writeFileSync(GAMES, `${JSON.stringify(data, null, 2)}\n`);
}

console.log(`${dryRun ? 'would remove' : 'removed'} ${removed.length} ${source} entries without a copy`);
console.log(`kept ${keptWithCopy.length} ${source} entries that already have a local copy`);
console.log(`catalog now ${data.games.length + data.apps.length} entries (${data.games.length} games)`);
for (const r of removed.slice(0, 10)) console.log(`  - ${r.name}`);

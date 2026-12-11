#!/usr/bin/env node
// One-off backfill: make already-mirrored games self-contained.
//
// Earlier mirror runs left same-origin absolute references ("/js/main.js") pointing
// at the app root, where they either 404 or resolve to the SPA shell. This walks
// existing manifests - including failed fetches - and rewrites each recorded
// same-origin URL to its local path (_root/<path> for out-of-root assets). Safe to
// re-run.
//
//   node tools/fix-mirror-paths.mjs [--root=aether/local/games] [--dry-run]
import { readFileSync, writeFileSync, readdirSync, existsSync, copyFileSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const outRoot = resolve(ROOT, (args.find(a => a.startsWith('--root=')) || '--root=aether/local/games').slice(7));

if (!existsSync(outRoot)) { console.log('no mirror directory'); process.exit(0); }

let games = 0, files = 0, rewritten = 0, indexes = 0;
for (const dir of readdirSync(outRoot, { withFileTypes: true })) {
  if (!dir.isDirectory()) continue;
  const manifestPath = join(outRoot, dir.name, 'manifest.json');
  if (!existsSync(manifestPath)) continue;
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));

  // The viewer always loads /local-games/<id>/, so an entry page named after an id
  // must also exist as index.html.
  const indexPath = join(outRoot, dir.name, 'index.html');
  if (!existsSync(indexPath) && manifest.entryUrl) {
    try {
      const rel = new URL(manifest.entryUrl).pathname.slice((manifest.rootPath || '/').length);
      const entryFile = join(outRoot, dir.name, ...rel.split('/'));
      if (rel && rel !== 'index.html' && existsSync(entryFile)) {
        if (!dryRun) copyFileSync(entryFile, indexPath);
        indexes++;
      }
    } catch { /* ignore malformed entry urls */ }
  }
  const rootPath = manifest.rootPath || '/';
  const origin = (() => { try { return new URL(manifest.entryUrl).origin; } catch { return null; } })();

  const pairs = new Map();
  const record = (rawUrl) => {
    if (!rawUrl) return;
    let u;
    try { u = new URL(rawUrl); } catch { return; }
    if (origin && u.origin !== origin) return;
    const rel = u.pathname.startsWith(rootPath) ? u.pathname.slice(rootPath.length) : `_root${u.pathname}`;
    if (!rel || rel.endsWith('/')) return;
    pairs.set(u.pathname, rel);
  };
  for (const f of manifest.files || []) record(f.url);
  for (const f of manifest.failures || []) record(f.url);
  if (!pairs.size) continue;

  games++;
  for (const file of manifest.files || []) {
    if (!/\.(html|css|js|json)$/i.test(file.path)) continue;
    const abs = join(outRoot, dir.name, ...file.path.split('/'));
    if (!existsSync(abs)) continue;
    let text = readFileSync(abs, 'utf8');
    const before = text;
    for (const [from, to] of pairs) text = text.split(from).join(to);
    if (text === before) continue;
    files++;
    rewritten += pairs.size;
    if (!dryRun) writeFileSync(abs, text);
  }
}
console.log(`${dryRun ? 'would rewrite' : 'rewrote'} ${files} files across ${games} games; ${indexes} index.html ${dryRun ? 'would be' : ''} created`);

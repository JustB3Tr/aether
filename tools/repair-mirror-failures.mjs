#!/usr/bin/env node
// Repair pass: fetch assets that failed during a mirror run.
//
// A crawl can 404 or time out on a same-origin asset. Those URLs are recorded in
// each manifest's `failures`, and after the path rewrite the page points at the
// local location where the file should be - so a missing file breaks the game.
// This retries every same-origin failure, saves it, and moves it into `files`.
//
//   node tools/repair-mirror-failures.mjs [--root=aether/local/games] [--dry-run]
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const outRoot = resolve(ROOT, (args.find(a => a.startsWith('--root=')) || '--root=aether/local/games').slice(7));
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

if (!existsSync(outRoot)) { console.log('no mirror directory'); process.exit(0); }

let saved = 0, stillMissing = 0, touched = 0;
const targets = [];

for (const dir of readdirSync(outRoot, { withFileTypes: true })) {
  if (!dir.isDirectory()) continue;
  const manifestPath = join(outRoot, dir.name, 'manifest.json');
  if (!existsSync(manifestPath)) continue;
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
  const rootPath = manifest.rootPath || '/';
  let origin;
  try { origin = new URL(manifest.entryUrl).origin; } catch { continue; }

  const keep = [];
  // An empty copy (no index page) is the common shape of a throttled run: retry the
  // entry document itself too, not just sub-resources.
  const hasIndex = manifest.files.some(f => f.path === 'index.html');
  if (!hasIndex && manifest.entryUrl) {
    targets.push({ manifest, manifestPath, dirName: dir.name, url: manifest.entryUrl, rel: 'index.html' });
  }
  for (const failure of manifest.failures) {
    let u;
    try { u = new URL(failure.url); } catch { keep.push(failure); continue; }
    if (u.origin !== origin) { keep.push(failure); continue; }
    const rel = u.pathname.startsWith(rootPath) ? u.pathname.slice(rootPath.length) : `_root${u.pathname}`;
    if (!rel || rel.endsWith('/')) { keep.push(failure); continue; }
    targets.push({ manifest, manifestPath, dirName: dir.name, url: failure.url, rel });
    keep.push(failure);
    manifest.failures = keep;
  }
  // keep array is shared by reference across pushes for this manifest
}

let cursor = 0;
async function worker() {
  while (cursor < targets.length) {
    const t = targets[cursor++];
    try {
      const res = await fetch(t.url, { headers: { 'user-agent': UA }, redirect: 'follow', signal: AbortSignal.timeout(30000) });
      if (!res.ok) { stillMissing++; continue; }
      const buf = Buffer.from(await res.arrayBuffer());
      const dest = join(outRoot, t.dirName, ...t.rel.split('/'));
      if (!dryRun) {
        mkdirSync(dirname(dest), { recursive: true });
        writeFileSync(dest, buf);
      }
      t.manifest.failures = t.manifest.failures.filter(f => f.url !== t.url);
      t.manifest.files.push({ path: t.rel, url: t.url, bytes: buf.length, type: res.headers.get('content-type') || '', repaired: true });
      t.manifest.bytes = (t.manifest.bytes || 0) + buf.length;
      saved++;
      touched.add?.(t.dirName);
    } catch { stillMissing++; }
  }
}
await Promise.all(Array.from({ length: 8 }, worker));

if (!dryRun) {
  const seen = new Set();
  for (const t of targets) { if (!seen.has(t.manifestPath)) { seen.add(t.manifestPath); writeFileSync(t.manifestPath, `${JSON.stringify(t.manifest, null, 1)}\n`); } }
}
console.log(`retried ${targets.length} failures: ${saved} repaired, ${stillMissing} still missing`);

#!/usr/bin/env node
// Delete empty or broken mirror copies so the next run crawls them again.
//
// A copy is "empty" when it has a manifest but no index.html, or fewer than two
// recorded files. Those usually come from throttling: the entry page timed out, so
// nothing was crawled. Repairing only the entry page leaves its assets missing, so
// it is cleaner to drop the directory and let the crawler redo it.
//
//   node tools/prune-empty-mirrors.mjs [--root=aether/local/games] [--dry-run]
import { readFileSync, readdirSync, existsSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const outRoot = resolve(ROOT, (args.find(a => a.startsWith('--root=')) || '--root=aether/local/games').slice(7));

if (!existsSync(outRoot)) { console.log('no mirror directory'); process.exit(0); }

const removed = [];
for (const dir of readdirSync(outRoot, { withFileTypes: true })) {
  if (!dir.isDirectory()) continue;
  const manifestPath = join(outRoot, dir.name, 'manifest.json');
  const indexPath = join(outRoot, dir.name, 'index.html');
  if (!existsSync(manifestPath)) continue;
  if (existsSync(indexPath)) {
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'));
    if ((manifest.files || []).length >= 2) continue;
  }
  removed.push(dir.name);
  if (!dryRun) rmSync(join(outRoot, dir.name), { recursive: true, force: true });
}
console.log(`${dryRun ? 'would remove' : 'removed'} ${removed.length} empty copies`);
for (const name of removed.slice(0, 20)) console.log(`  ${name}`);

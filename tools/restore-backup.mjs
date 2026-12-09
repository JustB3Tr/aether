#!/usr/bin/env node
// Offline restore for Aether 6.0 backups. Deliberately not an HTTP endpoint and not
// a shell wrapper: it copies a verified local snapshot into a target userdata folder.
//
//   node tools/restore-backup.mjs <backup-name> --confirm
//   node tools/restore-backup.mjs <backup-name> --confirm --target <userdata-dir>
//
// Stop Aether before restoring into a live data directory.
import { cp, mkdir, readFile, readdir, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { join, resolve } from 'node:path';

const root = resolve(import.meta.dirname, '..');
const usersDir = process.env.USERS_DIR ? resolve(process.env.USERS_DIR) : join(root, 'userdata');
const args = process.argv.slice(2);
const name = args.find(arg => !arg.startsWith('--'));
const confirmed = args.includes('--confirm');
const targetIndex = args.indexOf('--target');
const target = targetIndex >= 0 && args[targetIndex + 1] ? resolve(args[targetIndex + 1]) : usersDir;

if (!name || !confirmed) {
  console.error('Usage: node tools/restore-backup.mjs <backup-name> --confirm [--target <userdata-dir>]');
  process.exit(2);
}
if (!/^[A-Za-z0-9._-]+$/.test(name)) {
  console.error('Invalid backup name.');
  process.exit(2);
}

const backup = join(usersDir, 'backups', name);
let manifest;
try { manifest = JSON.parse(await readFile(join(backup, 'manifest.json'), 'utf8')); }
catch { console.error(`No manifest at ${join(backup, 'manifest.json')}`); process.exit(1); }

// Verify every file against the manifest digest before touching the target.
const hash = createHash('sha256');
const files = [];
async function walk(directory, prefix = '') {
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) await walk(join(directory, entry.name), relative);
    else if (entry.name !== 'manifest.json') files.push(relative);
  }
}
await walk(backup);
files.sort();
for (const relative of files) {
  const body = await readFile(join(backup, ...relative.split('/')));
  hash.update(relative).update(body);
}
const digest = hash.digest('hex');
if (manifest.sha256 && digest !== manifest.sha256) {
  console.error(`Checksum mismatch: manifest ${manifest.sha256}, files ${digest}. Nothing was restored.`);
  process.exit(1);
}
if (!manifest.sha256) console.warn('Manifest has no checksum; files were copied without verification.');

await mkdir(target, { recursive: true });
for (const relative of files) {
  const source = join(backup, ...relative.split('/'));
  const destination = join(target, ...relative.split('/'));
  await mkdir(join(destination, '..'), { recursive: true });
  await cp(source, destination, { force: true });
}
const info = await stat(target);
console.log(`Restored ${files.length} files from ${name} into ${target} (${info.isDirectory() ? 'directory ready' : 'unknown'}).`);
console.log('Start Aether and check /health before serving traffic.');

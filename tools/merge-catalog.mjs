#!/usr/bin/env node
// Merge candidate catalog entries into data/games.json.
//
// Input is one or more entry JSON files shaped either as an array of entries or
// as { entries: [...] } objects (the shape the builder/portal agents write).
// Each candidate becomes a { games: [...] } or { apps: [...] } record depending
// on its kind field. Existing data/games.json entries are preserved; candidates
// are deduplicated against them (by id, normalized url, and normalized name)
// and against each other. Nothing is ever removed.
//
//   node tools/merge-catalog.mjs --dry-run file1.json file2.json ...
//   node tools/merge-catalog.mjs file1.json file2.json ...
//
// Options:
//   --dry-run          report what would change without writing
//   --out=PATH         write the merged catalog here (default data/games.json)
//   --report=PATH      write a merge report (default .aether-6.0/merge-report.json)
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const GAMES_PATH = resolve(ROOT, 'data', 'games.json');

function parseArgs(argv) {
  const files = [];
  const options = { dryRun: false, out: GAMES_PATH, report: resolve(ROOT, '.aether-6.0', 'merge-report.json') };
  for (const arg of argv) {
    if (arg === '--dry-run') options.dryRun = true;
    else if (arg.startsWith('--out=')) options.out = resolve(ROOT, arg.slice(6));
    else if (arg.startsWith('--report=')) options.report = resolve(ROOT, arg.slice(9));
    else if (arg.startsWith('-')) throw new Error(`Unknown option: ${arg}`);
    else files.push(arg);
  }
  if (!files.length) throw new Error('Usage: node tools/merge-catalog.mjs [--dry-run] file1.json file2.json ...');
  return { files, options };
}

function normalizeUrl(value) {
  try {
    const url = new URL(value);
    url.hash = '';
    return url.href.replace(/\/$/, '').toLowerCase();
  } catch { return ''; }
}

function normalizeName(value) {
  return String(value || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function normalizeId(value) {
  return String(value || '').toLowerCase().trim();
}

function loadCandidates(files) {
  const all = [];
  for (const file of files) {
    const path = resolve(ROOT, file);
    const raw = JSON.parse(readFileSync(path, 'utf8'));
    let slice = 'unknown';
    let source = 'candidate';
    let entries = [];
    if (Array.isArray(raw)) entries = raw;
    else if (Array.isArray(raw.entries)) { entries = raw.entries; slice = raw.slice || slice; source = raw.source || source; }
    else throw new Error(`${file}: expected an array or { entries: [...] } object`);
    entries.forEach((entry, index) => all.push({ ...entry, __slice: entry.__slice || slice, __source: entry.__source || source, __file: file, __index: index }));
  }
  return all;
}

function slugify(value) {
  return String(value || 'entry').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'entry';
}

function assignId(entry) {
  if (typeof entry.id === 'string' && entry.id) return entry.id;
  const slug = slugify(entry.name || 'entry');
  return `${slug}-${createHash('sha256').update(String(entry.url || entry.name || '')).digest('hex').slice(0, 6)}`;
}

function main() {
  const { files, options } = parseArgs(process.argv.slice(2));
  const existing = JSON.parse(readFileSync(GAMES_PATH, 'utf8'));
  const existingGames = existing.games || [];
  const existingApps = existing.apps || [];

  const seenIds = new Set([...existingGames, ...existingApps].map(entry => normalizeId(entry.id)));
  const seenUrls = new Set([...existingGames, ...existingApps].map(entry => normalizeUrl(entry.url)).filter(Boolean));
  const seenNames = new Set([...existingGames, ...existingApps].map(entry => normalizeName(entry.name)).filter(Boolean));

  const candidates = loadCandidates(files);
  const addedRecords = { games: [], apps: [] };
  const rejected = [];
  const seenCandidateIds = new Set();
  const seenCandidateUrls = new Set();
  const seenCandidateNames = new Set();

  for (const candidate of candidates) {
    const name = String(candidate.name || '').trim();
    const url = String(candidate.url || '').trim();
    if (!name) { rejected.push({ slice: candidate.__slice, file: candidate.__file, index: candidate.__index, name, url, reason: 'missing name' }); continue; }
    if (!/^https?:\/\//i.test(url)) { rejected.push({ slice: candidate.__slice, file: candidate.__file, index: candidate.__index, name, url, reason: 'missing or non-http url' }); continue; }

    const id = assignId(candidate);
    const nUrl = normalizeUrl(url);
    const nName = normalizeName(name);

    if (seenIds.has(id) || seenCandidateIds.has(id)) { rejected.push({ slice: candidate.__slice, file: candidate.__file, name, url, reason: `duplicate id ${id}` }); continue; }
    if (nUrl && (seenUrls.has(nUrl) || seenCandidateUrls.has(nUrl))) { rejected.push({ slice: candidate.__slice, file: candidate.__file, name, url, reason: 'duplicate url' }); continue; }
    if (nName && (seenNames.has(nName) || seenCandidateNames.has(nName))) { rejected.push({ slice: candidate.__slice, file: candidate.__file, name, url, reason: 'duplicate name' }); continue; }

    const kind = candidate.kind === 'app' ? 'app' : 'game';
    const record = { ...candidate };
    delete record.__slice; delete record.__source; delete record.__file; delete record.__index;
    record.id = id;
    record.kind = kind;
    if (typeof record.checkedAt !== 'string') record.checkedAt = '2026-12-10';
    if (typeof record.access !== 'string') record.access = 'Free browser play';
    if (record.launch !== 'direct' && record.launch !== 'local') record.launch = 'proxy';

    seenIds.add(id); seenUrls.add(nUrl); seenNames.add(nName);
    seenCandidateIds.add(id); seenCandidateUrls.add(nUrl); seenCandidateNames.add(nName);
    addedRecords[kind === 'app' ? 'apps' : 'games'].push(record);
  }

  const merged = {
    games: [...existingGames, ...addedRecords.games],
    apps: [...existingApps, ...addedRecords.apps],
  };

  const report = {
    files,
    candidates: candidates.length,
    added: { games: addedRecords.games.length, apps: addedRecords.apps.length },
    rejected: rejected.length,
    rejectedDetail: rejected,
    totals: { games: merged.games.length, apps: merged.apps.length },
    dryRun: options.dryRun,
  };

  console.log(`candidates: ${candidates.length}`);
  console.log(`added: ${addedRecords.games.length} games, ${addedRecords.apps.length} apps`);
  console.log(`rejected: ${rejected.length}`);
  for (const reason of new Set(rejected.map(r => r.reason.split(' ')[0]))) {
    console.log(`  ${reason}: ${rejected.filter(r => r.reason.startsWith(reason)).length}`);
  }
  console.log(`merged totals: ${merged.games.length} games, ${merged.apps.length} apps (${merged.games.length + merged.apps.length} entries)`);

  if (options.dryRun) { console.log('dry run - nothing written'); }
  else {
    writeFileSync(options.out, `${JSON.stringify(merged, null, 2)}\n`);
    console.log(`wrote ${options.out}`);
  }
  mkdirSync(dirname(options.report), { recursive: true });
  writeFileSync(options.report, `${JSON.stringify(report, null, 2)}\n`);
  console.log(`report: ${options.report}`);
}

main();

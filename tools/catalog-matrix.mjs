#!/usr/bin/env node
// Generates the Aether 6.0 catalog matrix: one row per catalog entry x loading
// method x applicable platform x deployment mode. Observed results are merged from
// docs/aether-6.0/matrix-observations.json; everything else is explicitly unverified.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { createCatalog } from '../server/catalog.js';

const root = resolve(import.meta.dirname, '..');
const gamesData = JSON.parse(readFileSync(join(root, 'data', 'games.json'), 'utf8'));
const observations = existsSync(join(root, 'docs', 'aether-6.0', 'matrix-observations.json'))
  ? JSON.parse(readFileSync(join(root, 'docs', 'aether-6.0', 'matrix-observations.json'), 'utf8'))
  : {};
const dir = mkdtempSync(join(tmpdir(), 'aether-matrix-'));
const catalog = createCatalog({ gamesData, usersDir: dir, deployment: 'hosted' });
await catalog.initialize();
const items = catalog.allItems();
rmSync(dir, { recursive: true, force: true });

const header = ['game_id', 'name', 'kind', 'source', 'provenance', 'launch', 'platform', 'mode', 'method', 'date_checked', 'load_outcome', 'time_to_playable_s', 'input_verified', 'save_behavior', 'evidence_path', 'failure_reason', 'disposition'];
const rows = [header];
const escape = value => {
  const text = String(value ?? '');
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

for (const item of items) {
  if (item.availability === 'quarantined') {
    rows.push([item.id, item.name, item.kind, item.source, item.sourceUrl || '', item.launch || '', 'all', 'both', 'none', item.checkedAt || '', 'quarantined', '', 'no', 'n/a', '', item.quarantine?.reason || item.override?.reason || 'quarantined', 'quarantined']);
    continue;
  }
  const platforms = Array.isArray(item.devices) && item.devices.length ? item.devices : ['Desktop'];
  for (const mode of ['hosted', 'local']) {
    // Methods are derived per deployment: proxy launches only exist in local mode.
    const methods = [];
    if (item.canEmbed) methods.push('direct-embed');
    if (mode === 'local' && ['proxy', 'rammer'].includes(item.launch)) methods.push('proxy');
    if (item.directLink) methods.push('external-link');
    for (const method of methods) {
      for (const platform of platforms) {
        const key = `${item.id}|${method}|${platform}|${mode}`;
        const observed = observations[key];
        rows.push([
          item.id, item.name, item.kind, item.source, item.sourceUrl || item.url || '', item.launch || '',
          platform, mode, method, observed?.date || item.checkedAt || '',
          observed?.load_outcome || 'unverified',
          observed?.time_to_playable_s ?? '',
          observed?.input_verified || 'no',
          observed?.save_behavior || 'n/a',
          observed?.evidence_path || '',
          observed?.failure_reason || '',
          observed ? (observed.disposition || 'tested') : 'shipped-unverified',
        ]);
      }
    }
  }
}

const output = join(root, 'docs', 'aether-6.0', 'game-matrix.csv');
writeFileSync(output, rows.map(row => row.map(escape).join(',')).join('\n') + '\n');
console.log(`Wrote ${rows.length - 1} rows for ${items.length} catalog entries to ${output}`);

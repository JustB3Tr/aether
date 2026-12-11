import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCatalog } from '../server/catalog.js';

const gamesData = {
  games: [
    { id: 'good', name: 'Good Game', url: 'https://example.com/good', logo: 'https://example.com/good.png', launch: 'direct', source: 'Example', httpStatus: 200 },
    { id: 'twins', name: 'Twin One', url: 'https://example.com/twin', logo: '', launch: 'proxy', source: 'Example' },
    { id: 'twins', name: 'Twin Two', url: 'https://example.com/other', logo: '', launch: 'proxy', source: 'Example' },
    { name: 'No Id Game', url: 'https://example.com/no-id', logo: '', launch: 'proxy', source: 'Example' },
    { id: 'bad', name: 'Bad', url: 'nonsense', logo: '', launch: 'proxy' },
  ],
  apps: [
    { id: 'app-one', name: 'App One', url: 'https://example.com/app', logo: '/assets/catalog/app-one.svg', launch: 'direct' },
  ],
};

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'aether-catalog-'));
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

test('duplicate ids are quarantined and missing ids are generated deterministically', async () => {
  const { dir, cleanup } = setup();
  try {
    const catalog = createCatalog({ gamesData, usersDir: dir, deployment: 'hosted' });
    await catalog.initialize();
    const twins = catalog.allItems().filter(item => item.id === 'twins');
    assert.equal(twins.length, 2);
    assert.equal(twins[1].quarantine.code, 'duplicate-id');
    const generated = catalog.allItems().find(item => item.name === 'No Id Game');
    assert.match(generated.id, /^no-id-game-[a-f0-9]{6}$/);
    const reopened = createCatalog({ gamesData, usersDir: dir, deployment: 'hosted' });
    await reopened.initialize();
    assert.equal(reopened.allItems().find(item => item.name === 'No Id Game').id, generated.id, 'the generated id is stable');
  } finally { cleanup(); }
});

test('admin overrides are allowlisted and merged over the base entry', async () => {
  const { dir, cleanup } = setup();
  try {
    const catalog = createCatalog({ gamesData, usersDir: dir, deployment: 'hosted' });
    await catalog.initialize();
    const updated = await catalog.setOverride('good', {
      featured: true, category: 'Puzzle', description: 'A fine game', bogus: 'ignored',
    }, 'admin-1');
    assert.equal(updated.featured, true);
    assert.equal(updated.category, 'Puzzle');
    assert.equal(updated.override.bogus, undefined);
    assert.equal(updated.override.updatedBy, 'admin-1');
    assert.ok(updated.override.updatedAt);
    assert.equal(catalog.overrides().overrides.good.featured, true);
  } finally { cleanup(); }
});

test('an override cannot resurrect a naturally unavailable entry but can quarantine a good one', async () => {
  const { dir, cleanup } = setup();
  try {
    const catalog = createCatalog({ gamesData, usersDir: dir, deployment: 'hosted' });
    await catalog.initialize();
    const bad = await catalog.setOverride('bad', { quarantined: false });
    assert.equal(bad.availability, 'quarantined', 'the base quarantine still wins');
    assert.equal(catalog.publicItems().some(item => item.id === 'bad'), false);

    await catalog.setOverride('good', { quarantined: true });
    assert.equal(catalog.publicItems().some(item => item.id === 'good'), false);
    assert.equal(catalog.allItems().find(item => item.id === 'good').availability, 'quarantined');
    await catalog.setOverride('good', { quarantined: false });
    assert.equal(catalog.publicItems().some(item => item.id === 'good'), true);
  } finally { cleanup(); }
});

test('kind filters, summary digests and unknown lookups behave', async () => {
  const { dir, cleanup } = setup();
  try {
    const catalog = createCatalog({ gamesData, usersDir: dir, deployment: 'hosted', proxyAvailable: true });
    await catalog.initialize();
    assert.deepEqual(catalog.publicItems({ kind: 'app' }).map(item => item.id), ['app-one']);
    assert.ok(catalog.publicItems({ kind: 'game' }).every(item => item.kind === 'game'));
    assert.equal(catalog.allItems({ kind: 'app' }).length, 1);
    assert.equal(catalog.get('missing-entry'), null);
    const summary = catalog.summary();
    assert.equal(summary.total, gamesData.games.length + gamesData.apps.length);
    assert.equal(summary.games, gamesData.games.length);
    assert.equal(summary.apps, 1);
    assert.match(summary.digest, /^[a-f0-9]{16}$/);

    const reopened = createCatalog({ gamesData, usersDir: dir, deployment: 'hosted', proxyAvailable: true });
    await reopened.initialize();
    assert.equal(reopened.summary().digest, summary.digest, 'the digest only depends on the catalog ids');
  } finally { cleanup(); }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCatalog } from '../server/catalog.js';

const gamesData = {
  games: [
    { id: 'aether-snake', name: 'Snake', url: '/arcade/index.html?game=snake', logo: '/arcade/covers/snake.svg', launch: 'local', local: true, source: 'Aether Originals', httpStatus: 200 },
    { id: 'kept-game', name: 'Kept Game', url: 'https://example.com/game', logo: 'https://example.com/logo.png', launch: 'direct', source: 'Example', httpStatus: 200, category: 'Arcade', featured: true },
    { id: 'duplicate', name: 'Duplicate', url: 'https://example.com/game/', logo: 'https://example.com/logo2.png', launch: 'direct', source: 'Example', httpStatus: 200 },
    { id: 'bad-url', name: 'Bad URL', url: 'not-a-url', logo: '', launch: 'proxy', source: 'Unknown' },
    { id: 'legacy-art', name: 'Legacy Art', url: 'https://example.org/game', logo: '/logos/old.png', launch: 'proxy', source: 'Legacy', httpStatus: 200 },
  ],
  apps: [],
};

test('catalog quarantines duplicate and invalid entries, restores local originals', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'aether-catalog-'));
  try {
    const catalog = createCatalog({ gamesData, usersDir: dir, deployment: 'hosted' });
    await catalog.initialize();
    // Local originals are no longer quarantined; they are available as 'local'
    assert.equal(catalog.get('aether-snake').quarantine, undefined);
    assert.equal(catalog.get('aether-snake').availability, 'local');
    assert.equal(catalog.get('duplicate').quarantine.code, 'duplicate-url');
    assert.equal(catalog.get('bad-url').quarantine.code, 'invalid-url');
    assert.equal(catalog.get('kept-game').quarantine, undefined);
    assert.equal(catalog.get('legacy-art').artwork.status, 'monogram');
    assert.equal(catalog.get('kept-game').availability, 'direct-embed-unverified');
    assert.equal(catalog.allItems().length, 5, 'no record is deleted');
    // publicItems now includes the local original
    assert.equal(catalog.publicItems().length, 3);
    const summary = catalog.summary();
    assert.equal(summary.total, 5);
    assert.equal(summary.availability.quarantined, 2);
    assert.equal(summary.availability.local, 1);
    assert.equal(summary.availability['direct-embed-unverified'], 1);
    assert.equal(summary.availability['link-only'], 1);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('proxy availability follows the installed proxy, not the deployment name', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'aether-catalog-'));
  try {
    const slim = createCatalog({ gamesData, usersDir: dir, deployment: 'hosted' });
    await slim.initialize();
    assert.equal(slim.get('legacy-art').availability, 'link-only');
    assert.equal(slim.get('legacy-art').canProxy, false);
    const hosted = createCatalog({ gamesData, usersDir: dir, deployment: 'hosted', proxyAvailable: true });
    await hosted.initialize();
    assert.equal(hosted.get('legacy-art').availability, 'proxy');
    assert.equal(hosted.get('legacy-art').canProxy, true);
    assert.equal(hosted.get('kept-game').availability, 'proxy', 'direct embeds are proxied when the proxy is installed');
    assert.equal(hosted.get('kept-game').canProxy, true);
    const local = createCatalog({ gamesData, usersDir: dir, deployment: 'local', proxyAvailable: true });
    await local.initialize();
    assert.equal(local.get('legacy-art').canProxy, true);
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test('admin overrides quarantine and restore entries persistently', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'aether-catalog-'));
  try {
    const catalog = createCatalog({ gamesData, usersDir: dir, deployment: 'hosted' });
    await catalog.initialize();
    const updated = await catalog.setOverride('kept-game', { quarantined: true, reason: 'Reported broken' }, 'admin-1');
    assert.equal(updated.availability, 'quarantined');
    assert.equal(updated.override.reason, 'Reported broken');
    assert.equal(catalog.publicItems().find(item => item.id === 'kept-game'), undefined);

    // A fresh instance reads the same override from disk.
    const reopened = createCatalog({ gamesData, usersDir: dir, deployment: 'hosted' });
    await reopened.initialize();
    assert.equal(reopened.get('kept-game').availability, 'quarantined');
    await reopened.setOverride('kept-game', { quarantined: false, reason: '' }, 'admin-1');
    assert.equal(reopened.get('kept-game').availability, 'direct-embed-unverified');
    await assert.doesNotReject(reopened.setOverride('missing-entry', { quarantined: true }).then(() => { throw new Error('should not resolve'); }, error => { if (error.status !== 404) throw error; }));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

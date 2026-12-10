import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createReportService } from '../server/reports.js';

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'aether-reports-'));
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

test('reports persist, paginate newest-first and resolve', async () => {
  const { dir, cleanup } = setup();
  try {
    const reports = createReportService({ usersDir: dir, now: () => Date.UTC(2026, 0, 1) });
    await reports.initialize();

    const first = await reports.add({ gameId: 'game-1', reason: 'broken', details: 'bad\u0000thing', accountId: 'acct-1' });
    assert.equal(first.id, 1);
    assert.equal(first.reason, 'broken');
    assert.equal(first.details, 'bad thing');
    assert.equal(first.accountId, 'acct-1');
    assert.equal(first.status, 'open');

    const second = await reports.add({ gameId: 'x'.repeat(200), reason: 'nonsense', details: 'y'.repeat(2000) });
    assert.equal(second.reason, 'other');
    assert.equal(second.gameId.length, 120);
    assert.equal(second.details.length, 1000);
    assert.equal(second.accountId, null);

    let page = await reports.list({ status: 'open', page: 1, limit: 1 });
    assert.equal(page.total, 2);
    assert.equal(page.limit, 1);
    assert.equal(page.reports[0].id, 2, 'newest report is first');
    page = await reports.list({ page: -5, limit: 1000 });
    assert.equal(page.page, 1);
    assert.equal(page.limit, 100);
    assert.equal(page.reports.length, 2);

    const resolved = await reports.resolve(first.id, { status: 'dismissed', resolution: 'not a bug' });
    assert.equal(resolved.status, 'dismissed');
    assert.equal(resolved.resolution, 'not a bug');
    assert.equal(reports.openCount, 1);
    await assert.rejects(reports.resolve(999), error => error.status === 404);

    const reloaded = createReportService({ usersDir: dir });
    await reloaded.initialize();
    assert.equal((await reloaded.list()).total, 2);
  } finally { cleanup(); }
});

test('report ids recover from a stored document without nextId', async () => {
  const { dir, cleanup } = setup();
  try {
    mkdirSync(join(dir, 'system'), { recursive: true });
    writeFileSync(join(dir, 'system', 'reports.json'), JSON.stringify({
      schemaVersion: 1,
      reports: [{ id: 7, gameId: 'old', reason: 'other', details: '', accountId: null, at: '2026-01-01T00:00:00.000Z', status: 'open', resolution: null }],
    }));
    const reports = createReportService({ usersDir: dir });
    await reports.initialize();
    const added = await reports.add({ gameId: 'new', reason: 'broken' });
    assert.equal(added.id, 8);
  } finally { cleanup(); }
});

test('the report store keeps only the newest 5,000 entries', async () => {
  const { dir, cleanup } = setup();
  try {
    mkdirSync(join(dir, 'system'), { recursive: true });
    const reports = Array.from({ length: 5000 }, (_, index) => ({
      id: index + 1, gameId: 'g', reason: 'other', details: '', accountId: null,
      at: '2026-01-01T00:00:00.000Z', status: 'open', resolution: null,
    }));
    writeFileSync(join(dir, 'system', 'reports.json'), JSON.stringify({ schemaVersion: 1, nextId: 5001, reports }));
    const service = createReportService({ usersDir: dir });
    await service.initialize();
    await service.add({ gameId: 'newest', reason: 'broken' });

    const first = await service.list({ limit: 100, page: 1 });
    assert.equal(first.total, 5000);
    assert.equal(first.reports[0].id, 5001);
    const last = await service.list({ limit: 100, page: 50 });
    assert.equal(last.reports.at(-1).id, 2, 'the oldest report was evicted');
  } finally { cleanup(); }
});

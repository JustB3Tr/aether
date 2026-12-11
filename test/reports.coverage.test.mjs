import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createReportService } from '../server/reports.js';

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'aether-reports-'));
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

test('report listing filters by status and handles pages past the end', async () => {
  const { dir, cleanup } = setup();
  try {
    const reports = createReportService({ usersDir: dir });
    await reports.initialize();
    for (const reason of ['broken', 'unlicensed', 'inappropriate']) await reports.add({ gameId: 'g', reason });
    await reports.resolve(1, { status: 'dismissed' });

    const open = await reports.list({ status: 'open' });
    assert.equal(open.total, 2);
    assert.ok(open.reports.every(report => report.status === 'open'));
    const dismissed = await reports.list({ status: 'dismissed' });
    assert.equal(dismissed.total, 1);
    assert.equal(dismissed.reports[0].id, 1);
    const pastEnd = await reports.list({ page: 99, limit: 10 });
    assert.equal(pastEnd.total, 3);
    assert.deepEqual(pastEnd.reports, []);
    assert.equal((await reports.list({ limit: -1 })).limit, 1, 'negative limits clamp to one');
    assert.equal((await reports.list({ limit: 0 })).limit, 25, 'zero falls back to the default');
    assert.equal(reports.openCount, 2);
  } finally { cleanup(); }
});

test('resolving a report normalizes the status and bounds the resolution text', async () => {
  const { dir, cleanup } = setup();
  try {
    const reports = createReportService({ usersDir: dir });
    await reports.initialize();
    const report = await reports.add({ gameId: 'g', reason: 'other' });
    const resolved = await reports.resolve(report.id, { status: 'not-a-status', resolution: 'x'.repeat(1000) });
    assert.equal(resolved.status, 'resolved');
    assert.equal(resolved.resolution.length, 500);
    assert.ok(resolved.resolvedAt);
    assert.equal(reports.openCount, 0);
    const dismissed = await reports.resolve(report.id, { status: 'dismissed' });
    assert.equal(dismissed.status, 'dismissed');
    await assert.rejects(reports.resolve('not-a-number'), error => error.status === 404);
  } finally { cleanup(); }
});

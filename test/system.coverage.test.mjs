import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createFlags } from '../server/flags.js';
import { createAuditLog } from '../server/audit.js';
import { createAnalytics } from '../server/analytics.js';

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'aether-system-'));
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

test('flags ignore unknown keys and non-boolean values, and persist across instances', async () => {
  const { dir, cleanup } = setup();
  try {
    const flags = createFlags({ usersDir: dir });
    await flags.initialize();
    assert.deepEqual(flags.get(), { maintenance: false, registrations: true, browser: true, party: false });

    const updated = await flags.set({ maintenance: true, browser: 'no', extra: true, party: true });
    assert.equal(updated.maintenance, true);
    assert.equal(updated.browser, true, 'a string is not a boolean patch');
    assert.equal(updated.party, true);
    assert.equal('extra' in updated, false);

    const reopened = createFlags({ usersDir: dir });
    await reopened.initialize();
    assert.equal(reopened.get().maintenance, true);
    assert.deepEqual(reopened.defaults(), { maintenance: false, registrations: true, browser: true, party: false });
    const snapshot = reopened.get();
    snapshot.maintenance = false;
    assert.equal(reopened.get().maintenance, true, 'get() returns a copy');
  } finally { cleanup(); }
});

test('audit entries redact sensitive detail fields and list newest first', async () => {
  const { dir, cleanup } = setup();
  try {
    const audit = createAuditLog({ usersDir: dir, now: () => 1000 });
    audit.record({
      action: 'first.action',
      actor: 'actor-1',
      detail: {
        password: 'secret', tokenHash: 'abc', cookie: 'x', keep: 'ok',
        nested: { ignored: true }, list: [1, 'two'], long: 'z'.repeat(300), count: 3, flag: false,
      },
    });
    audit.record({ action: 'second.action' });
    await audit.flush();

    const page = await audit.list({ page: 1, limit: 1 });
    assert.equal(page.total, 2);
    assert.equal(page.limit, 1);
    assert.equal(page.entries[0].action, 'second.action');
    const all = await audit.list();
    const detail = all.entries[1].detail;
    assert.deepEqual(detail, { keep: 'ok', list: [1, 'two'], long: 'z'.repeat(200), count: 3, flag: false });
    assert.equal(all.entries[1].actor, 'actor-1');
  } finally { cleanup(); }
});

test('audit rotation keeps prior files and skips corrupt lines', async () => {
  const { dir, cleanup } = setup();
  try {
    const system = join(dir, 'system');
    mkdirSync(system, { recursive: true });
    const file = join(system, 'audit.jsonl');
    writeFileSync(file, `{"action":"oldest-valid"}\n${'x'.repeat(5 * 1024 * 1024)}`);
    writeFileSync(`${file}.1`, 'not json\n{"action":"older-valid"}\n');

    const audit = createAuditLog({ usersDir: dir, now: () => 2000 });
    audit.record({ action: 'newest-valid' });
    await audit.flush();

    assert.ok(existsSync(`${file}.1`), 'the oversized log was rotated');
    assert.ok(existsSync(`${file}.2`), 'the previous generation was shifted');
    assert.match(readFileSync(file, 'utf8'), /newest-valid/);
    assert.equal(readFileSync(file, 'utf8').trim().split('\n').length, 1);

    const listed = await audit.list({ limit: 1000 });
    assert.equal(listed.limit, 200, 'the page size is capped');
    assert.deepEqual(listed.entries.map(entry => entry.action), ['newest-valid', 'oldest-valid', 'older-valid']);
  } finally { cleanup(); }
});

test('analytics counts valid launches, ranks games and prunes old days', async () => {
  let clock = Date.UTC(2026, 5, 1);
  const { dir, cleanup } = setup();
  try {
    const analytics = createAnalytics({ usersDir: dir, now: () => clock });
    await analytics.initialize();
    analytics.gameLaunch('snake');
    analytics.gameLaunch('snake');
    analytics.gameLaunch('tetris');
    analytics.gameLaunch('');
    analytics.gameLaunch(null);
    analytics.signup();

    const snapshot = analytics.snapshot();
    assert.equal(snapshot.gamesOpened, 3);
    assert.equal(snapshot.signups, 1);
    assert.deepEqual(snapshot.topGames, [{ id: 'snake', count: 2 }, { id: 'tetris', count: 1 }]);
    assert.deepEqual(snapshot.days, { '2026-06-01': { events: 4 } });
    await analytics.flush();

    clock += 91 * 24 * 60 * 60 * 1000;
    await analytics.prune();
    const reopened = createAnalytics({ usersDir: dir, now: () => clock });
    await reopened.initialize();
    assert.deepEqual(reopened.snapshot().days, {}, 'days older than the retention window are gone');
    assert.equal(reopened.snapshot().gamesOpened, 3, 'aggregate counters survive');
  } finally { cleanup(); }
});

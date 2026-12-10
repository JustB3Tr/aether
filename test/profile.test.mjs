import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readdirSync, writeFileSync, readFileSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createProfileService, validProfileId } from '../server/profile.js';

const UUID = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'aether-profile-'));
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

test('legacy v2 profiles are read without rewriting saves', async () => {
  const { dir, cleanup } = setup();
  try {
    const legacy = { uuid: UUID, version: 2, created: '2025-01-01T00:00:00.000Z', updated: '2025-01-02T00:00:00.000Z', saves: { 'aether.arcade.snake': { best: 12, rounds: 3, wins: 0 }, '__meta__favorites': ['snake'] } };
    writeFileSync(join(dir, `${UUID}.json`), JSON.stringify(legacy));
    const before = readFileSync(join(dir, `${UUID}.json`), 'utf8');
    const profiles = createProfileService({ usersDir: dir });
    await profiles.initialize();
    const profile = await profiles.readProfile(UUID);
    assert.equal(profile.saves['aether.arcade.snake'].best, 12);
    assert.deepEqual(profile.saves.__meta__favorites, ['snake']);
    assert.equal(profile.schemaVersion, 3);
    assert.deepEqual(profile.saveMeta, {});
    assert.equal(readFileSync(join(dir, `${UUID}.json`), 'utf8'), before, 'reading is not a migration write');
  } finally { cleanup(); }
});

test('per-key conflict rule keeps the newest timestamp', async () => {
  const { dir, cleanup } = setup();
  try {
    const profiles = createProfileService({ usersDir: dir });
    const account = { id: 'acct-1', profileId: UUID };
    await profiles.ensureProfile(account);
    await profiles.applyChanges(UUID, { key: { value: 'newer', updatedAt: 200 } }, 'client-a');
    const file = join(dir, `${UUID}.json`);
    const mtimeBeforeReject = statSync(file, { bigint: true }).mtimeNs;
    let result = await profiles.applyChanges(UUID, { key: { value: 'older', updatedAt: 100 } }, 'client-b');
    assert.deepEqual(result.rejected, ['key']);
    assert.equal(statSync(file, { bigint: true }).mtimeNs, mtimeBeforeReject, 'a fully rejected sync does not rewrite the file');
    assert.equal(result.profile.saves.key, 'newer');
    result = await profiles.applyChanges(UUID, { key: { value: 'newest', updatedAt: 300 }, other: { value: 1, updatedAt: 300 } }, 'client-c');
    assert.deepEqual(result.applied.sort(), ['key', 'other']);
    assert.equal(result.profile.saves.key, 'newest');
    // Equal timestamps keep the server value (idempotent retries).
    result = await profiles.applyChanges(UUID, { key: { value: 'tie', updatedAt: 300 } }, 'client-d');
    assert.equal(result.profile.saves.key, 'newest');
  } finally { cleanup(); }
});

test('legacy import is idempotent, dry-runnable and cross-account safe', async () => {
  const { dir, cleanup } = setup();
  try {
    writeFileSync(join(dir, `${OTHER}.json`), JSON.stringify({ uuid: OTHER, version: 2, created: '2025-01-01T00:00:00.000Z', saves: { legacy: { keep: true } } }));
    const profiles = createProfileService({ usersDir: dir });
    const accountA = { id: 'acct-a', profileId: UUID };
    const accountB = { id: 'acct-b', profileId: '33333333-3333-4333-8333-333333333333' };
    const preview = await profiles.claimLegacy(accountA, OTHER, { dryRun: true });
    assert.equal(preview.saveCount, 1);
    assert.equal(preview.alreadyImported, false);
    assert.equal(await profiles.readProfile(accountA.profileId), null, 'dry run writes nothing');

    const first = await profiles.claimLegacy(accountA, OTHER);
    assert.equal(first.imported, 1);
    assert.deepEqual((await profiles.readProfile(accountA.profileId)).saves.legacy, { keep: true });
    assert.ok((await profiles.readProfile(OTHER)).saves.legacy, 'source profile is preserved');

    const second = await profiles.claimLegacy(accountA, OTHER);
    assert.equal(second.alreadyImported, true);
    await assert.rejects(profiles.claimLegacy(accountB, OTHER), /already been imported/);
  } finally { cleanup(); }
});

test('startup indexes every existing profile and its bytes', async () => {
  const { dir, cleanup } = setup();
  try {
    const ids = Array.from({ length: 80 }, (_, index) => `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`);
    let expectedBytes = 0;
    for (const id of ids) {
      const body = JSON.stringify({ uuid: id, version: 3, saves: {}, saveMeta: {} });
      writeFileSync(join(dir, `${id}.json`), body);
      expectedBytes += Buffer.byteLength(body);
    }
    const profiles = createProfileService({ usersDir: dir });
    const stats = await profiles.storageStats();
    assert.equal(stats.profiles, ids.length);
    assert.equal(stats.bytes, expectedBytes);
  } finally { cleanup(); }
});

test('limits and profile ids are validated', async () => {
  const { dir, cleanup } = setup();
  try {
    assert.equal(validProfileId(UUID), true);
    assert.equal(validProfileId('../../etc/passwd'), false);
    const profiles = createProfileService({ usersDir: dir });
    await profiles.ensureProfile({ id: 'acct', profileId: UUID });
    await assert.rejects(profiles.applyChanges(UUID, { ['x'.repeat(257)]: { value: 1 } }), /1 to 256/);
    await assert.rejects(profiles.applyChanges(UUID, { ['__proto__']: { value: 1 } }), /reserved/);
    await assert.rejects(profiles.applyChanges(UUID, { ok: 'x'.repeat(2 * 1024 * 1024 + 10) }), /2 MiB/);
    assert.deepEqual(readdirSync(dir).filter(name => name.endsWith('.tmp')), []);
  } finally { cleanup(); }
});

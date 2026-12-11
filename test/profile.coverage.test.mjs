import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createProfileService } from '../server/profile.js';

const UUID = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';
const MISSING = '33333333-3333-4333-8333-333333333333';
const FOREIGN = '44444444-4444-4444-8444-444444444444';

function setup(now = Date.now) {
  const dir = mkdtempSync(join(tmpdir(), 'aether-profile-'));
  return {
    dir,
    profiles: createProfileService({ usersDir: dir, now }),
    cleanup: () => rmSync(dir, { recursive: true, force: true }),
  };
}

test('raw changes use the server clock and a null value deletes the save', async () => {
  let clock = 5000;
  const { profiles, cleanup } = setup(() => clock);
  try {
    const account = { id: 'acct-raw', profileId: UUID };
    await profiles.ensureProfile(account);
    let result = await profiles.applyChanges(UUID, { raw: 42 });
    assert.deepEqual(result.applied, ['raw']);
    assert.equal(result.profile.saves.raw, 42);
    assert.equal(result.profile.saveMeta.raw.updatedAt, 5000);

    clock = 6000;
    result = await profiles.applyChanges(UUID, { raw: null });
    assert.deepEqual(result.applied, ['raw']);
    assert.equal(result.profile.saves.raw, undefined);
    assert.equal(result.profile.saveMeta.raw.updatedAt, 6000);
    assert.equal((await profiles.readProfile(UUID)).saves.raw, undefined);
  } finally { cleanup(); }
});

test('clearing a profile empties its saves and reports whether it existed', async () => {
  const { profiles, cleanup } = setup();
  try {
    assert.equal(await profiles.clearProfile(MISSING), false);
    await profiles.ensureProfile({ id: 'acct-clear', profileId: UUID });
    await profiles.applyChanges(UUID, { keep: { value: 1, updatedAt: 1 } });
    assert.equal(await profiles.clearProfile(UUID), true);
    const cleared = await profiles.readProfile(UUID);
    assert.deepEqual(cleared.saves, {});
    assert.deepEqual(cleared.saveMeta, {});
  } finally { cleanup(); }
});

test('ensureProfile adopts a legacy profile with no account id', async () => {
  const { dir, profiles, cleanup } = setup();
  try {
    writeFileSync(join(dir, `${UUID}.json`), JSON.stringify({ uuid: UUID, version: 3, saves: { legacy: true } }));
    const adopted = await profiles.ensureProfile({ id: 'acct-adopt', profileId: UUID });
    assert.equal(adopted.accountId, 'acct-adopt');
    assert.equal(JSON.parse(readFileSync(join(dir, `${UUID}.json`), 'utf8')).accountId, 'acct-adopt');
  } finally { cleanup(); }
});

test('checksums are stable across key order and change with content', () => {
  const { profiles, cleanup } = setup();
  try {
    const a = profiles.checksum({ alpha: 1, beta: { nested: [1, 2] } });
    const b = profiles.checksum({ beta: { nested: [1, 2] }, alpha: 1 });
    assert.equal(a, b);
    assert.notEqual(a, profiles.checksum({ alpha: 1, beta: { nested: [2, 1] } }));
  } finally { cleanup(); }
});

test('a corrupt profile document fails closed with a 503', async () => {
  const { dir, profiles, cleanup } = setup();
  try {
    writeFileSync(join(dir, `${UUID}.json`), '{this is not json');
    await assert.rejects(profiles.readProfile(UUID), error => error.status === 503);
  } finally { cleanup(); }
});

test('legacy import rejects invalid keys, missing profiles and foreign ownership', async () => {
  const { dir, profiles, cleanup } = setup();
  try {
    const account = { id: 'acct-import', profileId: UUID };
    await profiles.ensureProfile(account);
    await assert.rejects(profiles.claimLegacy(account, 'not-a-uuid'), error => error.status === 400);
    await assert.rejects(profiles.claimLegacy(account, MISSING), error => error.status === 404);
    writeFileSync(join(dir, `${FOREIGN}.json`), JSON.stringify({ uuid: FOREIGN, version: 3, accountId: 'someone-else', saves: {} }));
    await assert.rejects(profiles.claimLegacy(account, FOREIGN), error => error.status === 403);
  } finally { cleanup(); }
});

test('a profile cannot be persisted beyond the save-key limit', async () => {
  const { profiles, cleanup } = setup();
  try {
    const profile = await profiles.ensureProfile({ id: 'acct-keys', profileId: UUID });
    const saves = Object.fromEntries(Array.from({ length: 2001 }, (_, index) => [`key-${index}`, index]));
    await assert.rejects(profiles.persistProfile({ ...profile, saves }), /2,000 save key/);
  } finally { cleanup(); }
});

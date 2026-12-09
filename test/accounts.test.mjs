import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAccounts, hashPassword, verifyPassword, normalizeEmail, validEmail, validatePassword } from '../server/accounts.js';

function tempDir() {
  const dir = mkdtempSync(join(tmpdir(), 'aether-accounts-'));
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

test('password hashing round-trips and rejects wrong passwords', async () => {
  const hash = await hashPassword('correct horse battery staple');
  assert.match(hash, /^scrypt\$1\$/);
  assert.equal(await verifyPassword('correct horse battery staple', hash), true);
  assert.equal(await verifyPassword('wrong password entirely', hash), false);
  assert.equal(await verifyPassword('correct horse battery staple', 'garbage'), false);
});

test('password policy and email validation', () => {
  assert.throws(() => validatePassword('short'), /at least 10/);
  assert.equal(validatePassword('long enough password'), 'long enough password');
  assert.equal(validEmail('Person@Example.COM'), true);
  assert.equal(normalizeEmail(' Person@Example.COM '), 'person@example.com');
  assert.equal(validEmail('not-an-email'), false);
  assert.equal(validEmail('a@b'), false);
});

test('accounts, sessions, recovery codes and passkeys', async () => {
  const { dir, cleanup } = tempDir();
  try {
    const auditEvents = [];
    const accounts = createAccounts({ usersDir: dir, audit: event => auditEvents.push(event) });
    await accounts.initialize();
    const account = await accounts.createAccount({ email: 'Owner@Example.test', password: 'correct horse battery staple' });
    assert.equal(account.email, 'owner@example.test');
    assert.deepEqual(account.roles, ['user']);
    assert.ok(account.profileId);

    await assert.rejects(accounts.createAccount({ email: 'owner@example.test', password: 'another password 1' }), /already exists/);
    assert.equal((await accounts.verifyCredentials('owner@example.test', 'correct horse battery staple')).id, account.id);
    assert.equal(await accounts.verifyCredentials('owner@example.test', 'wrong password'), null);
    assert.equal(await accounts.verifyCredentials('missing@example.test', 'whatever'), null);

    const { token, csrf } = accounts.createSession(account);
    const valid = await accounts.validateSession(token);
    assert.equal(valid.account.id, account.id);
    assert.equal(valid.session.csrf, csrf);
    assert.equal(await accounts.validateSession('not-a-token'), null);

    const rotated = accounts.rotateSession(token, account, { userAgent: 'test' });
    assert.equal(await accounts.validateSession(token), null);
    assert.equal((await accounts.validateSession(rotated.token)).account.id, account.id);
    assert.equal(accounts.listSessions(account.id, accounts.sessionKey(rotated.token)).length, 1);

    accounts.revokeSession(rotated.token);
    assert.equal(await accounts.validateSession(rotated.token), null);

    const codes = await accounts.issueRecoveryCodes(account.id);
    assert.equal(codes.length, 10);
    assert.equal(await accounts.consumeRecoveryCode(account.email, 'WRONG-CODE'), null);
    const recovered = await accounts.consumeRecoveryCode(account.email, codes[0]);
    assert.equal(recovered.id, account.id);
    assert.equal(await accounts.consumeRecoveryCode(account.email, codes[0]), null, 'codes are single use');

    await accounts.addPasskey(account.id, { credentialId: 'cred-1', publicKey: 'pk', counter: 0, transports: [], name: 'Test' });
    const found = await accounts.findPasskey('cred-1');
    assert.equal(found.account.id, account.id);
    await accounts.removePasskey(account.id, 'cred-1');
    assert.equal(await accounts.findPasskey('cred-1'), null);

    const promoted = await accounts.updateRoles(account.id, ['admin']);
    assert.deepEqual(promoted.roles, ['admin']);
    const listed = await accounts.listAccounts({ limit: 10 });
    assert.equal(listed.total, 1);
    assert.equal(listed.accounts[0].roles[0], 'admin');

    assert.ok(auditEvents.some(event => event.action === 'account.created'));
    assert.ok(auditEvents.some(event => event.action === 'account.passkey_added'));
    await accounts.persistSessions(true);
  } finally { cleanup(); }
});

test('session expiry is enforced', async () => {
  const { dir, cleanup } = tempDir();
  try {
    let clock = Date.now();
    const accounts = createAccounts({ usersDir: dir, sessionDays: 1, now: () => clock });
    await accounts.initialize();
    const account = await accounts.createAccount({ email: 'expiry@example.test', password: 'correct horse battery staple' });
    const { token } = accounts.createSession(account);
    clock += 2 * 24 * 60 * 60 * 1000;
    assert.equal(await accounts.validateSession(token), null);
  } finally { cleanup(); }
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAccounts } from '../server/accounts.js';

const PASSWORD = 'correct horse battery staple';
const DAY = 24 * 60 * 60 * 1000;

function setup(now = Date.now, options = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'aether-accounts-'));
  return {
    dir,
    accounts: createAccounts({ usersDir: dir, now, ...options }),
    cleanup: () => rmSync(dir, { recursive: true, force: true }),
  };
}

test('account listing paginates, searches and clamps its inputs', async () => {
  const { accounts, cleanup } = setup();
  try {
    await accounts.initialize();
    const created = [];
    for (const email of ['alpha@example.test', 'bravo@example.test', 'charlie@example.test', 'target@example.test', 'echo@example.test']) {
      created.push(await accounts.createAccount({ email, password: PASSWORD }));
    }
    const firstPage = await accounts.listAccounts({ page: 1, limit: 2 });
    assert.equal(firstPage.total, 5);
    assert.equal(firstPage.accounts.length, 2);
    const secondPage = await accounts.listAccounts({ page: 2, limit: 2 });
    assert.equal(secondPage.accounts.length, 2);
    assert.equal(new Set([...firstPage.accounts, ...secondPage.accounts].map(account => account.id)).size, 4);
    assert.equal((await accounts.listAccounts({ limit: 1000 })).limit, 100);
    assert.equal((await accounts.listAccounts({ page: -1, limit: 0 })).page, 1);
    const search = await accounts.listAccounts({ query: 'TARGET' });
    assert.equal(search.total, 1);
    assert.equal(search.accounts[0].email, 'target@example.test');
    const byId = await accounts.listAccounts({ query: created[0].id.slice(0, 8) });
    assert.equal(byId.total, 1);
    assert.equal(byId.accounts[0].id, created[0].id);
    assert.equal(await accounts.countAccounts(), 5);
  } finally { cleanup(); }
});

test('deleting an account clears its email, passkey and oidc indexes', async () => {
  const { accounts, cleanup } = setup();
  try {
    await accounts.initialize();
    const account = await accounts.createAccount({ email: 'gone@example.test', password: PASSWORD });
    await accounts.addPasskey(account.id, { credentialId: 'cred-delete', publicKey: 'pk', counter: 0, transports: [], name: 'Test' });
    await accounts.linkOidc(account.id, 'google', { sub: 'sub-delete', email: account.email });
    assert.ok(await accounts.findAccountByEmail('gone@example.test'));
    assert.ok(await accounts.findPasskey('cred-delete'));
    assert.ok(await accounts.findAccountByOidc('google', 'sub-delete'));

    assert.equal(await accounts.deleteAccount(account.id), true);
    assert.equal(await accounts.findAccountByEmail('gone@example.test'), null);
    assert.equal(await accounts.findPasskey('cred-delete'), null);
    assert.equal(await accounts.findAccountByOidc('google', 'sub-delete'), null);
    assert.equal(await accounts.deleteAccount(account.id), false);
    assert.equal(await accounts.countAccounts(), 0);
  } finally { cleanup(); }
});

test('oidc linking allows one account per identity and moves a relink', async () => {
  const { accounts, cleanup } = setup();
  try {
    await accounts.initialize();
    const first = await accounts.createAccount({ email: 'first@example.test', password: PASSWORD });
    const second = await accounts.createAccount({ email: 'second@example.test', password: PASSWORD });
    await accounts.linkOidc(first.id, 'google', { sub: 'identity-1', email: first.email });
    assert.equal((await accounts.findAccountByOidc('google', 'identity-1')).id, first.id);
    await assert.rejects(accounts.linkOidc(second.id, 'google', { sub: 'identity-1', email: second.email }),
      error => error.status === 409);

    await accounts.linkOidc(first.id, 'google', { sub: 'identity-2', email: first.email });
    assert.equal(await accounts.findAccountByOidc('google', 'identity-1'), null, 'the old identity mapping is released');
    assert.equal((await accounts.findAccountByOidc('google', 'identity-2')).id, first.id);
    await assert.rejects(accounts.linkOidc('missing-account', 'google', { sub: 'identity-3' }),
      error => error.status === 404);
  } finally { cleanup(); }
});

test('role updates keep only known roles and never leave an account roleless', async () => {
  const { accounts, cleanup } = setup();
  try {
    await accounts.initialize();
    const account = await accounts.createAccount({ email: 'roles@example.test', password: PASSWORD });
    const promoted = await accounts.updateRoles(account.id, ['admin', 'superuser', 'admin']);
    assert.deepEqual(promoted.roles, ['admin']);
    const filtered = await accounts.updateRoles(account.id, ['wizard']);
    assert.deepEqual(filtered.roles, ['user']);
    await assert.rejects(accounts.updateRoles('missing-account', ['admin']), error => error.status === 404);
  } finally { cleanup(); }
});

test('reissuing recovery codes invalidates the previous set', async () => {
  const { accounts, cleanup } = setup();
  try {
    await accounts.initialize();
    const account = await accounts.createAccount({ email: 'codes@example.test', password: PASSWORD });
    const first = await accounts.issueRecoveryCodes(account.id);
    const second = await accounts.issueRecoveryCodes(account.id);
    assert.equal(await accounts.consumeRecoveryCode(account.email, first[0]), null, 'the old code is burned');
    assert.equal((await accounts.consumeRecoveryCode(account.email, second[0].toLowerCase())).id, account.id, 'codes are case-insensitive');
    assert.equal(await accounts.consumeRecoveryCode(account.email, second[0]), null, 'codes stay single use');
    assert.equal(await accounts.consumeRecoveryCode('nobody@example.test', second[1]), null);
  } finally { cleanup(); }
});

test('changing the password invalidates sessions unless they are kept', async () => {
  const { accounts, cleanup } = setup();
  try {
    await accounts.initialize();
    const account = await accounts.createAccount({ email: 'epoch@example.test', password: PASSWORD });
    const revoked = accounts.createSession(account);
    assert.ok(await accounts.validateSession(revoked.token));
    await accounts.setPassword(account.id, 'a different password 1');
    assert.equal(await accounts.validateSession(revoked.token), null, 'the session epoch moved');

    const fresh = await accounts.loadAccount(account.id);
    const kept = accounts.createSession(fresh);
    await accounts.setPassword(account.id, 'another password 2', { keepSessions: true });
    assert.ok(await accounts.validateSession(kept.token), 'keepSessions leaves the epoch alone');
  } finally { cleanup(); }
});

test('session expiry is enforced exactly at the boundary', async () => {
  let clock = 1_000_000;
  const { accounts, cleanup } = setup(() => clock, { sessionDays: 1 });
  try {
    await accounts.initialize();
    const account = await accounts.createAccount({ email: 'boundary@example.test', password: PASSWORD });
    const { token } = accounts.createSession(account);
    clock += DAY - 1;
    assert.ok(await accounts.validateSession(token), 'one millisecond before expiry the session is valid');
    clock += 1;
    assert.equal(await accounts.validateSession(token), null, 'at the expiry instant it is not');
    assert.equal(accounts.revokeSessionById(account.id, 'unknown-session'), false);
  } finally { cleanup(); }
});

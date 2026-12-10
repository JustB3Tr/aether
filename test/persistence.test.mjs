import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { loadConfig } from '../server/config.js';
import { createAether } from '../server/app.js';
import { client, PASSWORD } from './helpers.mjs';

async function boot(dir) {
  const config = loadConfig({ NODE_ENV: 'development', AETHER_DEPLOYMENT: 'hosted', USERS_DIR: dir, PORT: '0' });
  const aether = await createAether(config, {});
  const server = createServer(aether.app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return {
    aether, server, base: `http://127.0.0.1:${server.address().port}`,
    async close() {
      await aether.accounts.persistSessions(true);
      await aether.audit.flush();
      server.closeAllConnections?.();
      await new Promise(resolve => server.close(resolve));
    },
  };
}

test('accounts, profile saves and sessions survive a server restart', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'aether-restart-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));

  const first = await boot(dir);
  const before = client(first.base);
  const registered = await before('/api/auth/register', { method: 'POST', body: { email: 'restart@example.test', password: PASSWORD } });
  assert.equal(registered.status, 201);
  const synced = await before('/api/profile/sync', {
    method: 'POST', headers: { 'x-aether-csrf': registered.json.csrf },
    body: { changes: { persisted: { value: { keep: true }, updatedAt: Date.now() } } },
  });
  assert.equal(synced.status, 200);
  await first.close();

  const second = await boot(dir);
  t.after(() => second.close());
  // The session token itself is durable: the pre-restart cookie still authenticates.
  const resumed = client(second.base, before.cookie());
  const oldSession = await resumed('/api/profile');
  assert.equal(oldSession.status, 200);
  assert.deepEqual(oldSession.json.profile.saves.persisted, { keep: true });

  // A fresh client can sign in and sees the same profile.
  const after = client(second.base);
  assert.equal((await after('/api/auth/login', { method: 'POST', body: { email: 'restart@example.test', password: PASSWORD } })).status, 200);
  const profile = await after('/api/profile');
  assert.equal(profile.status, 200);
  assert.deepEqual(profile.json.profile.saves.persisted, { keep: true });
});

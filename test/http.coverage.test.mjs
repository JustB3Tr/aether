import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { bootAether, client, PASSWORD } from './helpers.mjs';

test('cross-site requests and header-less writes fail with specific errors', async t => {
  const app = await bootAether({ AETHER_DEPLOYMENT: 'hosted' });
  t.after(() => app.close());
  const call = client(app.base);

  const crossSite = await call('/api/games', { headers: { 'sec-fetch-site': 'cross-site' } });
  assert.equal(crossSite.status, 403);
  assert.equal(crossSite.json.error, 'Cross-site API requests are blocked');

  // A same-origin navigation may omit the Origin header entirely.
  const noOrigin = await fetch(`${app.base}/api/games`);
  assert.equal(noOrigin.status, 200);

  const registered = await call('/api/auth/register', { method: 'POST', body: { email: 'headers@example.test', password: PASSWORD } });
  const csrf = registered.json.csrf;
  const missingHeader = await call('/api/auth/logout', {
    method: 'POST', headers: { 'x-aether-csrf': csrf, 'x-aether-request': '0' },
  });
  assert.equal(missingHeader.status, 403);
  assert.equal(missingHeader.json.error, 'Aether request header is required');
});

test('unknown routes, invalid JSON, oversized bodies and OPTIONS are handled distinctly', async t => {
  const app = await bootAether({ AETHER_DEPLOYMENT: 'hosted' });
  t.after(() => app.close());
  const call = client(app.base);
  const origin = new URL(app.base).origin;

  const unknown = await call('/api/definitely-not-a-route');
  assert.equal(unknown.status, 404);
  assert.equal(unknown.json.error, 'Unknown API route');

  const invalidJson = await fetch(`${app.base}/api/auth/login`, {
    method: 'POST',
    headers: { origin, 'x-aether-request': '1', 'content-type': 'application/json' },
    body: '{not valid json',
  });
  assert.equal(invalidJson.status, 400);
  assert.match((await invalidJson.json()).error, /valid JSON/);

  const oversized = await fetch(`${app.base}/api/auth/login`, {
    method: 'POST',
    headers: { origin, 'x-aether-request': '1', 'content-type': 'application/json' },
    body: JSON.stringify({ blob: 'x'.repeat(9 * 1024 * 1024 + 512) }),
  });
  assert.equal(oversized.status, 413);
  assert.match((await oversized.json()).error, /9 MiB/);

  const options = await call('/api/games', { method: 'OPTIONS' });
  assert.equal(options.status, 204);
  assert.equal(options.headers.get('allow'), 'GET,HEAD,POST,PATCH,DELETE,OPTIONS');
});

test('catalog lookups hide unknown and quarantined ids', async t => {
  const app = await bootAether({ AETHER_DEPLOYMENT: 'hosted' });
  t.after(() => app.close());
  const call = client(app.base);
  assert.equal((await call('/api/games/not-a-real-id')).status, 404);
  const target = app.aether.catalog.allItems()[0];
  assert.ok(target);
  await app.aether.catalog.setOverride(target.id, { quarantined: true, reason: 'test' });
  assert.equal((await call(`/api/games/${encodeURIComponent(target.id)}`)).status, 404, 'quarantined entries are not served');

  const listed = await call('/api/games?kind=app');
  assert.equal(listed.status, 200);
  assert.ok(listed.json.games.every(item => item.kind === 'app'));
});

test('maintenance mode blocks users but keeps sign-in, admin and static assets reachable', async t => {
  const app = await bootAether({ AETHER_DEPLOYMENT: 'hosted', AETHER_ADMIN_EMAIL: 'admin@example.test' });
  t.after(() => app.close());
  const admin = client(app.base);
  const user = client(app.base);
  await admin('/api/auth/register', { method: 'POST', body: { email: 'admin@example.test', password: PASSWORD } });
  await user('/api/auth/register', { method: 'POST', body: { email: 'user@example.test', password: PASSWORD } });
  await app.aether.flags.set({ maintenance: true });

  const anonymous = client(app.base);
  const api = await anonymous('/api/games');
  assert.equal(api.status, 503);
  assert.equal(api.json.maintenance, true);
  const page = await anonymous('/');
  assert.equal(page.status, 503);
  assert.match(page.text, /undergoing maintenance/);
  assert.equal((await anonymous('/styles/app.css')).status, 200);
  assert.equal((await anonymous('/api/auth/status')).status, 200);
  assert.equal((await anonymous('/health')).status, 200);

  assert.equal((await user('/api/games')).status, 503, 'signed-in users are still blocked');
  assert.equal((await admin('/api/games')).status, 200, 'administrators keep working');
  assert.equal((await admin('/api/admin/overview')).status, 200);
});

test('admin role changes validate confirmation, target and role values', async t => {
  const app = await bootAether({ AETHER_DEPLOYMENT: 'hosted', AETHER_ADMIN_EMAIL: 'admin@example.test' });
  t.after(() => app.close());
  const admin = client(app.base);
  const alice = client(app.base);
  const adminRegistration = await admin('/api/auth/register', { method: 'POST', body: { email: 'admin@example.test', password: PASSWORD } });
  const aliceRegistration = await alice('/api/auth/register', { method: 'POST', body: { email: 'alice@example.test', password: PASSWORD } });
  const csrf = adminRegistration.json.csrf;
  const aliceId = aliceRegistration.json.account.id;
  const aliceCsrf = aliceRegistration.json.csrf;

  const patch = body => admin(`/api/admin/users/${aliceId}/roles`, { method: 'PATCH', headers: { 'x-aether-csrf': csrf }, body });
  const promoted = await patch({ roles: ['admin'], confirm: aliceId });
  assert.equal(promoted.status, 200);
  assert.deepEqual(promoted.json.account.roles, ['admin']);
  assert.equal((await alice('/api/admin/overview')).status, 200, 'the promoted account is really an admin');

  const demoted = await patch({ roles: ['user'], confirm: aliceId });
  assert.equal(demoted.status, 200);
  assert.deepEqual(demoted.json.account.roles, ['user']);
  assert.equal((await alice('/api/admin/overview')).status, 403);

  const unconfirmed = await patch({ roles: ['admin'], confirm: 'wrong-id' });
  assert.equal(unconfirmed.status, 400);
  assert.match(unconfirmed.json.error, /Confirm the account id/);
  const missingId = randomUUID();
  const missing = await admin(`/api/admin/users/${missingId}/roles`, {
    method: 'PATCH', headers: { 'x-aether-csrf': csrf }, body: { roles: ['admin'], confirm: missingId },
  });
  assert.equal(missing.status, 404);
  const filtered = await patch({ roles: ['admin', 'wizard'], confirm: aliceId });
  assert.deepEqual(filtered.json.account.roles, ['admin']);
  await patch({ roles: ['user'], confirm: aliceId });
  const forbidden = await alice(`/api/admin/users/${aliceId}/roles`, {
    method: 'PATCH', headers: { 'x-aether-csrf': aliceCsrf }, body: { roles: ['admin'], confirm: aliceId },
  });
  assert.equal(forbidden.status, 403);
});

test('admin flags ignore non-boolean values and reports flow through the admin API', async t => {
  const app = await bootAether({ AETHER_DEPLOYMENT: 'hosted', AETHER_ADMIN_EMAIL: 'admin@example.test' });
  t.after(() => app.close());
  const admin = client(app.base);
  const user = client(app.base);
  const adminRegistration = await admin('/api/auth/register', { method: 'POST', body: { email: 'admin@example.test', password: PASSWORD } });
  const userRegistration = await user('/api/auth/register', { method: 'POST', body: { email: 'reporter@example.test', password: PASSWORD } });
  const csrf = adminRegistration.json.csrf;

  const flags = await admin('/api/admin/flags', {
    method: 'PATCH', headers: { 'x-aether-csrf': csrf }, body: { maintenance: 'yes', party: true },
  });
  assert.equal(flags.status, 200);
  assert.equal(flags.json.flags.party, true);
  assert.equal(flags.json.flags.maintenance, false);

  const created = await user('/api/reports', {
    method: 'POST', headers: { 'x-aether-csrf': userRegistration.json.csrf },
    body: { gameId: 'aether.arcade.snake', reason: 'broken', details: 'does not load' },
  });
  assert.equal(created.status, 201);
  assert.equal(created.json.report.status, 'open');

  const open = await admin('/api/admin/reports?status=open');
  assert.equal(open.status, 200);
  assert.equal(open.json.total, 1);
  assert.equal(open.json.reports[0].id, created.json.report.id);

  const resolved = await admin(`/api/admin/reports/${created.json.report.id}`, {
    method: 'PATCH', headers: { 'x-aether-csrf': csrf }, body: { status: 'dismissed', resolution: 'duplicate' },
  });
  assert.equal(resolved.status, 200);
  assert.equal(resolved.json.report.status, 'dismissed');
  assert.equal((await admin('/api/admin/reports?status=open')).json.total, 0);

  const audit = await admin('/api/admin/audit');
  assert.equal(audit.status, 200);
  assert.ok(audit.json.entries.some(entry => entry.action === 'admin.flags_changed'));
  assert.ok(audit.json.entries.some(entry => entry.action === 'report.created'));
});

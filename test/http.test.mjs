import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { bootAether, client, PASSWORD } from './helpers.mjs';

test('hosted HTTP: auth gate, CSRF, admin authorization and fail-closed routes', async t => {
  const app = await bootAether({ AETHER_DEPLOYMENT: 'hosted', AETHER_ADMIN_EMAIL: 'admin@example.test' });
  t.after(() => app.close());
  const call = client(app.base);

  assert.equal((await call('/health')).status, 200);
  assert.equal((await call('/api/profile')).status, 401);
  assert.equal((await call('/api/admin/overview')).status, 401);
  // The browser is mounted on hosted deployments but never answers anonymously.
  for (const path of ['/proxy-viewer', '/aether-proxy-config.js', '/uv/sw.js', '/bare/', '/wisp/', '/rammerhead.js', '/scramjet-sw.js']) {
    assert.equal((await call(path)).status, 401, `${path} must require a session`);
  }

  const registered = await call('/api/auth/register', { method: 'POST', body: { email: 'admin@example.test', password: PASSWORD } });
  assert.equal(registered.status, 201);
  const csrf = registered.json.csrf;
  assert.ok(csrf);
  assert.equal(registered.json.account.roles.includes('admin'), true, 'AETHER_ADMIN_EMAIL bootstraps the first matching account');
  assert.equal((await call('/api/admin/overview')).status, 200);

  assert.equal((await call('/api/profile')).status, 200);
  const noCsrf = await call('/api/profile/sync', { method: 'POST', body: { changes: { key: { value: 1, updatedAt: 1 } } } });
  assert.equal(noCsrf.status, 403);
  const badCsrf = await call('/api/profile/sync', { method: 'POST', headers: { 'x-aether-csrf': 'wrong' }, body: { changes: { key: { value: 1, updatedAt: 1 } } } });
  assert.equal(badCsrf.status, 403);
  const synced = await call('/api/profile/sync', { method: 'POST', headers: { 'x-aether-csrf': csrf }, body: { changes: { '__meta__settings': { value: { theme: 'oled' }, updatedAt: Date.now() } } } });
  assert.equal(synced.status, 200);
  assert.equal(synced.json.saves.__meta__settings.theme, 'oled');

  // Signed in, the viewer and engine assets are served from the same origin.
  for (const path of ['/proxy-viewer', '/aether-proxy-config.js', '/uv/sw.js', '/rammerhead.js']) {
    assert.equal((await call(path)).status, 200, `${path} must serve the signed-in browser`);
  }
  const viewer = await call('/proxy-viewer');
  const policy = viewer.headers.get('content-security-policy').split('; ').map(part => part.split(' '));
  const directives = Object.fromEntries(policy.map(([name, ...values]) => [name, values]));
  assert.deepEqual(directives['script-src'], ["'self'", "'wasm-unsafe-eval'"], 'allow Scramjet WASM without unlocking inline or remote scripts');
  assert.ok(directives['connect-src'].includes('blob:') && directives['connect-src'].includes('data:'), 'local Scramjet data URLs can be loaded');
  assert.equal(viewer.headers.get('cross-origin-embedder-policy'), null, 'the viewer must not require CORP on embedded resources');
  const configScript = await call('/aether-config.js');
  assert.equal(configScript.status, 200);
  assert.match(configScript.text, /"proxyEnabled":true/);
  // Archived Originals stay closed on every deployment.
  for (const path of ['/arcade/index.html', '/tools/index.html']) {
    assert.equal((await call(path)).status, 404, `${path} must stay archived`);
  }
  // Hash routing needs the shell only at the root; unknown paths stay 404.
  assert.equal((await call('/')).status, 200);
  assert.equal((await call('/index.html')).status, 200);
  for (const path of ['/server', '/about', '/console/', '/definitely-not-a-route']) {
    assert.equal((await call(path)).status, 404, `${path} must not return the shell`);
  }
  // Even when private audio exists on the build machine, the hosted artifact returns an
  // empty manifest (never the owner's personal files).
  const privateManifest = await call('/sounds/private/manifest.js');
  assert.equal(privateManifest.status, 200);
  assert.match(privateManifest.text, /export default \[\]/);

  const games = await call('/api/games');
  assert.equal(games.status, 200);
  assert.ok(Array.isArray(games.json.games));
  assert.ok(games.json.games.every(item => item.availability !== 'archived'), 'originals remain archived on hosted');
  const proxied = games.json.games.filter(item => item.availability === 'proxy');
  assert.ok(proxied.length > 0 && proxied.every(item => item.canProxy), 'hosted titles play in the Aether Browser');
  assert.ok(games.json.games.every(item => item.availability !== 'link-only' && item.availability !== 'direct-embed-unverified'), 'the installed proxy covers every remote title');

  const loggedOut = await call('/api/auth/logout', { method: 'POST', headers: { 'x-aether-csrf': csrf } });
  assert.equal(loggedOut.status, 200);
  assert.equal((await call('/api/profile')).status, 401);

  const login = await call('/api/auth/login', { method: 'POST', body: { email: 'admin@example.test', password: 'wrong password' } });
  assert.equal(login.status, 401);
  assert.match(login.json.error, /incorrect/i);
});

test('hosted HTTP: ordinary users cannot reach admin routes or other profiles', async t => {
  const app = await bootAether({ AETHER_DEPLOYMENT: 'hosted', AETHER_ADMIN_EMAIL: 'admin@example.test' });
  t.after(() => app.close());
  const admin = client(app.base);
  const alice = client(app.base);
  const bob = client(app.base);

  await admin('/api/auth/register', { method: 'POST', body: { email: 'admin@example.test', password: PASSWORD } });
  const aliceReg = await alice('/api/auth/register', { method: 'POST', body: { email: 'alice@example.test', password: PASSWORD } });
  const bobReg = await bob('/api/auth/register', { method: 'POST', body: { email: 'bob@example.test', password: PASSWORD } });
  assert.equal(aliceReg.status, 201);
  assert.equal(bobReg.status, 201);
  assert.equal(aliceReg.json.account.roles.includes('admin'), false);

  const aliceCsrf = aliceReg.json.csrf;
  const bobCsrf = bobReg.json.csrf;
  await alice('/api/profile/sync', { method: 'POST', headers: { 'x-aether-csrf': aliceCsrf }, body: { changes: { aliceOnly: { value: 'private-a', updatedAt: Date.now() } } } });
  const bobProfile = await bob('/api/profile');
  assert.equal(bobProfile.json.profile.saves.aliceOnly, undefined, 'profiles are isolated per account');
  assert.equal((await alice('/api/profile')).json.profile.saves.aliceOnly, 'private-a');
  assert.equal((await bob('/api/admin/overview')).status, 403);
  assert.equal((await bob('/api/admin/users')).status, 403);
  assert.equal((await bob('/api/admin/audit')).status, 403);
  assert.equal((await bob(`/api/admin/catalog/kept`, { method: 'PATCH', headers: { 'x-aether-csrf': bobCsrf }, body: { quarantined: true } })).status, 403);

  // Admin cannot change their own role away from admin.
  const adminStatus = await admin('/api/auth/status');
  const adminId = adminStatus.json.account.id;
  const adminCsrf = adminStatus.json.csrf;
  await admin('/api/auth/reauth', { method: 'POST', headers: { 'x-aether-csrf': adminCsrf }, body: { password: PASSWORD } });
  const demote = await admin(`/api/admin/users/${adminId}/roles`, { method: 'PATCH', headers: { 'x-aether-csrf': adminCsrf }, body: { roles: ['user'], confirm: adminId } });
  assert.equal(demote.status, 400);
});

test('trusted proxy headers resolve origin and client IP', async t => {
  const app = await bootAether({ AETHER_DEPLOYMENT: 'hosted' });
  t.after(() => app.close());
  const trusted = { headers: { host: 'aether.example.com', 'x-forwarded-proto': 'https', 'cf-connecting-ip': '203.0.113.9' }, socket: { remoteAddress: '127.0.0.1' } };
  assert.equal(app.aether.security.requestOrigin(trusted).origin, 'https://aether.example.com');
  assert.equal(app.aether.security.clientIP(trusted), '203.0.113.9');
  const untrusted = { ...trusted, socket: { remoteAddress: '192.0.2.4' } };
  assert.equal(app.aether.security.requestOrigin(untrusted).origin, 'http://aether.example.com');
  assert.equal(app.aether.security.clientIP(untrusted), '192.0.2.4');
});

test('admin flags gate new registration', async t => {
  const app = await bootAether({ AETHER_DEPLOYMENT: 'hosted', AETHER_ADMIN_EMAIL: 'admin@example.test' });
  t.after(() => app.close());
  const admin = client(app.base);
  const registered = await admin('/api/auth/register', { method: 'POST', body: { email: 'admin@example.test', password: PASSWORD } });
  const csrf = registered.json.csrf;
  const closed = await admin('/api/admin/flags', { method: 'PATCH', headers: { 'x-aether-csrf': csrf }, body: { registrations: false } });
  assert.equal(closed.status, 200);
  const other = client(app.base);
  assert.equal((await other('/api/auth/register', { method: 'POST', body: { email: 'second@example.test', password: PASSWORD } })).status, 403);
  await admin('/api/admin/flags', { method: 'PATCH', headers: { 'x-aether-csrf': csrf }, body: { registrations: true } });
  assert.equal((await other('/api/auth/register', { method: 'POST', body: { email: 'second@example.test', password: PASSWORD } })).status, 201);
});

test('Google OIDC start builds a PKCE request and a forged callback is rejected', async t => {
  const app = await bootAether({ AETHER_DEPLOYMENT: 'hosted', AETHER_GOOGLE_CLIENT_ID: 'test-client', AETHER_GOOGLE_CLIENT_SECRET: 'test-secret' });
  t.after(() => app.close());
  const call = client(app.base);
  const response = await call('/api/auth/oidc/google/start');
  assert.equal(response.status, 302);
  const location = new URL(response.headers.get('location'));
  assert.equal(location.origin, 'https://accounts.google.com');
  assert.equal(location.searchParams.get('client_id'), 'test-client');
  assert.equal(location.searchParams.get('code_challenge_method'), 'S256');
  assert.ok(location.searchParams.get('code_challenge'));
  assert.ok(location.searchParams.get('state'));
  assert.ok(location.searchParams.get('nonce'));
  assert.match(location.searchParams.get('redirect_uri'), /\/api\/auth\/oidc\/google\/callback$/);
  const stateCookie = (response.headers.getSetCookie?.() || []).find(value => value.startsWith('aether_oidc_state='));
  assert.ok(stateCookie, 'state is bound to this browser');
  const forged = await call('/api/auth/oidc/google/callback?state=forged&code=attacker');
  assert.equal(forged.status, 302);
  assert.match(forged.headers.get('location'), /#auth\?error=/);
});

test('admin bootstrap happens once and is not repeated after demotion', async t => {
  const app = await bootAether({ AETHER_DEPLOYMENT: 'hosted', AETHER_ADMIN_EMAIL: 'owner@example.test' });
  t.after(() => app.close());
  const call = client(app.base);
  const registered = await call('/api/auth/register', { method: 'POST', body: { email: 'owner@example.test', password: PASSWORD } });
  assert.equal(registered.status, 201);
  assert.ok(registered.json.account.roles.includes('admin'));
  assert.ok(!registered.json.account.roles.includes('superuser'));
  const ownerId = registered.json.account.id;
  await app.aether.accounts.updateRoles(ownerId, ['user']);
  const csrf = registered.json.csrf;
  await call('/api/auth/logout', { method: 'POST', headers: { 'x-aether-csrf': csrf } });
  const login = await call('/api/auth/login', { method: 'POST', body: { email: 'owner@example.test', password: PASSWORD } });
  assert.equal(login.status, 200);
  assert.deepEqual(login.json.account.roles, ['user'], 'a demoted bootstrap admin is not promoted again on login');
  assert.equal((await call('/api/admin/overview')).status, 403);
});

test('invite-only allowlist restricts entry and derives admin roles', async t => {
  const app = await bootAether({
    AETHER_DEPLOYMENT: 'hosted',
    AETHER_ALLOWED_EMAILS: 'allowed@example.test, owner@example.test',
    AETHER_ADMIN_EMAILS: 'owner@example.test',
  });
  t.after(() => app.close());
  const allowed = client(app.base);
  const owner = client(app.base);
  const blocked = client(app.base);

  assert.equal((await allowed('/api/auth/register', { method: 'POST', body: { email: 'allowed@example.test', password: PASSWORD } })).status, 201);
  const ownerRegistration = await owner('/api/auth/register', { method: 'POST', body: { email: 'owner@example.test', password: PASSWORD } });
  assert.equal(ownerRegistration.status, 201);
  assert.ok(ownerRegistration.json.account.roles.includes('admin'), 'configured admin email gets admin');
  assert.equal((await owner('/api/admin/overview')).status, 200);

  assert.equal((await blocked('/api/auth/register', { method: 'POST', body: { email: 'stranger@example.test', password: PASSWORD } })).status, 403);

  // An existing account whose email is not on the list cannot sign in.
  await app.aether.accounts.createAccount({ email: 'legacy@example.test', password: PASSWORD });
  assert.equal((await blocked('/api/auth/login', { method: 'POST', body: { email: 'legacy@example.test', password: PASSWORD } })).status, 401);

  const allowedLogin = await allowed('/api/auth/login', { method: 'POST', body: { email: 'allowed@example.test', password: PASSWORD } });
  assert.equal(allowedLogin.status, 200);
  assert.ok(!allowedLogin.json.account.roles.includes('admin'), 'non-listed admin email stays a plain user');
  assert.equal((await allowed('/api/admin/overview')).status, 403);
});

test('licensed meme sounds are served only to signed-in users', async t => {
  const app = await bootAether({ AETHER_DEPLOYMENT: 'hosted' });
  t.after(() => app.close());
  const call = client(app.base);
  const files = readdirSync(join(import.meta.dirname, '..', 'media', 'meme')).filter(name => name.endsWith('.mp3'));
  if (!files.length) return;
  assert.equal((await call(`/api/sounds/${encodeURIComponent(files[0])}`)).status, 401);
  await call('/api/auth/register', { method: 'POST', body: { email: 'sounds@example.test', password: PASSWORD } });
  const served = await call(`/api/sounds/${encodeURIComponent(files[0])}`);
  assert.equal(served.status, 200);
  assert.match(served.headers.get('content-type'), /audio\/mpeg/);
  assert.equal((await call('/api/sounds/not-a-real-file.mp3')).status, 404);
  assert.equal((await call(`/api/sounds/${encodeURIComponent('..%2F..%2Fpackage.json')}`)).status, 404);
});

test('local HTTP: proxy stack is mounted and requires an account', async t => {
  const app = await bootAether({ AETHER_DEPLOYMENT: 'local' });
  t.after(() => app.close());
  const call = client(app.base);
  assert.equal((await call('/aether-config.js')).status, 200);
  assert.equal((await call('/proxy-viewer')).status, 401);
  assert.equal((await call('/uv/sw.js')).status, 401);
  const registered = await call('/api/auth/register', { method: 'POST', body: { email: 'local@example.test', password: PASSWORD } });
  assert.equal(registered.status, 201);
  assert.equal((await call('/proxy-viewer')).status, 200);
  assert.equal((await call('/uv/sw.js')).status, 200);
  // Archived Originals are not served in local mode.
  assert.equal((await call('/arcade/index.html')).status, 404);
});

test('local proxy upgrades require an account and an enabled browser', async t => {
  const app = await bootAether({ AETHER_DEPLOYMENT: 'local' });
  t.after(() => app.close());
  const call = client(app.base);
  const origin = new URL(app.base).origin;
  const upgradeRequest = (cookie = '') => ({
    headers: { cookie, host: new URL(app.base).host, origin },
    socket: { remoteAddress: '127.0.0.1' },
    url: '/wisp/',
  });
  const upgradeSocket = () => {
    const chunks = [];
    let destroyed = false;
    return {
      chunks,
      write(chunk) { chunks.push(String(chunk)); return true; },
      destroy() { destroyed = true; },
      on() {},
      once() {},
      setTimeout() {},
      get destroyed() { return destroyed; },
    };
  };

  const anonymous = upgradeSocket();
  await app.aether.proxy.handleUpgrade(upgradeRequest(), anonymous, Buffer.alloc(0));
  assert.match(anonymous.chunks.join(''), /401 Unauthorized/);

  const registered = await call('/api/auth/register', { method: 'POST', body: { email: 'upgrade@example.test', password: PASSWORD } });
  assert.equal(registered.status, 201);
  await app.aether.flags.set({ browser: false });

  const disabled = upgradeSocket();
  await app.aether.proxy.handleUpgrade(upgradeRequest(call.cookie()), disabled, Buffer.alloc(0));
  assert.match(disabled.chunks.join(''), /403 Forbidden/);
});

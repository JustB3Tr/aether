import test from 'node:test';
import assert from 'node:assert/strict';
import { bootAether, client, PASSWORD } from './helpers.mjs';

const NEW_PASSWORD = 'a brand new password 2';

test('sessions can be listed, revoked and signed out everywhere', async t => {
  const app = await bootAether({ AETHER_DEPLOYMENT: 'hosted' });
  t.after(() => app.close());
  const first = client(app.base);
  const registered = await first('/api/auth/register', { method: 'POST', body: { email: 'sessions@example.test', password: PASSWORD } });
  assert.equal(registered.status, 201);
  const csrf = registered.json.csrf;

  const second = client(app.base);
  const loggedIn = await second('/api/auth/login', { method: 'POST', body: { email: 'sessions@example.test', password: PASSWORD } });
  assert.equal(loggedIn.status, 200);

  const listed = await first('/api/auth/sessions');
  assert.equal(listed.status, 200);
  assert.equal(listed.json.sessions.length, 2);
  const current = listed.json.sessions.find(session => session.current);
  const other = listed.json.sessions.find(session => !session.current);
  assert.ok(current && other);

  const revokeCurrent = await first(`/api/auth/sessions/${current.id}/revoke`, { method: 'POST', headers: { 'x-aether-csrf': csrf } });
  assert.equal(revokeCurrent.status, 400);
  const revokeOther = await first(`/api/auth/sessions/${other.id}/revoke`, { method: 'POST', headers: { 'x-aether-csrf': csrf } });
  assert.equal(revokeOther.status, 200);
  assert.equal((await second('/api/auth/status')).json.authenticated, false);

  const logoutAll = await first('/api/auth/logout-all', { method: 'POST', headers: { 'x-aether-csrf': csrf } });
  assert.equal(logoutAll.status, 200);
  assert.equal((await first('/api/auth/status')).json.authenticated, false);
});

test('a recovery code survives an invalid new password', async t => {
  const app = await bootAether({ AETHER_DEPLOYMENT: 'hosted' });
  t.after(() => app.close());
  const call = client(app.base);
  const registered = await call('/api/auth/register', { method: 'POST', body: { email: 'recovery@example.test', password: PASSWORD } });
  assert.equal(registered.status, 201);
  const code = registered.json.recoveryCodes[0];

  const invalid = await call('/api/auth/recovery', { method: 'POST', body: { email: 'recovery@example.test', code, newPassword: 'short' } });
  assert.equal(invalid.status, 400);
  const valid = await call('/api/auth/recovery', { method: 'POST', body: { email: 'recovery@example.test', code, newPassword: NEW_PASSWORD } });
  assert.equal(valid.status, 200, 'the single-use code was not consumed by the rejected attempt');
  assert.equal(valid.json.recoveryCodes.length, 10);
});

test('password change requires reauthentication and rotates the session', async t => {
  const app = await bootAether({ AETHER_DEPLOYMENT: 'hosted' });
  t.after(() => app.close());
  const call = client(app.base);
  const registered = await call('/api/auth/register', { method: 'POST', body: { email: 'password@example.test', password: PASSWORD } });
  assert.equal(registered.status, 201);
  const csrf = registered.json.csrf;
  const oldCookie = call.cookie();

  const reauth = await call('/api/auth/reauth', { method: 'POST', headers: { 'x-aether-csrf': csrf }, body: { password: PASSWORD } });
  assert.equal(reauth.status, 200);

  const wrong = await call('/api/auth/password', { method: 'POST', headers: { 'x-aether-csrf': csrf }, body: { currentPassword: 'definitely wrong', newPassword: NEW_PASSWORD } });
  assert.equal(wrong.status, 401);
  const changed = await call('/api/auth/password', { method: 'POST', headers: { 'x-aether-csrf': csrf }, body: { currentPassword: PASSWORD, newPassword: NEW_PASSWORD } });
  assert.equal(changed.status, 200);
  assert.ok(changed.json.csrf);

  const stale = client(app.base, oldCookie);
  assert.equal((await stale('/api/auth/status')).json.authenticated, false);

  const fresh = client(app.base);
  assert.equal((await fresh('/api/auth/login', { method: 'POST', body: { email: 'password@example.test', password: PASSWORD } })).status, 401);
  assert.equal((await fresh('/api/auth/login', { method: 'POST', body: { email: 'password@example.test', password: NEW_PASSWORD } })).status, 200);
});

test('Google OIDC start sets PKCE state and invalid callbacks fail closed', async t => {
  const app = await bootAether({ AETHER_DEPLOYMENT: 'hosted', AETHER_GOOGLE_CLIENT_ID: 'test-client', AETHER_GOOGLE_CLIENT_SECRET: 'test-secret' });
  t.after(() => app.close());
  const call = client(app.base);

  const start = await call('/api/auth/oidc/google/start');
  assert.equal(start.status, 302);
  const location = new URL(start.headers.get('location'));
  assert.equal(location.origin, 'https://accounts.google.com');
  assert.equal(location.searchParams.get('client_id'), 'test-client');
  assert.equal(location.searchParams.get('code_challenge_method'), 'S256');
  assert.ok(location.searchParams.get('state'));
  assert.ok(location.searchParams.get('nonce'));
  assert.match(start.headers.get('set-cookie'), /aether_oidc_state=/);

  const state = location.searchParams.get('state');
  const cancelled = await call(`/api/auth/oidc/google/callback?state=${encodeURIComponent(state)}`);
  assert.equal(cancelled.status, 302);
  assert.match(cancelled.headers.get('location'), /error=Google%20sign-in%20was%20cancelled/);

  const invalid = await call('/api/auth/oidc/google/callback?state=bogus');
  assert.equal(invalid.status, 302);
  assert.match(invalid.headers.get('location'), /error=/);

  const link = await call('/api/auth/oidc/google/link', { method: 'POST' });
  assert.equal(link.status, 401);
});

test('cross-site email and OIDC callbacks reach their own token checks', async t => {
  const app = await bootAether({ AETHER_DEPLOYMENT: 'hosted' });
  t.after(() => app.close());
  const call = client(app.base);

  const oidc = await call('/api/auth/oidc/google/callback?state=bogus', {
    headers: { origin: 'https://accounts.google.com', 'sec-fetch-site': 'cross-site' },
  });
  assert.equal(oidc.status, 302);
  assert.match(oidc.headers.get('location'), /error=/);

  const verify = await call('/api/auth/verify-email?token=bogus', {
    headers: { origin: 'https://mail.google.com', 'sec-fetch-site': 'cross-site' },
  });
  assert.equal(verify.status, 302);
  assert.match(verify.headers.get('location'), /auth\?error=/);

  const blocked = await call('/api/games', {
    headers: { origin: 'https://evil.example.test', 'sec-fetch-site': 'cross-site' },
  });
  assert.equal(blocked.status, 403);
  assert.equal(blocked.json.error, 'API requests must come from this Aether origin');
});

test('passkey options reject an IP origin instead of inventing an RP ID', async t => {
  const app = await bootAether({ AETHER_DEPLOYMENT: 'hosted' });
  t.after(() => app.close());
  const call = client(app.base);
  const options = await call('/api/auth/passkey/login/options', { method: 'POST', body: {} });
  assert.equal(options.status, 400);
  assert.match(options.json.error, /domain name or localhost/);
});

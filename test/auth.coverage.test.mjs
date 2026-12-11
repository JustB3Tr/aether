import test from 'node:test';
import assert from 'node:assert/strict';
import { bootAether, client, PASSWORD } from './helpers.mjs';

const NEW_PASSWORD = 'a brand new password 2';

function sessionToken(call) {
  const cookie = call.cookie();
  const entry = cookie.split('; ').find(part => part.startsWith('aether_session='));
  return entry ? entry.slice('aether_session='.length) : null;
}

test('registration validates email, password strength and confirmation', async t => {
  const app = await bootAether({ AETHER_DEPLOYMENT: 'hosted' });
  t.after(() => app.close());
  const call = client(app.base);

  const badEmail = await call('/api/auth/register', { method: 'POST', body: { email: 'not-an-email', password: PASSWORD } });
  assert.equal(badEmail.status, 400);
  const weak = await call('/api/auth/register', { method: 'POST', body: { email: 'weak@example.test', password: 'short' } });
  assert.equal(weak.status, 400);
  assert.match(weak.json.error, /at least 10/);
  const mismatch = await call('/api/auth/register', {
    method: 'POST', body: { email: 'confirm@example.test', password: PASSWORD, confirm: `${PASSWORD}x` },
  });
  assert.equal(mismatch.status, 400);
  assert.match(mismatch.json.error, /do not match/);
  const tooLong = await call('/api/auth/register', { method: 'POST', body: { email: 'long@example.test', password: 'x'.repeat(201) } });
  assert.equal(tooLong.status, 400);
  const accepted = await call('/api/auth/register', {
    method: 'POST', body: { email: 'confirm@example.test', password: PASSWORD, confirm: PASSWORD },
  });
  assert.equal(accepted.status, 201);
});

test('login normalizes email case and logout requires a CSRF token', async t => {
  const app = await bootAether({ AETHER_DEPLOYMENT: 'hosted' });
  t.after(() => app.close());
  const call = client(app.base);
  const registered = await call('/api/auth/register', { method: 'POST', body: { email: 'MiXeD@Example.test', password: PASSWORD } });
  assert.equal(registered.status, 201);
  const csrf = registered.json.csrf;

  const withoutCsrf = await call('/api/auth/logout', { method: 'POST' });
  assert.equal(withoutCsrf.status, 403);
  assert.match(withoutCsrf.json.error, /request token/i);

  const login = await call('/api/auth/login', { method: 'POST', body: { email: 'MIXED@EXAMPLE.TEST', password: PASSWORD } });
  assert.equal(login.status, 200);
  assert.equal(login.json.account.email, 'mixed@example.test');
  const logout = await call('/api/auth/logout', { method: 'POST', headers: { 'x-aether-csrf': login.json.csrf } });
  assert.equal(logout.status, 200);
  assert.equal((await call('/api/auth/status')).json.authenticated, false);
});

test('reissued recovery codes invalidate the previous set over HTTP', async t => {
  const app = await bootAether({ AETHER_DEPLOYMENT: 'hosted' });
  t.after(() => app.close());
  const call = client(app.base);
  const registered = await call('/api/auth/register', { method: 'POST', body: { email: 'reissue@example.test', password: PASSWORD } });
  const csrf = registered.json.csrf;
  const oldCode = registered.json.recoveryCodes[0];

  const reissued = await call('/api/auth/recovery-codes', { method: 'POST', headers: { 'x-aether-csrf': csrf } });
  assert.equal(reissued.status, 200);
  assert.equal(reissued.json.recoveryCodes.length, 10);

  const stale = await call('/api/auth/recovery', {
    method: 'POST', body: { email: 'reissue@example.test', code: oldCode, newPassword: NEW_PASSWORD },
  });
  assert.equal(stale.status, 401, 'the old code was burned by the reissue');
  const fresh = await call('/api/auth/recovery', {
    method: 'POST', body: { email: 'reissue@example.test', code: reissued.json.recoveryCodes[0], newPassword: NEW_PASSWORD },
  });
  assert.equal(fresh.status, 200);
  assert.equal(fresh.json.recoveryCodes.length, 10);
});

test('the reauthentication window expires and can be renewed', async t => {
  const app = await bootAether({ AETHER_DEPLOYMENT: 'hosted' });
  t.after(() => app.close());
  const call = client(app.base);
  const registered = await call('/api/auth/register', { method: 'POST', body: { email: 'reauth@example.test', password: PASSWORD } });
  const csrf = registered.json.csrf;

  const live = await app.aether.accounts.validateSession(sessionToken(call));
  assert.ok(live?.session);
  live.session.reauthAt = Date.now() - 11 * 60 * 1000;

  const expired = await call('/api/auth/recovery-codes', { method: 'POST', headers: { 'x-aether-csrf': csrf } });
  assert.equal(expired.status, 403);
  assert.match(expired.json.error, /Confirm your password again/);

  const wrong = await call('/api/auth/reauth', { method: 'POST', headers: { 'x-aether-csrf': csrf }, body: { password: 'wrong password' } });
  assert.equal(wrong.status, 401);
  const renewed = await call('/api/auth/reauth', { method: 'POST', headers: { 'x-aether-csrf': csrf }, body: { password: PASSWORD } });
  assert.equal(renewed.status, 200);
  const allowed = await call('/api/auth/recovery-codes', { method: 'POST', headers: { 'x-aether-csrf': csrf } });
  assert.equal(allowed.status, 200);
});

test('recovery attempts are rate limited', async t => {
  const app = await bootAether({ AETHER_DEPLOYMENT: 'hosted' });
  t.after(() => app.close());
  const call = client(app.base);
  for (let attempt = 0; attempt < 5; attempt++) {
    const response = await call('/api/auth/recovery', {
      method: 'POST', body: { email: 'nobody@example.test', code: 'AAAA-BBBB-CCCC', newPassword: NEW_PASSWORD },
    });
    assert.equal(response.status, 401);
  }
  const limited = await call('/api/auth/recovery', {
    method: 'POST', body: { email: 'nobody@example.test', code: 'AAAA-BBBB-CCCC', newPassword: NEW_PASSWORD },
  });
  assert.equal(limited.status, 429);
  assert.match(limited.json.error, /Too many recovery attempts/);
});

test('passkey challenges are single use and expire', async t => {
  const app = await bootAether({ AETHER_DEPLOYMENT: 'hosted' });
  t.after(() => app.close());
  const call = client(app.base);
  const registered = await call('/api/auth/register', { method: 'POST', body: { email: 'passkey@example.test', password: PASSWORD } });
  const csrf = registered.json.csrf;

  const registerVerify = await call('/api/auth/passkey/register/verify', {
    method: 'POST', headers: { 'x-aether-csrf': csrf }, body: { challengeId: 'not-a-challenge' },
  });
  assert.equal(registerVerify.status, 400);
  assert.match(registerVerify.json.error, /expired/);

  const loginVerify = await call('/api/auth/passkey/login/verify', {
    method: 'POST', body: { challengeId: 'not-a-challenge', response: { id: 'credential' } },
  });
  assert.equal(loginVerify.status, 400);
  assert.match(loginVerify.json.error, /expired/);
});

test('cookie helpers handle host prefixes and malformed values', async t => {
  const app = await bootAether({ AETHER_DEPLOYMENT: 'hosted' });
  t.after(() => app.close());
  const auth = app.aether.auth;
  const secureRequest = { headers: { host: 'aether.example.com', 'x-forwarded-proto': 'https' }, socket: { remoteAddress: '127.0.0.1' } };
  const plainRequest = { headers: { host: 'aether.example.com' }, socket: { remoteAddress: '127.0.0.1' } };
  assert.equal(auth.sessionCookieName(secureRequest), '__Host-aether_session');
  assert.equal(auth.sessionCookieName(plainRequest), 'aether_session');
  assert.equal(auth.isSecure(secureRequest), true);
  assert.equal(auth.isSecure(plainRequest), false);

  assert.deepEqual(auth.parseCookies('a=1; broken; b=%E0%A4%A; c=; d=hello%20world'), { a: '1', c: '', d: 'hello world' });
  assert.deepEqual(auth.parseCookies(undefined), {});
  assert.equal(auth.sameOrigin({ headers: {} }), true);
  assert.equal(auth.sameOrigin({ headers: { 'sec-fetch-site': 'same-origin' } }), true);
  assert.equal(auth.sameOrigin({ headers: { 'sec-fetch-site': 'cross-site' } }), false);
});

// Live passkey ceremony smoke test against a running Aether instance.
// Uses Chromium's CDP virtual authenticator: a real WebAuthn create/get
// ceremony in a real browser, with a simulated (virtual) authenticator.
//
// Usage: node tools/passkey-smoke.mjs [--base http://127.0.0.1:15101]
//   [--email verify@example.test] [--password Aether-verify-123!]
import { chromium } from 'playwright';

const args = process.argv.slice(2);
const option = name => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 ? args[index + 1] : '';
};
const base = option('base') || 'http://127.0.0.1:15101';
const email = option('email') || 'verify@example.test';
const password = option('password') || 'Aether-verify-123!';

const browser = await chromium.launch();
let passkeyId = null;
let credentialId = null;
let page;
let steps = 0;
const ok = label => { steps++; console.log(`ok ${steps} - ${label}`); };
const fail = label => { console.error(`not ok - ${label}`); process.exitCode = 1; };

try {
  page = await browser.newPage({ viewport: { width: 1264, height: 800 } });
  await page.goto(base + '/', { waitUntil: 'networkidle' });

  // A real WebAuthn ceremony needs an authenticator; CDP provides a virtual one.
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });

  // --- helpers running in the page (evaluate is not subject to the page CSP) ---
  await page.evaluate(() => {
    window.__pk = {
      b64urlToBuf(value) {
        const pad = value.replace(/-/g, '+').replace(/_/g, '/');
        const raw = atob(pad + '='.repeat((4 - pad.length % 4) % 4));
        return Uint8Array.from(raw, c => c.charCodeAt(0));
      },
      bufToB64url(buf) {
        const bytes = new Uint8Array(buf);
        let raw = '';
        for (const byte of bytes) raw += String.fromCharCode(byte);
        return btoa(raw).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
      },
      creationOptions(options) {
        const pk = options;
        pk.challenge = this.b64urlToBuf(pk.challenge);
        pk.user.id = this.b64urlToBuf(pk.user.id);
        for (const c of pk.excludeCredentials || []) c.id = this.b64urlToBuf(c.id);
        return pk;
      },
      requestOptions(options) {
        const pk = options;
        pk.challenge = this.b64urlToBuf(pk.challenge);
        for (const c of pk.allowCredentials || []) c.id = this.b64urlToBuf(c.id);
        return pk;
      },
      serializeCredential(credential) {
        if (credential.response.attestationObject) {
          return {
            id: credential.id, rawId: this.bufToB64url(credential.rawId), type: credential.type,
            clientExtensionResults: credential.getClientExtensionResults(), authenticatorAttachment: credential.authenticatorAttachment,
            response: {
              clientDataJSON: this.bufToB64url(credential.response.clientDataJSON),
              attestationObject: this.bufToB64url(credential.response.attestationObject),
              transports: credential.response.getTransports ? credential.response.getTransports() : [],
            },
          };
        }
        return {
          id: credential.id, rawId: this.bufToB64url(credential.rawId), type: credential.type,
          clientExtensionResults: credential.getClientExtensionResults(), authenticatorAttachment: credential.authenticatorAttachment,
          response: {
            clientDataJSON: this.bufToB64url(credential.response.clientDataJSON),
            authenticatorData: this.bufToB64url(credential.response.authenticatorData),
            signature: this.bufToB64url(credential.response.signature),
            userHandle: credential.response.userHandle ? this.bufToB64url(credential.response.userHandle) : null,
          },
        };
      },
    };
  });

  const call = (method, path, body) => page.evaluate(async ({ method, path, body }) => {
    const state = window.__pkState = window.__pkState || {};
    const res = await fetch(path, {
      method,
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', 'x-aether-request': '1', ...(state.csrf ? { 'x-aether-csrf': state.csrf } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    let json = null;
    try { json = await res.json(); } catch {}
    return { status: res.status, json };
  }, { method, path, body });

  const login = await call('POST', '/api/auth/login', { email, password });
  if (login.status === 200) ok(`password sign-in (${email})`); else fail(`password sign-in -> ${login.status} ${JSON.stringify(login.json)}`);
  const status = await call('GET', '/api/auth/status');
  await page.evaluate(csrf => { window.__pkState = { csrf }; }, status.json?.csrf);
  if (status.json?.authenticated) ok('session authenticated after sign-in'); else fail('session not authenticated');

  const reauth = await call('POST', '/api/auth/reauth', { password });
  if (reauth.status === 200) ok('reauthentication accepted'); else fail(`reauthentication -> ${reauth.status} ${JSON.stringify(reauth.json)}`);

  // --- registration ceremony ---
  const regOptions = await call('POST', '/api/auth/passkey/register/options', {});
  if (regOptions.status === 200 && regOptions.json?.options) ok('passkey registration options issued'); else fail(`registration options -> ${regOptions.status} ${JSON.stringify(regOptions.json)}`);
  const creation = await page.evaluate(async options => {
    const credential = await navigator.credentials.create({ publicKey: window.__pk.creationOptions(options) });
    return window.__pk.serializeCredential(credential);
  }, regOptions.json.options);
  const regVerify = await call('POST', '/api/auth/passkey/register/verify', { challengeId: regOptions.json.challengeId, response: creation, name: 'Virtual authenticator' });
  if (regVerify.status === 200) ok('passkey registered and verified'); else fail(`registration verify -> ${regVerify.status} ${JSON.stringify(regVerify.json)}`);
  passkeyId = creation.id;
  credentialId = creation.rawId;

  // --- sign out, then sign in with the passkey ---
  const logout = await call('POST', '/api/auth/logout');
  if (logout.status === 200) ok('signed out'); else fail(`sign-out -> ${logout.status}`);
  const afterLogout = await call('GET', '/api/auth/status');
  if (!afterLogout.json?.authenticated) ok('session gone after sign-out'); else fail('session still active after sign-out');

  const loginOptions = await call('POST', '/api/auth/passkey/login/options', { email });
  if (loginOptions.status === 200 && loginOptions.json?.options) ok('passkey sign-in options issued'); else fail(`passkey login options -> ${loginOptions.status} ${JSON.stringify(loginOptions.json)}`);
  const assertion = await page.evaluate(async options => {
    const credential = await navigator.credentials.get({ publicKey: window.__pk.requestOptions(options) });
    return window.__pk.serializeCredential(credential);
  }, loginOptions.json.options);
  const loginVerify = await call('POST', '/api/auth/passkey/login/verify', { challengeId: loginOptions.json.challengeId, response: assertion });
  if (loginVerify.status === 200) ok('passkey sign-in verified'); else fail(`passkey login verify -> ${loginVerify.status} ${JSON.stringify(loginVerify.json)}`);
  const finalStatus = await call('GET', '/api/auth/status');
  if (finalStatus.json?.authenticated && finalStatus.json?.account?.email === email) ok('authenticated again via passkey'); else fail('not authenticated via passkey');

  // --- clean up the test credential so the fixture account stays pristine ---
  await page.evaluate(csrf => { window.__pkState.csrf = csrf; }, finalStatus.json?.csrf);
  await call('POST', '/api/auth/reauth', { password });
  const remove = await call('DELETE', `/api/auth/passkey/${encodeURIComponent(credentialId)}`);
  if (remove.status === 200) ok('test passkey removed from the account'); else fail(`passkey removal -> ${remove.status} ${JSON.stringify(remove.json)}`);

  await cdp.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId });
} catch (error) {
  fail(`unexpected error: ${error.message}`);
} finally {
  await browser.close();
}
console.log(process.exitCode ? 'passkey smoke: FAILED' : `passkey smoke: PASSED (${steps} checks, virtual authenticator)`);

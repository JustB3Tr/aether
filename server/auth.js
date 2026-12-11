import { Router } from 'express';
import { createHash, randomBytes } from 'node:crypto';
import { isIP } from 'node:net';
import { join } from 'node:path';
import { writeFile, mkdir } from 'node:fs/promises';
import {
  generateAuthenticationOptions, generateRegistrationOptions,
  verifyAuthenticationResponse, verifyRegistrationResponse,
} from '@simplewebauthn/server';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import nodemailer from 'nodemailer';
import { normalizeEmail, validEmail, validatePassword, verifyPassword } from './accounts.js';
import { TokenBuckets } from '../security/public-guard.js';
import { META_KEYS } from './profile.js';
import { createJsonStore } from './store.js';

const GOOGLE_JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
const GOOGLE_ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
const SESSION_COOKIE = 'aether_session';
const SECURE_SESSION_COOKIE = '__Host-aether_session';
const REAUTH_WINDOW = 10 * 60 * 1000;
const CHALLENGE_TTL = 5 * 60 * 1000;

function apiError(status, message) {
  return Object.assign(new Error(message), { status, expose: true });
}

function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const index = part.indexOf('=');
    if (index < 0) continue;
    const key = part.slice(0, index).trim();
    if (!key) continue;
    try { out[key] = decodeURIComponent(part.slice(index + 1).trim()); } catch {}
  }
  return out;
}

export function createAuth({ config, accounts, profiles, audit, analytics, flags, clientIP, requestOrigin, now = Date.now }) {
  const challenges = new Map();
  const oidcStates = new Map();
  const outbox = join(config.usersDir, 'system', 'mail-outbox');
  const bootstrapStore = createJsonStore({ root: join(config.usersDir, 'system') });
  let mailer = null;
  if (config.smtpUrl) mailer = nodemailer.createTransport(config.smtpUrl);
  const registrationOpen = () => flags?.get?.().registrations !== false && !flags?.get?.().maintenance;

  const limits = {
    login: new TokenBuckets({ capacity: 10, perSecond: 10 / 60 }),
    register: new TokenBuckets({ capacity: 5, perSecond: 5 / 3600 }),
    recovery: new TokenBuckets({ capacity: 5, perSecond: 5 / 3600 }),
    passkey: new TokenBuckets({ capacity: 30, perSecond: 30 / 60 }),
    oidc: new TokenBuckets({ capacity: 20, perSecond: 20 / 60 }),
    general: new TokenBuckets({ capacity: 120, perSecond: 2 }),
  };

  function isSecure(req) {
    return requestOrigin(req).protocol === 'https:';
  }

  function cookieName(req) {
    return isSecure(req) ? SECURE_SESSION_COOKIE : SESSION_COOKIE;
  }

  function setSessionCookie(req, res, token) {
    const isHosted = config.hosted === true;
    const sameSite = isHosted ? 'none' : 'lax';
    const secure = isSecure(req) || isHosted; // Hosted deployments are always HTTPS behind Caddy
    res.cookie(cookieName(req), token, {
      httpOnly: true, sameSite, secure, path: '/',
      maxAge: config.sessionDays * 24 * 60 * 60 * 1000,
    });
  }

  function clearSessionCookie(req, res) {
    const isHosted = config.hosted === true;
    const sameSite = isHosted ? 'none' : 'lax';
    const secure = isSecure(req) || isHosted;
    res.clearCookie(cookieName(req), { httpOnly: true, sameSite, secure, path: '/' });
  }

  function sameOrigin(req) {
    const origin = req.headers.origin;
    if (!origin) return req.headers['sec-fetch-site'] !== 'cross-site';
    try { return new URL(origin).origin === requestOrigin(req).origin; } catch { return false; }
  }

  function requireFreshRequest(req) {
    if (!sameOrigin(req)) throw apiError(403, 'Request must come from this Aether origin');
    if (req.method !== 'GET' && req.method !== 'HEAD' && req.headers['x-aether-request'] !== '1') {
      throw apiError(403, 'Aether request header is required');
    }
  }

  async function attachSession(req, _res, next) {
    try {
      const token = parseCookies(req.headers.cookie)[cookieName(req)];
      req.auth = token ? await accounts.validateSession(token) : null;
      req.sessionToken = token || null;
      next();
    } catch (error) { next(error); }
  }

  function requireAuth(req, _res, next) {
    if (!req.auth) return next(apiError(401, 'Sign in to continue'));
    next();
  }

  function requireAdmin(req, _res, next) {
    if (!req.auth) return next(apiError(401, 'Sign in to continue'));
    if (!req.auth.account.roles.includes('admin')) return next(apiError(403, 'Administrator access is required'));
    next();
  }

  function csrfToken(req) {
    return req.auth?.session?.csrf || null;
  }

  function requireCsrf(req, _res, next) {
    if (!req.auth) return next(apiError(401, 'Sign in to continue'));
    if (!sameOrigin(req)) return next(apiError(403, 'Request must come from this Aether origin'));
    if (req.headers['x-aether-csrf'] !== req.auth.session.csrf) return next(apiError(403, 'Invalid request token. Reload the page and try again'));
    next();
  }

  function requireReauth(req, _res, next) {
    if (!req.auth?.session?.reauthAt || now() - req.auth.session.reauthAt > REAUTH_WINDOW) {
      return next(apiError(403, 'Confirm your password again to continue'));
    }
    next();
  }

  // Invite-only gate. With no configured list, any email is allowed (development default).
  const emailAllowed = email => !config.allowedEmails.length || config.allowedEmails.includes(normalizeEmail(email));

  async function maybeBootstrapAdmin(account) {
    if (!config.adminEmail || account.email !== config.adminEmail || account.roles.includes('admin')) return account;
    // Bootstrap happens once per installation. A later demotion is not undone by a login,
    // and a re-registered address cannot regain the role.
    const record = await bootstrapStore.read('admin-bootstrap', { schemaVersion: 1, bootstrapped: null });
    if (record.bootstrapped) return account;
    const existingAdmins = (await accounts.listAccounts({ limit: 100 })).accounts.filter(item => item.roles.includes('admin'));
    if (existingAdmins.length) return account;
    if (config.smtpUrl && !account.emailVerified) return account;
    const updated = await accounts.updateRoles(account.id, [...account.roles, 'admin']);
    await bootstrapStore.write('admin-bootstrap', { schemaVersion: 1, bootstrapped: { accountId: account.id, at: new Date(now()).toISOString() } });
    audit({ action: 'admin.bootstrapped', actor: 'system', target: account.id });
    return updated;
  }

  // When AETHER_ADMIN_EMAILS is configured it is the source of truth for roles:
  // listed accounts are administrators, every other allowed account is a plain user.
  async function applyConfiguredRoles(account) {
    if (!config.adminEmails.length) return maybeBootstrapAdmin(account);
    const shouldBeAdmin = config.adminEmails.includes(account.email);
    const isAdmin = account.roles.includes('admin');
    if (shouldBeAdmin === isAdmin) return account;
    const roles = shouldBeAdmin ? [...new Set([...account.roles, 'admin'])] : account.roles.filter(role => role !== 'admin');
    const updated = await accounts.updateRoles(account.id, roles.length ? roles : ['user']);
    audit({ action: 'admin.roles_synced', actor: 'system', target: account.id, detail: { roles: updated.roles } });
    return updated;
  }

  async function loginAccount(req, res, account, { rotate = null } = {}) {
    account = await applyConfiguredRoles(account);
    const previous = rotate || req.sessionToken;
    const { token, csrf } = previous
      ? accounts.rotateSession(previous, account, { userAgent: req.headers['user-agent'] || '' })
      : accounts.createSession(account, { userAgent: req.headers['user-agent'] || '' });
    setSessionCookie(req, res, token);
    audit({ action: 'auth.login', actor: account.id, target: account.id, detail: { method: req.authMethod || 'password' } });
    return { account: accounts.publicAccount(account), csrf };
  }

  function challengeID() {
    return randomBytes(18).toString('base64url');
  }

  function storeChallenge(kind, data) {
    const id = challengeID();
    challenges.set(id, { ...data, kind, expires: now() + CHALLENGE_TTL });
    for (const [key, value] of challenges) if (value.expires < now()) challenges.delete(key);
    return id;
  }

  function takeChallenge(id, kind) {
    const data = challenges.get(id);
    challenges.delete(id);
    if (!data || data.kind !== kind || data.expires < now()) throw apiError(400, 'Passkey request expired. Try again');
    return data;
  }

  function rpID(req) {
    const origin = config.appOrigin || requestOrigin(req).origin;
    const host = new URL(origin).hostname;
    // WebAuthn RP IDs are domains (or localhost for development), never IP literals.
    if (isIP(host)) throw apiError(400, 'Passkeys require a domain name or localhost, not an IP address');
    return host;
  }

  async function sendMail({ to, subject, text }) {
    if (!mailer) {
      if (config.production) return { delivered: false, reason: 'Email delivery is not configured' };
      await mkdir(outbox, { recursive: true });
      const file = join(outbox, `${now()}-${randomBytes(4).toString('hex')}.json`);
      await writeFile(file, JSON.stringify({ to, subject, text, at: new Date(now()).toISOString() }, null, 2), { mode: 0o600 });
      return { delivered: false, outbox: true };
    }
    await mailer.sendMail({ from: config.mailFrom, to, subject, text });
    return { delivered: true };
  }

  const router = Router();

  router.get('/status', (req, res) => {
    const account = req.auth?.account;
    res.json({
      authenticated: Boolean(account),
      account: account ? accounts.publicAccount(account) : null,
      csrf: csrfToken(req),
      deployment: config.deployment,
      version: config.version,
      providers: {
        password: true,
        google: Boolean(config.googleClientId && config.googleClientSecret),
        passkeys: true,
      },
      emailDelivery: Boolean(mailer),
      reauthRequired: Boolean(req.auth && (!req.auth.session.reauthAt || now() - req.auth.session.reauthAt > REAUTH_WINDOW)),
    });
  });

  router.post('/register', async (req, res, next) => {
    try {
      requireFreshRequest(req);
      if (!registrationOpen()) throw apiError(403, 'New account registration is currently closed');
      if (!limits.register.take(clientIP(req))) throw apiError(429, 'Too many account attempts. Try again later');
      const email = normalizeEmail(req.body?.email);
      if (!validEmail(email)) throw apiError(400, 'Enter a valid email address');
      if (!emailAllowed(email)) throw apiError(403, 'This Aether instance is invite-only');
      validatePassword(req.body?.password);
      if (req.body?.password !== req.body?.confirm && req.body?.confirm !== undefined) throw apiError(400, 'Passwords do not match');
      const account = await accounts.createAccount({ email, password: req.body.password });
      await profiles.ensureProfile(account);
      const codes = await accounts.issueRecoveryCodes(account.id);
      analytics.signup();
      const result = await loginAccount(req, res, account);
      audit({ action: 'auth.register', actor: account.id, target: account.id });
      res.status(201).json({ ...result, recoveryCodes: codes, emailVerification: mailer ? 'sent' : 'unavailable' });
      if (mailer) {
        // The response is already sent: this block must never reach next(error).
        void (async () => {
          const token = randomBytes(24).toString('base64url');
          const updated = await accounts.loadAccount(account.id);
          if (!updated) return;
          updated.emailVerification = { tokenHash: createHash('sha256').update(token).digest('hex'), expires: now() + 24 * 60 * 60 * 1000 };
          await accounts.saveAccount(updated);
          const origin = config.appOrigin || requestOrigin(req).origin;
          await sendMail({ to: email, subject: 'Verify your Aether email', text: `Open ${origin}/api/auth/verify-email?token=${token} to verify your email.` });
        })().catch(error => console.error('[auth] verification mail failed:', error.message));
      }
    } catch (error) { next(error); }
  });

  router.post('/login', async (req, res, next) => {
    try {
      requireFreshRequest(req);
      const email = normalizeEmail(req.body?.email);
      if (!limits.login.take(clientIP(req)) || !limits.login.take(`email:${email}`)) throw apiError(429, 'Too many sign-in attempts. Try again shortly');
      const account = await accounts.verifyCredentials(email, req.body?.password);
      if (!account || !emailAllowed(account.email)) { audit({ action: 'auth.login_failed', actor: null, target: null }); throw apiError(401, 'Email or password is incorrect'); }
      req.authMethod = 'password';
      const result = await loginAccount(req, res, account);
      res.json(result);
    } catch (error) { next(error); }
  });

  router.post('/logout', requireCsrf, (req, res) => {
    accounts.revokeSession(req.sessionToken);
    audit({ action: 'auth.logout', actor: req.auth.account.id, target: req.auth.account.id });
    clearSessionCookie(req, res);
    res.json({ ok: true });
  });

  router.post('/logout-all', requireCsrf, (req, res) => {
    const count = accounts.revokeAllSessions(req.auth.account.id);
    audit({ action: 'auth.logout_all', actor: req.auth.account.id, target: req.auth.account.id, detail: { count } });
    clearSessionCookie(req, res);
    res.json({ ok: true, revoked: count });
  });

  router.post('/reauth', requireCsrf, async (req, res, next) => {
    try {
      const account = req.auth.account;
      if (!account.password || !await verifyPassword(req.body?.password, account.password.hash)) {
        audit({ action: 'auth.reauth_failed', actor: account.id, target: account.id });
        throw apiError(401, 'Password is incorrect');
      }
      req.auth.session.reauthAt = now();
      await accounts.persistSessions();
      res.json({ ok: true, reauthAt: req.auth.session.reauthAt });
    } catch (error) { next(error); }
  });

  router.get('/sessions', requireAuth, (req, res) => {
    res.json({ sessions: accounts.listSessions(req.auth.account.id, req.auth.key) });
  });

  router.post('/sessions/:id/revoke', requireCsrf, (req, res, next) => {
    try {
      const target = accounts.listSessions(req.auth.account.id, req.auth.key).find(session => session.id === req.params.id);
      if (!target) throw apiError(404, 'Session not found');
      if (target.current) throw apiError(400, 'Sign out instead of revoking the current session');
      accounts.revokeSessionById(req.auth.account.id, target.id);
      res.json({ ok: true });
    } catch (error) { next(error); }
  });

  router.post('/recovery', async (req, res, next) => {
    try {
      requireFreshRequest(req);
      if (!limits.recovery.take(clientIP(req))) throw apiError(429, 'Too many recovery attempts. Try again later');
      // Validate before consuming the single-use code, so a weak password does
      // not burn the user's only recovery credential.
      validatePassword(req.body?.newPassword);
      const account = await accounts.consumeRecoveryCode(req.body?.email, req.body?.code);
      if (!account || !emailAllowed(account.email)) throw apiError(401, 'Email or recovery code is incorrect');
      await accounts.setPassword(account.id, req.body.newPassword);
      const fresh = await accounts.loadAccount(account.id);
      const codes = await accounts.issueRecoveryCodes(account.id);
      const result = await loginAccount(req, res, fresh);
      res.json({ ...result, recoveryCodes: codes });
    } catch (error) { next(error); }
  });

  router.post('/recovery-codes', requireCsrf, requireReauth, async (req, res, next) => {
    try {
      const codes = await accounts.issueRecoveryCodes(req.auth.account.id);
      res.json({ recoveryCodes: codes });
    } catch (error) { next(error); }
  });

  router.post('/password', requireCsrf, requireReauth, async (req, res, next) => {
    try {
      const account = req.auth.account;
      if (account.password && !await verifyPassword(req.body?.currentPassword, account.password.hash)) throw apiError(401, 'Current password is incorrect');
      validatePassword(req.body?.newPassword);
      await accounts.setPassword(account.id, req.body.newPassword);
      const fresh = await accounts.loadAccount(account.id);
      const result = await loginAccount(req, res, fresh, { rotate: req.sessionToken });
      res.json(result);
    } catch (error) { next(error); }
  });

  // ---- Passkeys ----
  router.post('/passkey/register/options', requireAuth, requireReauth, async (req, res, next) => {
    try {
      requireFreshRequest(req);
      if (!limits.passkey.take(clientIP(req))) throw apiError(429, 'Too many passkey attempts');
      const account = req.auth.account;
      const id = rpID(req);
      const options = await generateRegistrationOptions({
        rpName: config.rpName, rpID: id,
        userName: account.email, userDisplayName: account.email.split('@')[0],
        userID: new TextEncoder().encode(account.id),
        attestationType: 'none',
        excludeCredentials: (account.passkeys || []).map(passkey => ({ id: passkey.credentialId, transports: passkey.transports || [] })),
        authenticatorSelection: { residentKey: 'preferred', userVerification: 'preferred' },
      });
      const challenge = storeChallenge('register', { challenge: options.challenge, accountId: account.id });
      res.json({ options, challengeId: challenge });
    } catch (error) { next(error); }
  });

  router.post('/passkey/register/verify', requireAuth, requireCsrf, requireReauth, async (req, res, next) => {
    try {
      requireFreshRequest(req);
      const pending = takeChallenge(req.body?.challengeId, 'register');
      if (pending.accountId !== req.auth.account.id) throw apiError(403, 'Passkey request does not belong to this account');
      const verification = await verifyRegistrationResponse({
        response: req.body?.response,
        expectedChallenge: pending.challenge,
        expectedOrigin: requestOrigin(req).origin,
        expectedRPID: rpID(req),
        requireUserVerification: true,
      });
      if (!verification.verified) throw apiError(400, 'Passkey could not be verified');
      const info = verification.registrationInfo;
      const credential = info.credential || info;
      await accounts.addPasskey(req.auth.account.id, {
        credentialId: credential.id,
        publicKey: Buffer.from(credential.publicKey).toString('base64url'),
        counter: credential.counter || 0,
        transports: credential.transports || req.body?.response?.response?.transports || [],
        name: String(req.body?.name || 'Passkey').slice(0, 60),
        createdAt: new Date(now()).toISOString(),
        backedUp: Boolean(info.credentialBackedUp),
      });
      res.json({ ok: true });
    } catch (error) { next(error); }
  });

  router.delete('/passkey/:credentialId', requireAuth, requireCsrf, requireReauth, async (req, res, next) => {
    try {
      await accounts.removePasskey(req.auth.account.id, req.params.credentialId);
      res.json({ ok: true });
    } catch (error) { next(error); }
  });

  router.post('/passkey/login/options', async (req, res, next) => {
    try {
      requireFreshRequest(req);
      if (!limits.passkey.take(clientIP(req))) throw apiError(429, 'Too many passkey attempts');
      const email = normalizeEmail(req.body?.email || '');
      const account = email ? await accounts.findAccountByEmail(email) : null;
      // Do not reveal whether a non-invited address exists or has passkeys.
      const eligible = account && emailAllowed(account.email) ? account : null;
      const options = await generateAuthenticationOptions({
        rpID: rpID(req),
        userVerification: 'preferred',
        allowCredentials: eligible?.passkeys?.map(passkey => ({ id: passkey.credentialId, transports: passkey.transports })) || [],
      });
      const challenge = storeChallenge('login', { challenge: options.challenge, accountId: eligible?.id || null });
      res.json({ options, challengeId: challenge });
    } catch (error) { next(error); }
  });

  router.post('/passkey/login/verify', async (req, res, next) => {
    try {
      requireFreshRequest(req);
      const pending = takeChallenge(req.body?.challengeId, 'login');
      const credentialId = req.body?.response?.id;
      const found = await accounts.findPasskey(credentialId);
      if (!found || !emailAllowed(found.account.email)) throw apiError(401, 'Passkey is not recognized');
      if (pending.accountId && pending.accountId !== found.account.id) throw apiError(401, 'Passkey is not recognized');
      const verification = await verifyAuthenticationResponse({
        response: req.body.response,
        expectedChallenge: pending.challenge,
        expectedOrigin: requestOrigin(req).origin,
        expectedRPID: rpID(req),
        credential: {
          id: found.passkey.credentialId,
          publicKey: Buffer.from(found.passkey.publicKey, 'base64url'),
          counter: found.passkey.counter,
          transports: found.passkey.transports,
        },
        requireUserVerification: true,
      });
      if (!verification.verified) throw apiError(401, 'Passkey could not be verified');
      await accounts.updatePasskeyCounter(found.account.id, found.passkey.credentialId, verification.authenticationInfo.newCounter);
      req.authMethod = 'passkey';
      const result = await loginAccount(req, res, found.account);
      res.json(result);
    } catch (error) { next(error); }
  });

  // ---- Google OIDC ----
  router.get('/oidc/google/start', async (req, res, next) => {
    try {
      if (!config.googleClientId || !config.googleClientSecret) throw apiError(404, 'Google sign-in is not configured');
      if (!limits.oidc.take(clientIP(req))) throw apiError(429, 'Too many sign-in attempts');
      const state = randomBytes(24).toString('base64url');
      const nonce = randomBytes(24).toString('base64url');
      const verifier = randomBytes(32).toString('base64url');
      const redirectUri = `${config.appOrigin || requestOrigin(req).origin}/api/auth/oidc/google/callback`;
      oidcStates.set(state, { nonce, verifier, redirectUri, expires: now() + 10 * 60 * 1000 });
      // Bind the state to this browser so an attacker cannot start a flow and trick a
      // victim into completing it (login CSRF).
      res.cookie('aether_oidc_state', state, { httpOnly: true, sameSite: 'lax', secure: isSecure(req), path: '/api/auth/oidc/google', maxAge: 10 * 60 * 1000 });
      for (const [key, value] of oidcStates) if (value.expires < now()) oidcStates.delete(key);
      const params = new URLSearchParams({
        client_id: config.googleClientId, redirect_uri: redirectUri, response_type: 'code',
        scope: 'openid email profile', state, nonce,
        code_challenge: createHash('sha256').update(verifier).digest('base64url'),
        code_challenge_method: 'S256', prompt: 'select_account',
      });
      res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
    } catch (error) { next(error); }
  });

  router.get('/oidc/google/callback', async (req, res) => {
    const fail = reason => res.redirect(`/#auth?error=${encodeURIComponent(reason)}`);
    try {
      const state = String(req.query.state || '');
      const pending = oidcStates.get(state);
      oidcStates.delete(state);
      const boundState = parseCookies(req.headers.cookie).aether_oidc_state;
      res.clearCookie('aether_oidc_state', { path: '/api/auth/oidc/google' });
      if (!pending || pending.expires < now() || boundState !== state) return fail('Sign-in request expired');
      if (!req.query.code) return fail('Google sign-in was cancelled');
      const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: config.googleClientId, client_secret: config.googleClientSecret, code: String(req.query.code),
          code_verifier: pending.verifier, grant_type: 'authorization_code', redirect_uri: pending.redirectUri,
        }),
      });
      if (!tokenResponse.ok) return fail('Google sign-in could not be completed');
      const tokens = await tokenResponse.json();
      const { payload } = await jwtVerify(tokens.id_token, GOOGLE_JWKS, { issuer: GOOGLE_ISSUERS, audience: config.googleClientId });
      if (payload.nonce !== pending.nonce) return fail('Google sign-in could not be verified');
      const email = normalizeEmail(payload.email);
      if (!payload.email_verified || !validEmail(email)) return fail('Google did not provide a verified email');
      if (!emailAllowed(email)) return fail('This Aether instance is invite-only');
      if (pending.linkAccountId) {
        const target = await accounts.loadAccount(pending.linkAccountId);
        if (!target) return fail('Account no longer exists');
        if (req.auth?.account?.id !== pending.linkAccountId) return fail('Sign in as the account you are linking');
        await accounts.linkOidc(target.id, 'google', { sub: payload.sub, email });
        return res.redirect('/#settings?linked=google');
      }
      let account = await accounts.findAccountByOidc('google', payload.sub);
      if (!account) {
        const existing = await accounts.findAccountByEmail(email);
        if (existing) return fail('Sign in with your password, then link Google from Settings');
        if (!registrationOpen()) return fail('New account registration is currently closed');
        account = await accounts.createAccount({ email, roles: ['user'], emailVerified: true, oidc: { sub: payload.sub } });
        await profiles.ensureProfile(account);
        analytics.signup();
      }
      account = await applyConfiguredRoles(account);
      const { token } = accounts.createSession(account, { userAgent: req.headers['user-agent'] || '' });
      res.cookie(isSecure(req) ? SECURE_SESSION_COOKIE : SESSION_COOKIE, token, {
        httpOnly: true, sameSite: 'lax', secure: isSecure(req), path: '/', maxAge: config.sessionDays * 24 * 60 * 60 * 1000,
      });
      audit({ action: 'auth.login', actor: account.id, target: account.id, detail: { method: 'google' } });
      res.redirect('/#home');
    } catch {
      fail('Google sign-in could not be completed');
    }
  });

  router.post('/oidc/google/link', requireAuth, requireCsrf, requireReauth, async (req, res, next) => {
    try {
      if (!config.googleClientId || !config.googleClientSecret) throw apiError(404, 'Google sign-in is not configured');
      // Linking uses the same verified callback; store the intended account.
      const state = randomBytes(24).toString('base64url');
      const nonce = randomBytes(24).toString('base64url');
      const verifier = randomBytes(32).toString('base64url');
      const redirectUri = `${config.appOrigin || requestOrigin(req).origin}/api/auth/oidc/google/callback`;
      oidcStates.set(state, { nonce, verifier, redirectUri, linkAccountId: req.auth.account.id, expires: now() + 10 * 60 * 1000 });
      for (const [key, value] of oidcStates) if (value.expires < now()) oidcStates.delete(key);
      res.cookie('aether_oidc_state', state, { httpOnly: true, sameSite: 'lax', secure: isSecure(req), path: '/api/auth/oidc/google', maxAge: 10 * 60 * 1000 });
      const params = new URLSearchParams({
        client_id: config.googleClientId, redirect_uri: redirectUri, response_type: 'code',
        scope: 'openid email profile', state, nonce,
        code_challenge: createHash('sha256').update(verifier).digest('base64url'), code_challenge_method: 'S256', prompt: 'select_account',
      });
      res.json({ redirect: `https://accounts.google.com/o/oauth2/v2/auth?${params}` });
    } catch (error) { next(error); }
  });

  // ---- Email verification ----
  router.get('/verify-email', async (req, res) => {
    try {
      if (!req.auth) return res.redirect('/#auth?error=Sign%20in%20to%20verify%20your%20email');
      const hash = createHash('sha256').update(String(req.query.token || '')).digest('hex');
      const account = req.auth.account;
      if (!account.emailVerification || account.emailVerification.tokenHash !== hash || account.emailVerification.expires < now()) {
        return res.redirect('/#settings?verify=invalid');
      }
      account.emailVerified = true;
      delete account.emailVerification;
      await accounts.saveAccount(account);
      audit({ action: 'account.email_verified', actor: account.id, target: account.id });
      return res.redirect('/#settings?verify=ok');
    } catch {
      return res.redirect('/#settings?verify=invalid');
    }
  });

  // ---- Account export and deletion ----
  router.get('/export', requireAuth, async (req, res, next) => {
    try {
      const profile = await profiles.ensureProfile(req.auth.account);
      res.setHeader('Content-Disposition', `attachment; filename="aether-account-${req.auth.account.id}.json"`);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ exportedAt: new Date(now()).toISOString(), account: accounts.publicAccount(req.auth.account), profile });
    } catch (error) { next(error); }
  });

  router.delete('/account', requireAuth, requireCsrf, requireReauth, async (req, res, next) => {
    try {
      if (req.body?.confirm !== 'DELETE') throw apiError(400, 'Type DELETE to confirm account deletion');
      const account = req.auth.account;
      await profiles.clearProfile(account.profileId).catch(() => {});
      await accounts.deleteAccount(account.id);
      clearSessionCookie(req, res);
      res.json({ ok: true });
    } catch (error) { next(error); }
  });

  return {
    router, attachSession, requireAuth, requireAdmin, requireCsrf, requireReauth,
    csrfToken, requestOrigin, sameOrigin, limits, clientIP, isSecure, parseCookies, sessionCookieName: cookieName,
  };
}

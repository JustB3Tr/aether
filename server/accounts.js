import { createHash, randomBytes, randomUUID, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { join } from 'node:path';
import { createJsonStore } from './store.js';

const scrypt = promisify(scryptCallback);

// Memory-hard password hashing with Node's built-in scrypt. This is the Argon2id
// equivalent required by the brief without a native module, so the same code runs
// on linux/amd64 and linux/arm64. Parameters are versioned in the stored string.
const PASSWORD = { N: 65536, r: 8, p: 1, keylen: 64, maxmem: 128 * 1024 * 1024, version: 1 };
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// 32 symbols: a power of two, so byte % 32 is unbiased.
const RECOVERY_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const SESSION_BYTES = 32;

export function normalizeEmail(value) {
  return String(value || '').trim().toLowerCase();
}

export function validEmail(value) {
  const email = normalizeEmail(value);
  return email.length <= 254 && EMAIL.test(email);
}

export function validatePassword(value) {
  const password = String(value || '');
  if (password.length < 10) throw Object.assign(new Error('Password must be at least 10 characters'), { status: 400, expose: true });
  if (password.length > 200) throw Object.assign(new Error('Password must be at most 200 characters'), { status: 400, expose: true });
  return password;
}

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const hash = await scrypt(validatePassword(password), salt, PASSWORD.keylen, { N: PASSWORD.N, r: PASSWORD.r, p: PASSWORD.p, maxmem: PASSWORD.maxmem });
  return `scrypt$${PASSWORD.version}$${PASSWORD.N}$${PASSWORD.r}$${PASSWORD.p}$${salt.toString('base64url')}$${hash.toString('base64url')}`;
}

export async function verifyPassword(password, stored) {
  try {
    const [kind, version, N, r, p, salt, hash] = String(stored || '').split('$');
    if (kind !== 'scrypt' || Number(version) !== PASSWORD.version) return false;
    const expected = Buffer.from(hash, 'base64url');
    const actual = await scrypt(String(password), Buffer.from(salt, 'base64url'), expected.length, { N: Number(N), r: Number(r), p: Number(p), maxmem: PASSWORD.maxmem });
    return expected.length === actual.length && timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

const digest = value => createHash('sha256').update(value).digest('hex');

export function generateRecoveryCode() {
  const bytes = randomBytes(12);
  let raw = '';
  for (const byte of bytes) raw += RECOVERY_ALPHABET[byte % 32];
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8)}`;
}

function publicAccount(account) {
  if (!account) return null;
  return {
    id: account.id,
    email: account.email,
    emailVerified: Boolean(account.emailVerified),
    roles: account.roles,
    profileId: account.profileId,
    createdAt: account.createdAt,
    hasPassword: Boolean(account.password),
    passkeyCount: account.passkeys?.length || 0,
    googleLinked: Boolean(account.oidc?.google),
  };
}

export function createAccounts({ usersDir, sessionDays = 30, audit = () => {}, now = Date.now }) {
  const accountStore = createJsonStore({ root: join(usersDir, 'accounts') });
  const systemStore = createJsonStore({ root: join(usersDir, 'system') });
  const byEmail = new Map();
  const byOidc = new Map();
  const byPasskey = new Map();
  const accountCache = new Map();
  let sessions = new Map();
  let sessionsLoaded = false;
  let sessionsDirty = false;
  let sessionsSave = null;

  const sessionKey = token => digest(`aether-session:${token}`);

  async function loadAccount(id) {
    if (accountCache.has(id)) return accountCache.get(id);
    const account = await accountStore.read(id, null);
    if (account) accountCache.set(id, account);
    return account;
  }

  function indexAccount(account) {
    if (account.email) byEmail.set(account.email, account.id);
    if (account.oidc?.google?.sub) byOidc.set(`google:${account.oidc.google.sub}`, account.id);
    for (const passkey of account.passkeys || []) byPasskey.set(passkey.credentialId, account.id);
  }

  async function initialize() {
    const ids = await accountStore.listIds();
    for (const id of ids) {
      const account = await accountStore.read(id, null);
      if (!account) continue;
      accountCache.set(id, account);
      indexAccount(account);
    }
    const document = await systemStore.read('sessions', { schemaVersion: 1, sessions: {} });
    sessions = new Map(Object.entries(document.sessions || {}));
    sessionsLoaded = true;
    await persistSessions();
  }

  async function persistSessions(force = false) {
    if (!sessionsLoaded || (!sessionsDirty && !force)) return;
    sessionsDirty = false;
    const current = now();
    for (const [key, session] of sessions) if (session.expiresAt <= current || session.revokedAt) sessions.delete(key);
    const document = { schemaVersion: 1, sessions: Object.fromEntries(sessions) };
    sessionsSave = systemStore.write('sessions', document).catch(error => { console.error('[accounts] session persistence failed:', error.code || error.message); });
    await sessionsSave;
  }

  async function saveAccount(account) {
    account.updatedAt = new Date(now()).toISOString();
    const saved = await accountStore.write(account.id, account);
    accountCache.set(account.id, saved);
    indexAccount(saved);
    return saved;
  }

  async function findAccountByEmail(email) {
    const id = byEmail.get(normalizeEmail(email));
    return id ? loadAccount(id) : null;
  }

  async function createAccount({ email, password = null, roles = ['user'], profileId = randomUUID(), emailVerified = false, oidc = null }) {
    if (!validEmail(email)) throw Object.assign(new Error('Enter a valid email address'), { status: 400, expose: true });
    const normalized = normalizeEmail(email);
    if (byEmail.has(normalized)) throw Object.assign(new Error('An account with that email already exists'), { status: 409, expose: true });
    if (oidc?.sub && byOidc.has(`google:${oidc.sub}`)) throw Object.assign(new Error('That provider account is already linked'), { status: 409, expose: true });
    let passwordHash = null;
    if (password) passwordHash = await hashPassword(password);
    const account = {
      schemaVersion: 1,
      id: randomUUID(),
      email: normalized,
      emailVerified: Boolean(emailVerified),
      password: passwordHash ? { hash: passwordHash, updatedAt: new Date(now()).toISOString() } : null,
      roles: [...new Set(roles.filter(role => ['user', 'admin'].includes(role)))],
      profileId,
      passkeys: [],
      oidc: oidc?.sub ? { google: { sub: oidc.sub, email: normalized, linkedAt: new Date(now()).toISOString() } } : {},
      recoveryCodes: [],
      sessionEpoch: 1,
      createdAt: new Date(now()).toISOString(),
      updatedAt: new Date(now()).toISOString(),
    };
    if (!account.roles.length) account.roles.push('user');
    const saved = await saveAccount(account);
    audit({ action: 'account.created', actor: saved.id, target: saved.id, detail: { roles: saved.roles } });
    return saved;
  }

  async function verifyCredentials(email, password) {
    const account = await findAccountByEmail(email);
    // Always perform a hash so unknown emails do not answer noticeably faster.
    const stored = account?.password?.hash || `scrypt$1$${PASSWORD.N}$${PASSWORD.r}$${PASSWORD.p}$${Buffer.alloc(16).toString('base64url')}$${Buffer.alloc(64).toString('base64url')}`;
    const valid = await verifyPassword(String(password || ''), stored);
    if (!account || !account.password || !valid) return null;
    return account;
  }

  function createSession(account, { userAgent = '' } = {}) {
    const token = randomBytes(SESSION_BYTES).toString('base64url');
    const csrf = randomBytes(SESSION_BYTES).toString('base64url');
    const key = sessionKey(token);
    const created = now();
    sessions.set(key, {
      id: randomUUID(),
      accountId: account.id,
      csrf,
      createdAt: created,
      expiresAt: created + sessionDays * 24 * 60 * 60 * 1000,
      lastSeenAt: created,
      // A freshly authenticated session counts as a recent reauthentication for
      // sensitive actions; after the window the user must confirm again.
      reauthAt: created,
      userAgent: String(userAgent).slice(0, 180),
      epoch: account.sessionEpoch || 1,
    });
    sessionsDirty = true;
    void persistSessions();
    return { token, csrf };
  }

  async function validateSession(token) {
    if (!token) return null;
    const key = sessionKey(token);
    const session = sessions.get(key);
    if (!session || session.revokedAt || session.expiresAt <= now()) return null;
    const account = await loadAccount(session.accountId);
    if (!account || (account.sessionEpoch || 1) !== session.epoch) return null;
    if (now() - session.lastSeenAt > 5 * 60 * 1000) {
      session.lastSeenAt = now();
      sessionsDirty = true;
      void persistSessions();
    }
    return { session, account, key };
  }

  function rotateSession(oldToken, account, meta) {
    const key = sessionKey(oldToken);
    if (sessions.has(key)) {
      sessions.get(key).revokedAt = now();
      sessionsDirty = true;
    }
    return createSession(account, meta);
  }

  function revokeSession(token) {
    const key = sessionKey(token);
    const session = sessions.get(key);
    if (!session) return false;
    session.revokedAt = now();
    sessionsDirty = true;
    void persistSessions();
    return true;
  }

  function revokeSessionById(accountId, id) {
    for (const [key, session] of sessions) {
      if (session.accountId === accountId && session.id === id && !session.revokedAt) {
        session.revokedAt = now();
        sessionsDirty = true;
        void persistSessions();
        return true;
      }
    }
    return false;
  }

  function revokeAllSessions(accountId) {
    let count = 0;
    for (const session of sessions.values()) {
      if (session.accountId === accountId && !session.revokedAt) { session.revokedAt = now(); count++; }
    }
    sessionsDirty = true;
    void persistSessions();
    return count;
  }

  function listSessions(accountId, currentKey) {
    const list = [];
    for (const [key, session] of sessions) {
      if (session.accountId !== accountId || session.revokedAt || session.expiresAt <= now()) continue;
      list.push({ id: session.id, createdAt: session.createdAt, lastSeenAt: session.lastSeenAt, expiresAt: session.expiresAt, userAgent: session.userAgent, current: key === currentKey });
    }
    return list.sort((a, b) => b.lastSeenAt - a.lastSeenAt);
  }

  async function setPassword(accountId, password, { keepSessions = false } = {}) {
    const account = await loadAccount(accountId);
    if (!account) throw Object.assign(new Error('Account not found'), { status: 404 });
    account.password = { hash: await hashPassword(password), updatedAt: new Date(now()).toISOString() };
    if (!keepSessions) {
      account.sessionEpoch = (account.sessionEpoch || 1) + 1;
      revokeAllSessions(account.id);
    }
    await saveAccount(account);
    audit({ action: 'account.password_changed', actor: accountId, target: accountId });
    return account;
  }

  async function issueRecoveryCodes(accountId, count = 10) {
    const account = await loadAccount(accountId);
    const codes = Array.from({ length: count }, () => generateRecoveryCode());
    account.recoveryCodes = codes.map(code => ({ hash: digest(`recovery:${code}`), createdAt: new Date(now()).toISOString(), usedAt: null }));
    await saveAccount(account);
    audit({ action: 'account.recovery_codes_issued', actor: accountId, target: accountId, detail: { count } });
    return codes;
  }

  async function consumeRecoveryCode(email, code) {
    const account = await findAccountByEmail(email);
    if (!account) return null;
    const hash = digest(`recovery:${String(code || '').trim().toUpperCase()}`);
    const entry = (account.recoveryCodes || []).find(item => !item.usedAt && item.hash === hash);
    if (!entry) return null;
    entry.usedAt = new Date(now()).toISOString();
    await saveAccount(account);
    audit({ action: 'account.recovery_code_used', actor: account.id, target: account.id });
    return account;
  }

  async function addPasskey(accountId, passkey) {
    const account = await loadAccount(accountId);
    if (!account) throw Object.assign(new Error('Account not found'), { status: 404 });
    if ((account.passkeys || []).some(item => item.credentialId === passkey.credentialId)) {
      throw Object.assign(new Error('That passkey is already registered'), { status: 409, expose: true });
    }
    account.passkeys = [...(account.passkeys || []), passkey];
    await saveAccount(account);
    byPasskey.set(passkey.credentialId, account.id);
    audit({ action: 'account.passkey_added', actor: accountId, target: accountId, detail: { name: passkey.name || '' } });
    return account;
  }

  async function removePasskey(accountId, credentialId) {
    const account = await loadAccount(accountId);
    if (!account) throw Object.assign(new Error('Account not found'), { status: 404 });
    account.passkeys = (account.passkeys || []).filter(item => item.credentialId !== credentialId);
    byPasskey.delete(credentialId);
    await saveAccount(account);
    audit({ action: 'account.passkey_removed', actor: accountId, target: accountId });
    return account;
  }

  async function findPasskey(credentialId) {
    const accountId = byPasskey.get(credentialId);
    if (!accountId) return null;
    const account = await loadAccount(accountId);
    const passkey = account?.passkeys?.find(item => item.credentialId === credentialId);
    return passkey ? { account, passkey } : null;
  }

  async function updatePasskeyCounter(accountId, credentialId, counter, backedUp = false) {
    const account = await loadAccount(accountId);
    const passkey = account?.passkeys?.find(item => item.credentialId === credentialId);
    if (!passkey) return null;
    passkey.counter = counter;
    passkey.backedUp = backedUp;
    passkey.lastUsedAt = new Date(now()).toISOString();
    return saveAccount(account);
  }

  async function linkOidc(accountId, provider, identity) {
    const account = await loadAccount(accountId);
    if (!account) throw Object.assign(new Error('Account not found'), { status: 404 });
    const mapKey = `${provider}:${identity.sub}`;
    const existing = byOidc.get(mapKey);
    if (existing && existing !== accountId) throw Object.assign(new Error('That provider account is linked elsewhere'), { status: 409, expose: true });
    const previous = account.oidc?.[provider]?.sub;
    if (previous && previous !== identity.sub) byOidc.delete(`${provider}:${previous}`);
    account.oidc ||= {};
    account.oidc[provider] = { sub: identity.sub, email: identity.email, linkedAt: new Date(now()).toISOString() };
    await saveAccount(account);
    byOidc.set(mapKey, accountId);
    audit({ action: 'account.oidc_linked', actor: accountId, target: accountId, detail: { provider } });
    return account;
  }

  async function findAccountByOidc(provider, sub) {
    const id = byOidc.get(`${provider}:${sub}`);
    return id ? loadAccount(id) : null;
  }

  async function updateRoles(accountId, roles) {
    const account = await loadAccount(accountId);
    if (!account) throw Object.assign(new Error('Account not found'), { status: 404 });
    account.roles = [...new Set(roles.filter(role => ['user', 'admin'].includes(role)))];
    if (!account.roles.length) account.roles = ['user'];
    await saveAccount(account);
    return account;
  }

  async function listAccounts({ page = 1, limit = 25, query = '' } = {}) {
    const ids = await accountStore.listIds();
    const all = [];
    for (const id of ids) {
      const account = await loadAccount(id);
      if (account) all.push(account);
    }
    const needle = String(query || '').trim().toLowerCase();
    const filtered = needle ? all.filter(a => a.email.includes(needle) || a.id.includes(needle)) : all;
    filtered.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const size = Math.min(100, Math.max(1, Number(limit) || 25));
    const start = (Math.max(1, Number(page) || 1) - 1) * size;
    return { total: filtered.length, page: Math.max(1, Number(page) || 1), limit: size, accounts: filtered.slice(start, start + size).map(publicAccount) };
  }

  async function deleteAccount(accountId) {
    const account = await loadAccount(accountId);
    if (!account) return false;
    revokeAllSessions(accountId);
    await accountStore.remove(accountId);
    accountCache.delete(accountId);
    byEmail.delete(account.email);
    for (const passkey of account.passkeys || []) byPasskey.delete(passkey.credentialId);
    if (account.oidc?.google?.sub) byOidc.delete(`google:${account.oidc.google.sub}`);
    audit({ action: 'account.deleted', actor: accountId, target: accountId });
    return true;
  }

  async function countAccounts() {
    return (await accountStore.listIds()).length;
  }

  return {
    initialize, persistSessions, createAccount, verifyCredentials, findAccountByEmail, findAccountByOidc,
    createSession, validateSession, rotateSession, revokeSession, revokeSessionById, revokeAllSessions, listSessions,
    setPassword, issueRecoveryCodes, consumeRecoveryCode, addPasskey, removePasskey, findPasskey,
    updatePasskeyCounter, linkOidc, updateRoles, listAccounts, deleteAccount, countAccounts,
    publicAccount, loadAccount, saveAccount, sessionKey,
    get sessionCount() { return sessions.size; },
  };
}

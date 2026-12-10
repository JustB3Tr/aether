import { createHash, randomUUID } from 'node:crypto';
import { readFile, readdir, rename, stat, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createJsonStore } from './store.js';

export const META_KEYS = {
  settings: '__meta__settings',
  favorites: '__meta__favorites',
  recents: '__meta__recents',
  bookmarks: '__meta__bookmarks',
  history: '__meta__history',
};

const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const MAX_PROFILE_BYTES = 8 * 1024 * 1024;
const MAX_SAVE_BYTES = 2 * 1024 * 1024;
const MAX_SAVE_KEYS = 2000;
const MAX_PROFILES = 10_000;
const MAX_TOTAL_BYTES = 512 * 1024 * 1024;
const INIT_CONCURRENCY = 32;

export function validProfileId(value) {
  return typeof value === 'string' && UUID.test(value);
}

function apiError(status, message) {
  return Object.assign(new Error(message), { status, expose: true });
}

const isRecord = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const isSaveKey = key => typeof key === 'string' && key.length > 0 && key.length <= 256 &&
  !/[\u0000-\u001f\u007f]/.test(key) && !['__proto__', 'constructor', 'prototype'].includes(key);

export function createProfileService({ usersDir, now = Date.now }) {
  const profileSizes = new Map();
  let profileStorageBytes = 0;
  const reads = new Map();
  const writes = new Map();
  const cache = new Map();
  let cacheBytes = 0;
  let storageQueue = Promise.resolve();
  let initialized = null;
  const claims = createJsonStore({ root: join(usersDir, 'system') });

  const fileFor = id => join(usersDir, `${id}.json`);

  async function initialize() {
    if (initialized) return initialized;
    initialized = (async () => {
      const filenames = (await readdir(usersDir)).filter(filename =>
        filename.endsWith('.json') && validProfileId(filename.slice(0, -5)));
      let next = 0;
      // Bounded parallelism: a 10,000-profile directory should not be scanned
      // one blocking stat at a time, nor with 10,000 open file handles.
      const workers = Array.from({ length: Math.min(INIT_CONCURRENCY, filenames.length) }, async () => {
        while (next < filenames.length) {
          const filename = filenames[next++];
          let info;
          try {
            info = await stat(join(usersDir, filename));
          } catch (error) {
            if (error.code === 'ENOENT') continue;
            throw error;
          }
          profileSizes.set(filename.slice(0, -5), info.size);
          profileStorageBytes += info.size;
        }
      });
      await Promise.all(workers);
    })();
    return initialized;
  }

  const newProfile = (uuid, accountId) => ({
    uuid, version: 3, schemaVersion: 3, accountId,
    created: new Date(now()).toISOString(), updated: null, saves: {}, saveMeta: {},
  });

  function cacheProfile(profile, bytes) {
    const prior = cache.get(profile.uuid);
    if (prior) { cacheBytes -= prior.bytes; cache.delete(profile.uuid); }
    cache.set(profile.uuid, { profile: structuredClone(profile), bytes, expires: now() + 30_000 });
    cacheBytes += bytes;
    while (cache.size > 128 || cacheBytes > 16 * 1024 * 1024) {
      const oldest = cache.keys().next().value;
      cacheBytes -= cache.get(oldest).bytes;
      cache.delete(oldest);
    }
  }

  async function readProfile(uuid) {
    if (!validProfileId(uuid)) throw apiError(400, 'Invalid profile id');
    const cached = cache.get(uuid);
    if (cached && cached.expires > now()) {
      cache.delete(uuid);
      cache.set(uuid, cached);
      return structuredClone(cached.profile);
    }
    if (!reads.has(uuid)) {
      const read = (async () => {
        try {
          const info = await stat(fileFor(uuid));
          if (info.size > MAX_PROFILE_BYTES) throw apiError(413, 'Profile exceeds the 8 MiB storage limit');
          const json = await readFile(fileFor(uuid), 'utf8');
          const profile = JSON.parse(json);
          if (!isRecord(profile) || !isRecord(profile.saves)) throw new Error('Invalid profile structure');
          profile.uuid = uuid;
          // Additive, idempotent legacy migration. Existing saves are never rewritten.
          profile.schemaVersion = Math.max(3, Number(profile.schemaVersion) || 0);
          profile.saveMeta ||= {};
          cacheProfile(profile, Buffer.byteLength(json));
          return profile;
        } catch (error) {
          if (error.code === 'ENOENT') return null;
          if (error.expose) throw error;
          console.error('[profile] read failed:', error.code || error.message);
          throw apiError(503, 'Profile storage could not be read. Restore the profile backup before saving.');
        }
      })();
      reads.set(uuid, read);
      read.finally(() => reads.delete(uuid)).catch(() => {});
    }
    return structuredClone(await reads.get(uuid));
  }

  async function ensureProfile(account) {
    await initialize();
    let profile = await readProfile(account.profileId);
    if (!profile) {
      profile = newProfile(account.profileId, account.id);
      await persistProfile(profile);
    }
    if (!profile.accountId) {
      profile.accountId = account.id;
      await persistProfile(profile);
    }
    return profile;
  }

  function withLock(uuid, action) {
    const previous = writes.get(uuid) || Promise.resolve();
    const operation = previous.catch(() => {}).then(action);
    writes.set(uuid, operation);
    operation.finally(() => { if (writes.get(uuid) === operation) writes.delete(uuid); }).catch(() => {});
    return operation;
  }

  async function persistProfile(profile) {
    const operation = storageQueue.catch(() => {}).then(async () => {
      if (Object.keys(profile.saves).length > MAX_SAVE_KEYS) throw apiError(413, 'Profile exceeds the 2,000 save key limit');
      profile.updated = new Date(now()).toISOString();
      const json = JSON.stringify(profile, null, 2);
      const bytes = Buffer.byteLength(json);
      if (bytes > MAX_PROFILE_BYTES) throw apiError(413, 'Profile exceeds the 8 MiB storage limit');
      const prior = profileSizes.get(profile.uuid) || 0;
      if ((!profileSizes.has(profile.uuid) && profileSizes.size >= MAX_PROFILES) || profileStorageBytes - prior + bytes > MAX_TOTAL_BYTES) {
        throw apiError(507, 'Profile storage is full. Existing saves remain intact.');
      }
      const temporary = `${fileFor(profile.uuid)}.${randomUUID()}.tmp`;
      try {
        await writeFile(temporary, json, { encoding: 'utf8', mode: 0o600 });
        await rename(temporary, fileFor(profile.uuid));
        profileStorageBytes += bytes - prior;
        profileSizes.set(profile.uuid, bytes);
        cacheProfile(profile, bytes);
      } catch (error) {
        await unlink(temporary).catch(() => {});
        console.error('[profile] write failed:', error.code || error.message);
        throw apiError(503, 'Save could not be written. Please try again.');
      }
      return profile;
    });
    storageQueue = operation.catch(() => {});
    return operation;
  }

  function validateSave(key, value) {
    if (!isSaveKey(key)) throw apiError(400, 'Save key must contain 1 to 256 characters and cannot be reserved');
    if (value !== undefined && Buffer.byteLength(JSON.stringify(value)) > MAX_SAVE_BYTES) throw apiError(413, 'A save value cannot exceed 2 MiB');
  }

  function checksum(saves) {
    // Full nested content, in a stable key order, so imports cannot silently differ.
    const canonical = JSON.stringify(Object.keys(saves).sort().map(key => [key, saves[key]]));
    return createHash('sha256').update(canonical).digest('hex').slice(0, 16);
  }

  // Conflict rule: per key, the newest client timestamp wins. Equal timestamps keep the
  // server value, so a retried request is idempotent and two clients cannot ping-pong.
  async function applyChanges(profileId, changes, clientId = '') {
    if (!isRecord(changes)) throw apiError(400, 'changes must be an object');
    const entries = Object.entries(changes);
    if (entries.length > MAX_SAVE_KEYS) throw apiError(413, 'A sync cannot exceed 2,000 keys');
    for (const [key, change] of entries) {
      const value = isRecord(change) && 'value' in change ? change.value : change;
      validateSave(key, value);
    }
    return withLock(profileId, async () => {
      const profile = await readProfile(profileId);
      if (!profile) throw apiError(404, 'Profile not found');
      const applied = [];
      const rejected = [];
      for (const [key, change] of entries) {
        const wrapped = isRecord(change) && 'value' in change;
        const value = wrapped ? change.value : change;
        const updatedAt = wrapped ? Math.max(0, Number(change.updatedAt) || 0) : now();
        const current = profile.saveMeta[key];
        if (current && updatedAt && current.updatedAt >= updatedAt) { rejected.push(key); continue; }
        if (value === null) delete profile.saves[key];
        else profile.saves[key] = value;
        profile.saveMeta[key] = { updatedAt: updatedAt || now(), clientId: String(clientId).slice(0, 64) };
        applied.push(key);
      }
      // A fully rejected sync is an idempotent retry: no disk write is needed.
      if (applied.length) await persistProfile(profile);
      return { profile, applied, rejected };
    });
  }

  async function claimLegacy(account, legacyId, { dryRun = false } = {}) {
    if (!validProfileId(legacyId)) throw apiError(400, 'Invalid profile recovery key');
    const legacy = await readProfile(legacyId);
    if (!legacy) throw apiError(404, 'Profile recovery key was not found');
    if (legacy.accountId && legacy.accountId !== account.id) throw apiError(403, 'That profile is already linked to another account');
    const existingClaim = (await claims.read('legacy-claims', { schemaVersion: 1, claims: {} })).claims[legacyId];
    if (existingClaim && existingClaim !== account.id) throw apiError(409, 'That profile has already been imported');
    const summary = {
      profileId: legacyId,
      saveCount: Object.keys(legacy.saves).length,
      bytes: profileSizes.get(legacyId) || 0,
      checksum: checksum(legacy.saves),
      created: legacy.created || null,
      updated: legacy.updated || null,
      alreadyImported: existingClaim === account.id,
    };
    if (dryRun) return summary;
    // Reserve the claim atomically before copying, so two accounts cannot both import.
    await claims.update('legacy-claims', { schemaVersion: 1, claims: {} }, document => {
      document.claims ||= {};
      if (document.claims[legacyId] && document.claims[legacyId] !== account.id) throw apiError(409, 'That profile has already been imported');
      document.claims[legacyId] = account.id;
      return document;
    });
    return withLock(account.profileId, async () => {
      const target = await ensureProfile(account);
      if ((target.importedFrom || []).some(entry => entry.profileId === legacyId)) {
        return { ...summary, imported: 0, skipped: summary.saveCount, alreadyImported: true };
      }
      let imported = 0;
      for (const [key, value] of Object.entries(legacy.saves)) {
        if (Object.hasOwn(target.saves, key)) continue;
        target.saves[key] = value;
        target.saveMeta[key] = { updatedAt: Date.parse(legacy.updated || legacy.created || 0) || 0, clientId: 'legacy-import' };
        imported++;
      }
      target.importedFrom = target.importedFrom || [];
      target.importedFrom.push({ profileId: legacyId, at: new Date(now()).toISOString(), checksum: summary.checksum, saveCount: summary.saveCount });
      await persistProfile(target);
      return { ...summary, imported, skipped: summary.saveCount - imported };
    });
  }

  async function clearProfile(profileId) {
    return withLock(profileId, async () => {
      const profile = await readProfile(profileId);
      if (!profile) return false;
      profile.saves = {};
      profile.saveMeta = {};
      await persistProfile(profile);
      return true;
    });
  }

  async function storageStats() {
    await initialize();
    return { profiles: profileSizes.size, bytes: profileStorageBytes, limitBytes: MAX_TOTAL_BYTES };
  }

  return { initialize, readProfile, ensureProfile, persistProfile, applyChanges, claimLegacy, clearProfile, storageStats, validateSave, checksum, META_KEYS };
}

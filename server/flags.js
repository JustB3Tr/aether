import { join } from 'node:path';
import { createJsonStore } from './store.js';

const DEFAULTS = {
  maintenance: false,
  registrations: true,
  browser: true,
  party: false,
};

export function createFlags({ usersDir }) {
  const store = createJsonStore({ root: join(usersDir, 'system') });
  const state = { ...DEFAULTS };

  async function initialize() {
    const saved = await store.read('flags', { schemaVersion: 1, flags: {} });
    Object.assign(state, DEFAULTS, saved.flags || {});
  }

  function get() {
    return { ...state };
  }

  async function set(patch) {
    for (const key of Object.keys(DEFAULTS)) {
      if (typeof patch[key] === 'boolean') state[key] = patch[key];
    }
    await store.write('flags', { schemaVersion: 1, flags: { ...state }, updatedAt: new Date().toISOString() });
    return get();
  }

  return { initialize, get, set, defaults: () => ({ ...DEFAULTS }) };
}

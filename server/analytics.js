import { join } from 'node:path';
import { createJsonStore } from './store.js';

// Aggregate counters only: no per-user rows, no raw browser history, no IP addresses.
export function createAnalytics({ usersDir, now = Date.now }) {
  const store = createJsonStore({ root: join(usersDir, 'system') });
  let data = { schemaVersion: 1, days: {}, launches: {}, signups: 0, gamesOpened: 0 };
  let pending = null;
  let expires = 0;

  async function initialize() {
    data = await store.read('analytics', data);
    data.days ||= {};
    data.launches ||= {};
  }

  function dayKey() {
    return new Date(now()).toISOString().slice(0, 10);
  }

  function flush() {
    expires = now() + 30_000;
    if (pending) return pending;
    pending = store.write('analytics', data).finally(() => { pending = null; });
    return pending;
  }

  function bump(bucket, amount = 1) {
    data.days[bucket] ||= {};
    data.days[bucket].events = (data.days[bucket].events || 0) + amount;
    if (now() > expires) void flush();
  }

  function gameLaunch(id) {
    if (typeof id !== 'string' || !id) return;
    data.launches[id] = (data.launches[id] || 0) + 1;
    data.gamesOpened++;
    bump(dayKey());
  }

  function signup() {
    data.signups++;
    bump(dayKey());
  }

  function snapshot() {
    const top = Object.entries(data.launches).sort((a, b) => b[1] - a[1]).slice(0, 20);
    const days = Object.entries(data.days).sort(([a], [b]) => a.localeCompare(b)).slice(-30);
    return { signups: data.signups, gamesOpened: data.gamesOpened, topGames: top.map(([id, count]) => ({ id, count })), days: Object.fromEntries(days), retentionDays: 90 };
  }

  async function prune() {
    const cutoff = new Date(now() - 90 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    let changed = false;
    for (const key of Object.keys(data.days)) if (key < cutoff) { delete data.days[key]; changed = true; }
    if (changed) await flush();
  }

  return { initialize, gameLaunch, signup, snapshot, flush, prune };
}

import { mkdirSync } from 'node:fs';
import { readFile, rename, unlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { randomUUID } from 'node:crypto';

// Small JSON document store with atomic replace and per-path serialization.
// Documents stay human-readable on disk so an owner can inspect and back them up.
export function createJsonStore({ root }) {
  mkdirSync(root, { recursive: true });
  const queues = new Map();
  const locks = new Map();

  function fileFor(id) {
    if (!/^[A-Za-z0-9._-]+$/.test(id)) throw new Error('Invalid document id');
    return join(root, `${id}.json`);
  }

  function withLock(id, action) {
    const previous = locks.get(id) || Promise.resolve();
    const operation = previous.catch(() => {}).then(action);
    locks.set(id, operation);
    operation.finally(() => { if (locks.get(id) === operation) locks.delete(id); }).catch(() => {});
    return operation;
  }

  async function read(id, fallback = null) {
    const file = fileFor(id);
    try {
      return JSON.parse(await readFile(file, 'utf8'));
    } catch (error) {
      if (error.code === 'ENOENT') return fallback;
      if (error instanceof SyntaxError) {
        const corrupt = `${file}.corrupt-${Date.now()}`;
        await rename(file, corrupt).catch(() => {});
        throw Object.assign(new Error(`Document ${id} was corrupt and has been preserved at ${corrupt}`), { code: 'CORRUPT_DOCUMENT' });
      }
      throw error;
    }
  }

  async function writeUnlocked(id, value) {
    const file = fileFor(id);
    const temporary = `${file}.${randomUUID()}.tmp`;
    try {
      await writeFile(temporary, JSON.stringify(value), { encoding: 'utf8', mode: 0o600 });
      await rename(temporary, file);
    } catch (error) {
      await unlink(temporary).catch(() => {});
      throw error;
    }
    return value;
  }

  async function write(id, value) {
    return withLock(id, () => writeUnlocked(id, value));
  }

  async function update(id, fallback, change) {
    return withLock(id, async () => {
      const current = await read(id, fallback);
      const next = await change(structuredClone(current));
      await writeUnlocked(id, next);
      return next;
    });
  }

  async function remove(id) {
    return withLock(id, async () => {
      try { await unlink(fileFor(id)); return true; } catch (error) { if (error.code === 'ENOENT') return false; throw error; }
    });
  }

  function listIds() {
    return import('node:fs/promises').then(({ readdir }) => readdir(root)).then(files => files.filter(f => f.endsWith('.json')).map(f => f.slice(0, -5)));
  }

  return { root, fileFor, read, write, update, remove, listIds, withLock };
}

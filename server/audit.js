import { appendFile, mkdir, readFile, rename, stat } from 'node:fs/promises';
import { join } from 'node:path';

const MAX_BYTES = 5 * 1024 * 1024;
const KEEP_FILES = 3;

function cleanDetail(detail) {
  if (!detail || typeof detail !== 'object') return undefined;
  const clean = {};
  for (const [key, value] of Object.entries(detail)) {
    if (/password|token|secret|code|hash|cookie|authorization/i.test(key)) continue;
    if (['string', 'number', 'boolean'].includes(typeof value)) clean[key] = typeof value === 'string' ? value.slice(0, 200) : value;
    else if (Array.isArray(value) && value.every(item => ['string', 'number', 'boolean'].includes(typeof item))) clean[key] = value.slice(0, 20);
  }
  return Object.keys(clean).length ? clean : undefined;
}

// Append-only, redacted audit trail. Actor and target are ids, never raw payloads.
export function createAuditLog({ usersDir, now = Date.now }) {
  const dir = join(usersDir, 'system');
  const file = join(dir, 'audit.jsonl');
  let queue = Promise.resolve();

  async function rotateIfNeeded() {
    try {
      const info = await stat(file);
      if (info.size < MAX_BYTES) return;
      for (let index = KEEP_FILES - 1; index >= 1; index--) {
        try { await rename(`${file}.${index}`, `${file}.${index + 1}`); } catch {}
      }
      await rename(file, `${file}.1`);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }

  function record(event) {
    const entry = {
      at: new Date(now()).toISOString(),
      action: String(event.action || 'unknown').slice(0, 80),
      actor: event.actor ? String(event.actor).slice(0, 80) : null,
      target: event.target ? String(event.target).slice(0, 80) : null,
      detail: cleanDetail(event.detail),
    };
    queue = queue.catch(() => {}).then(async () => {
      await mkdir(dir, { recursive: true });
      await rotateIfNeeded();
      await appendFile(file, JSON.stringify(entry) + '\n', { mode: 0o600 });
    }).catch(error => console.error('[audit] write failed:', error.code || error.message));
    return entry;
  }

  async function list({ page = 1, limit = 50 } = {}) {
    const lines = [];
    for (let index = KEEP_FILES; index >= 1; index--) {
      try { lines.push(...(await readFile(`${file}.${index}`, 'utf8')).split('\n').filter(Boolean)); } catch {}
    }
    try { lines.push(...(await readFile(file, 'utf8')).split('\n').filter(Boolean)); } catch {}
    const entries = [];
    for (const line of lines.slice(-5000)) {
      try { entries.push(JSON.parse(line)); } catch {}
    }
    entries.reverse();
    const size = Math.min(200, Math.max(1, Number(limit) || 50));
    const start = (Math.max(1, Number(page) || 1) - 1) * size;
    return { total: entries.length, page: Number(page) || 1, limit: size, entries: entries.slice(start, start + size) };
  }

  return { record, list, flush: () => queue };
}

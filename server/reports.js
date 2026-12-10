import { join } from 'node:path';
import { createJsonStore } from './store.js';

const MAX_REPORTS = 5000;

export function createReportService({ usersDir, now = Date.now }) {
  const store = createJsonStore({ root: join(usersDir, 'system') });
  let data = { schemaVersion: 1, nextId: 1, reports: [] };
  let loaded = false;

  async function initialize() {
    data = await store.read('reports', data);
    data.reports ||= [];
    // Repair legacy or partially written documents so ids never become NaN.
    const maxId = data.reports.reduce((max, report) => Math.max(max, Number(report.id) || 0), 0);
    data.nextId = Math.max(1, Number(data.nextId) || 0, maxId + 1);
    loaded = true;
  }

  async function add({ gameId, reason, details = '', accountId = null }) {
    if (!loaded) await initialize();
    const cleanReason = ['broken', 'unlicensed', 'inappropriate', 'other'].includes(reason) ? reason : 'other';
    const report = {
      id: data.nextId++,
      gameId: String(gameId || '').slice(0, 120),
      reason: cleanReason,
      details: String(details || '').replace(/[\u0000-\u001f\u007f]/g, ' ').slice(0, 1000),
      accountId: accountId ? String(accountId) : null,
      at: new Date(now()).toISOString(),
      status: 'open',
      resolution: null,
    };
    data.reports.push(report);
    if (data.reports.length > MAX_REPORTS) data.reports.splice(0, data.reports.length - MAX_REPORTS);
    await store.write('reports', data);
    return report;
  }

  async function list({ status = '', page = 1, limit = 25 } = {}) {
    const filtered = data.reports.filter(report => !status || report.status === status).slice().reverse();
    const size = Math.min(100, Math.max(1, Number(limit) || 25));
    const start = (Math.max(1, Number(page) || 1) - 1) * size;
    return { total: filtered.length, page: Math.max(1, Number(page) || 1), limit: size, reports: filtered.slice(start, start + size) };
  }

  async function resolve(id, { status = 'resolved', resolution = '' } = {}) {
    const report = data.reports.find(item => item.id === Number(id));
    if (!report) throw Object.assign(new Error('Report not found'), { status: 404, expose: true });
    report.status = ['open', 'resolved', 'dismissed'].includes(status) ? status : 'resolved';
    report.resolution = String(resolution || '').slice(0, 500);
    report.resolvedAt = new Date(now()).toISOString();
    await store.write('reports', data);
    return report;
  }

  return { initialize, add, list, resolve, get openCount() { return data.reports.filter(report => report.status === 'open').length; } };
}

import { Router } from 'express';
import { mkdir, readdir, readFile, stat, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';

function apiError(status, message) {
  return Object.assign(new Error(message), { status, expose: true });
}

export function createAdminService({ config, accounts, profiles, catalog, reports, analytics, audit, flags, requireAdmin, requireCsrf, requireReauth, now = Date.now }) {
  const router = Router();
  const backupRoot = join(config.usersDir, 'backups');

  router.use(requireAdmin);

  router.get('/overview', async (req, res, next) => {
    try {
      const storage = await profiles.storageStats();
      res.json({
        version: config.version,
        deployment: config.deployment,
        accounts: await accounts.countAccounts(),
        activeSessions: accounts.sessionCount,
        profiles: storage.profiles,
        profileBytes: storage.bytes,
        openReports: reports.openCount,
        catalog: catalog.summary(),
        flags: flags.get(),
        uptimeSeconds: Math.round(process.uptime()),
        memory: process.memoryUsage().rss,
      });
    } catch (error) { next(error); }
  });

  router.get('/users', async (req, res, next) => {
    try { res.json(await accounts.listAccounts({ page: req.query.page, limit: req.query.limit, query: req.query.q })); }
    catch (error) { next(error); }
  });

  router.patch('/users/:id/roles', requireCsrf, requireReauth, async (req, res, next) => {
    try {
      if (req.body?.confirm !== req.params.id) throw apiError(400, 'Confirm the account id before changing roles');
      if (req.params.id === req.auth.account.id && !(req.body?.roles || []).includes('admin')) throw apiError(400, 'You cannot remove your own administrator role');
      const roles = Array.isArray(req.body?.roles) ? req.body.roles : [];
      const account = await accounts.updateRoles(req.params.id, roles);
      audit.record({ action: 'admin.roles_changed', actor: req.auth.account.id, target: account.id, detail: { roles: account.roles } });
      res.json({ account: accounts.publicAccount(account) });
    } catch (error) { next(error); }
  });

  router.get('/catalog', (req, res) => {
    const query = String(req.query.q || '').toLowerCase();
    const items = catalog.allItems({ kind: req.query.kind || undefined }).filter(item =>
      !query || item.name.toLowerCase().includes(query) || item.id.includes(query));
    res.json({ summary: catalog.summary(), items, overrides: catalog.overrides() });
  });

  router.patch('/catalog/:id', requireCsrf, async (req, res, next) => {
    try {
      const item = await catalog.setOverride(req.params.id, req.body || {}, req.auth.account.id);
      audit.record({ action: 'admin.catalog_changed', actor: req.auth.account.id, target: req.params.id, detail: { quarantined: Boolean(item.override?.quarantined), reason: item.override?.reason || '' } });
      res.json({ item });
    } catch (error) { next(error); }
  });

  router.get('/analytics', (_req, res) => res.json({ analytics: analytics.snapshot() }));

  router.get('/health', async (_req, res, next) => {
    try {
      const storage = await profiles.storageStats();
      res.json({
        ok: true, version: config.version, uptimeSeconds: Math.round(process.uptime()),
        memory: process.memoryUsage(), storage, sessions: accounts.sessionCount,
        catalog: catalog.summary(), flags: flags.get(),
      });
    } catch (error) { next(error); }
  });

  router.get('/audit', async (req, res, next) => {
    try { res.json(await audit.list({ page: req.query.page, limit: req.query.limit })); }
    catch (error) { next(error); }
  });

  router.get('/flags', (_req, res) => res.json({ flags: flags.get(), defaults: flags.defaults() }));

  router.patch('/flags', requireCsrf, async (req, res, next) => {
    try {
      const updated = await flags.set(req.body || {});
      audit.record({ action: 'admin.flags_changed', actor: req.auth.account.id, target: 'flags', detail: updated });
      res.json({ flags: updated });
    } catch (error) { next(error); }
  });

  router.get('/reports', async (req, res, next) => {
    try { res.json(await reports.list({ status: req.query.status, page: req.query.page, limit: req.query.limit })); }
    catch (error) { next(error); }
  });

  router.patch('/reports/:id', requireCsrf, async (req, res, next) => {
    try {
      const report = await reports.resolve(req.params.id, req.body || {});
      audit.record({ action: 'admin.report_resolved', actor: req.auth.account.id, target: String(report.id), detail: { status: report.status } });
      res.json({ report });
    } catch (error) { next(error); }
  });

  // Backups are local snapshots with a manifest. Restore is a deliberately separate
  // offline CLI step, never an HTTP shell or an unreviewed production restore.
  router.get('/backup/status', async (req, res, next) => {
    try {
      const backups = [];
      try {
        for (const name of await readdir(backupRoot)) {
          const info = await stat(join(backupRoot, name, 'manifest.json')).catch(() => null);
          if (!info) continue;
          const manifest = JSON.parse(await readFile(join(backupRoot, name, 'manifest.json'), 'utf8'));
          backups.push({ name, createdAt: manifest.createdAt, bytes: manifest.bytes, files: manifest.files, sha256: manifest.sha256 });
        }
      } catch (error) { if (error.code !== 'ENOENT') throw error; }
      backups.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      // Bounded retention: old snapshots are never deleted automatically, but the
      // list is capped so the UI stays bounded. The owner removes old backups.
      res.json({ backups: backups.slice(0, 20), restore: 'Stop Aether and run: node tools/restore-backup.mjs <backup-name> --confirm' });
    } catch (error) { next(error); }
  });

  router.post('/backup/create', requireCsrf, async (req, res, next) => {
    try {
      const stamp = new Date(now()).toISOString().replace(/[:.]/g, '-');
      const directory = join(backupRoot, stamp);
      await mkdir(directory, { recursive: true });
      const files = [];
      const hash = createHash('sha256');
      let bytes = 0;
      async function copy(source, name) {
        const info = await stat(source).catch(() => null);
        if (!info || !info.isFile()) return;
        const body = await readFile(source);
        const destination = join(directory, ...name.split('/'));
        await mkdir(join(destination, '..'), { recursive: true });
        await writeFile(destination, body, { mode: 0o600 });
        hash.update(name).update(body);
        files.push(name); bytes += body.length;
      }
      const profileIds = await import('node:fs/promises').then(({ readdir }) => readdir(config.usersDir));
      const sources = [];
      for (const name of profileIds) if (/^[a-f0-9-]{36}\.json$/i.test(name)) sources.push([`profiles/${name}`, join(config.usersDir, name)]);
      for (const name of await readdir(join(config.usersDir, 'system')).catch(() => [])) if (name.endsWith('.json')) sources.push([`system/${name}`, join(config.usersDir, 'system', name)]);
      for (const name of await readdir(join(config.usersDir, 'accounts')).catch(() => [])) if (name.endsWith('.json')) sources.push([`accounts/${name}`, join(config.usersDir, 'accounts', name)]);
      // The manifest digest must not depend on filesystem enumeration order.
      sources.sort((a, b) => a[0].localeCompare(b[0]));
      for (const [name, source] of sources) await copy(source, name);
      const manifest = { createdAt: new Date(now()).toISOString(), files: files.length, bytes, sha256: hash.digest('hex'), includes: ['profiles', 'system', 'accounts'], note: 'Credentials are included for restore; keep this backup private.' };
      await writeFile(join(directory, 'manifest.json'), JSON.stringify(manifest, null, 2), { mode: 0o600 });
      audit.record({ action: 'admin.backup_created', actor: req.auth.account.id, target: stamp, detail: { files: files.length, bytes } });
      res.json({ backup: { name: stamp, ...manifest } });
    } catch (error) { next(error); }
  });

  return { router };
}

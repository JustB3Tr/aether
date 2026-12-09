import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { bootAether, client, PASSWORD } from './helpers.mjs';

test('admin backup snapshot restores offline with checksum verification', async t => {
  const app = await bootAether({ AETHER_DEPLOYMENT: 'hosted', AETHER_ADMIN_EMAIL: 'admin@example.test' });
  const target = mkdtempSync(join(tmpdir(), 'aether-restore-'));
  t.after(async () => { await app.close(); rmSync(target, { recursive: true, force: true }); });

  const call = client(app.base);
  const registered = await call('/api/auth/register', { method: 'POST', body: { email: 'admin@example.test', password: PASSWORD } });
  const csrf = registered.json.csrf;
  await call('/api/profile/sync', { method: 'POST', headers: { 'x-aether-csrf': csrf }, body: { changes: { 'aether.arcade.snake': { value: { best: 7 }, updatedAt: Date.now() } } } });

  const created = await call('/api/admin/backup/create', { method: 'POST', headers: { 'x-aether-csrf': csrf } });
  assert.equal(created.status, 200);
  const backup = created.json.backup;
  assert.ok(backup.sha256);
  const backupDir = join(app.dir, 'backups', backup.name);
  assert.ok(existsSync(join(backupDir, 'manifest.json')));

  const run = () => spawnSync(process.execPath, ['tools/restore-backup.mjs', backup.name, '--confirm', '--target', target], {
    cwd: join(import.meta.dirname, '..'), env: { ...process.env, USERS_DIR: app.dir }, encoding: 'utf8',
  });
  const restored = run();
  assert.equal(restored.status, 0, restored.stderr);
  assert.match(restored.stdout, /Restored/);
  const restoredProfiles = readdirSync(join(target, 'profiles')).filter(name => name.endsWith('.json'));
  assert.equal(restoredProfiles.length, 1);
  const profile = JSON.parse(readFileSync(join(target, 'profiles', restoredProfiles[0]), 'utf8'));
  assert.equal(profile.saves['aether.arcade.snake'].best, 7);
  assert.ok(existsSync(join(target, 'accounts')));
  assert.ok(existsSync(join(target, 'system', 'sessions.json')));

  // Tampering must abort the restore instead of overwriting the target.
  const victim = join(backupDir, 'profiles', restoredProfiles[0]);
  writeFileSync(victim, readFileSync(victim, 'utf8').replace('"best": 7', '"best": 8'));
  const tampered = run();
  assert.equal(tampered.status, 1);
  assert.match(tampered.stderr, /Checksum mismatch/);
  const after = JSON.parse(readFileSync(join(target, 'profiles', restoredProfiles[0]), 'utf8'));
  assert.equal(after.saves['aether.arcade.snake'].best, 7, 'target is unchanged after a failed verification');
});

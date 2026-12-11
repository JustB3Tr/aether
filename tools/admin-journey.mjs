#!/usr/bin/env node
// End-to-end browser journey through every Aether 6.0 admin screen.
//
// By default it starts its own in-process Aether on a random port with a temporary
// userdata directory, runs the journey in Chromium, then stops the server and removes
// the temporary data. Point it at an existing server with --base=; that server's data
// is then modified (two accounts, a catalog override, a report, flag toggles and a
// backup), so only use a disposable instance.
//
//   node tools/admin-journey.mjs
//   node tools/admin-journey.mjs --base=http://localhost:15103 --users-dir=.aether-6.0/admin-userdata
//
// Options:
//   --base=<url>       Existing Aether origin. Omit to start one in-process.
//   --users-dir=<dir>  Server userdata directory, used to verify the backup checksum
//                      on disk. Defaults to $USERS_DIR, or the temporary directory
//                      when the tool starts its own server.
//   --headed           Show the browser window.
//   --keep             Keep the temporary server data and evidence when self-hosted.
//
// Credentials come from the environment (defaults are documented in the README-style
// header below):
//   AETHER_ADMIN_EMAIL     default admin@example.test
//   AETHER_ADMIN_PASSWORD  default Admin-audit-123!
//   AETHER_USER_EMAIL      default user@example.test
//   AETHER_USER_PASSWORD   default User-audit-123!
//
// The admin account is registered through the UI. When the instance sets
// AETHER_ADMIN_EMAIL to that address, registration bootstraps the administrator role.
// Evidence (screenshots and a JSON report) is written to .aether-6.0/admin-journey/.

import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve, sep } from 'node:path';
import { chromium } from 'playwright';

const root = resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
function argValue(name) {
  const hit = args.find(argument => argument === `--${name}` || argument.startsWith(`--${name}=`));
  if (!hit) return undefined;
  return hit.includes('=') ? hit.slice(hit.indexOf('=') + 1) : true;
}

const ADMIN = {
  email: process.env.AETHER_ADMIN_EMAIL || 'admin@example.test',
  password: process.env.AETHER_ADMIN_PASSWORD || 'Admin-audit-123!',
};
const USER = {
  email: process.env.AETHER_USER_EMAIL || 'user@example.test',
  password: process.env.AETHER_USER_PASSWORD || 'User-audit-123!',
};
const headed = Boolean(argValue('headed'));
const keep = Boolean(argValue('keep'));
const evidenceDir = join(root, '.aether-6.0', 'admin-journey');
const shotsDir = join(evidenceDir, 'shots');
mkdirSync(shotsDir, { recursive: true });

let base = typeof argValue('base') === 'string' ? argValue('base').replace(/\/$/, '') : '';
let usersDir = typeof argValue('users-dir') === 'string' ? resolve(argValue('users-dir')) : process.env.USERS_DIR ? resolve(process.env.USERS_DIR) : null;
let started = null;
let tempUsers = null;

if (!base) {
  const { loadConfig } = await import('../server/config.js');
  const { startAether } = await import('../server.js');
  tempUsers = mkdtempSync(join(tmpdir(), 'aether-admin-journey-'));
  const config = loadConfig({
    NODE_ENV: 'development', AETHER_DEPLOYMENT: 'hosted', USERS_DIR: tempUsers,
    AETHER_ADMIN_EMAIL: ADMIN.email, PORT: '0',
  });
  started = await startAether({ config });
  base = `http://localhost:${started.server.address().port}`;
  usersDir = tempUsers;
  console.log(`Started disposable Aether on ${base} (users: ${tempUsers})`);
}

const report = {
  generatedAt: new Date().toISOString(),
  base,
  usersDir: usersDir || null,
  credentials: { admin: ADMIN.email, user: USER.email, passwords: 'from environment or defaults' },
  screens: [],
  findings: [],
  consoleErrors: {},
  evidence: { shots: relative(root, shotsDir), report: relative(root, join(evidenceDir, 'report.json')) },
  ok: true,
};
let current = null;

function screen(id, label) {
  current = { id, label, status: 'PASS', checks: [], error: null };
  report.screens.push(current);
  console.log(`\n== ${label} ==`);
  return current;
}
function check(name, ok, detail = '') {
  const entry = { name, ok: ok === null ? null : Boolean(ok), detail };
  current.checks.push(entry);
  if (entry.ok === false) current.status = 'FAIL';
  console.log(`${entry.ok === null ? 'SKIP' : entry.ok ? 'PASS' : 'FAIL'} ${name}${detail ? ` - ${detail}` : ''}`);
  return entry.ok;
}
function finding(title, detail, repro) {
  report.findings.push({ title, detail, repro });
}

async function shot(page, name) {
  await page.screenshot({ path: join(shotsDir, `${name}.png`), fullPage: true }).catch(() => {});
}

async function apiFrom(page, path, { method = 'GET', body } = {}) {
  return page.evaluate(async ({ path, method, body }) => {
    const headers = {};
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (!['GET', 'HEAD'].includes(method)) {
      headers['x-aether-request'] = '1';
      const status = await (await fetch('/api/auth/status')).json();
      if (status.csrf) headers['x-aether-csrf'] = status.csrf;
    }
    const response = await fetch(path, { method, headers, cache: 'no-store', body: body === undefined ? undefined : JSON.stringify(body) });
    let data = null;
    try { data = await response.json(); } catch {}
    return { status: response.status, data };
  }, { path, method, body });
}

async function authenticate(page, { email, password }) {
  await page.goto(`${base}/#auth?mode=register`);
  await page.waitForSelector('form[data-auth-form="register"]');
  await page.fill('#registerEmail', email);
  await page.fill('#registerPassword', password);
  await page.fill('#registerConfirm', password);
  await page.click('form[data-auth-form="register"] button[type="submit"]');
  const outcome = await Promise.race([
    page.waitForSelector('[data-action="continue-after-codes"]', { timeout: 20000 }).then(() => 'registered'),
    page.waitForSelector('#authError:not([hidden])', { timeout: 20000 }).then(() => 'error'),
  ]).catch(() => 'timeout');
  if (outcome === 'registered') {
    await page.click('[data-action="continue-after-codes"]');
    await page.waitForSelector('.hero-title');
    return 'registered';
  }
  const registerError = (await page.locator('#authError').textContent().catch(() => '') || '').trim();
  await page.goto(`${base}/#auth`);
  await page.waitForSelector('form[data-auth-form="signin"]');
  await page.fill('#signinEmail', email);
  await page.fill('#signinPassword', password);
  await page.click('form[data-auth-form="signin"] button[type="submit"]');
  await page.waitForSelector('.hero-title', { timeout: 20000 });
  return `signed in${registerError ? ` (register said: ${registerError})` : ''}`;
}

async function adminMenuVisible(page) {
  return page.evaluate(() => {
    const link = document.querySelector('[data-menu="admin"]');
    return Boolean(link && !link.hidden);
  });
}

async function confirmReauthIfPrompted(page, password) {
  const dialog = page.locator('#confirmDialog[open]');
  try { await dialog.waitFor({ state: 'visible', timeout: 2500 }); } catch { return false; }
  const input = page.locator('#modalInput');
  if (!(await input.count())) return false;
  await input.fill(password);
  await page.click('#confirmAccept');
  await dialog.waitFor({ state: 'hidden', timeout: 5000 }).catch(() => {});
  return true;
}

function rowWith(page, text) {
  return page.locator('#adminContent tbody tr', { hasText: text }).first();
}

const browser = await chromium.launch({ headless: !headed });
const adminContext = await browser.newContext({ viewport: { width: 1440, height: 960 } });
const userContext = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const adminPage = await adminContext.newPage();
const userPage = await userContext.newPage();
for (const [name, page] of [['admin', adminPage], ['user', userPage]]) {
  report.consoleErrors[name] = [];
  page.on('pageerror', error => report.consoleErrors[name].push(`pageerror: ${error.message}`));
  page.on('console', message => {
    if (message.type() !== 'error') return;
    const location = message.location()?.url || '';
    report.consoleErrors[name].push(`console: ${message.text().slice(0, 300)}${location ? ` @ ${location}` : ''}`);
  });
}

try {
  // ---- Setup: two accounts -------------------------------------------------
  console.log(`Base: ${base}`);
  const adminAuth = await authenticate(adminPage, ADMIN);
  const userAuth = await authenticate(userPage, USER);
  console.log(`admin: ${adminAuth}; user: ${userAuth}`);
  const adminNav = await adminMenuVisible(adminPage);
  const userNav = await adminMenuVisible(userPage);

  // ---- 1. Overview ---------------------------------------------------------
  screen('overview', 'Overview');
  await adminPage.goto(`${base}/#admin`);
  await adminPage.waitForSelector('.admin-shell');
  await adminPage.waitForSelector('#adminContent .panel-grid');
  const overview = await apiFrom(adminPage, '/api/admin/overview');
  check('overview API returns 200', overview.status === 200, `status ${overview.status}`);
  const stats = await adminPage.locator('#adminContent .stat dt').allTextContents();
  check('stat cards render', ['Accounts', 'Profiles', 'Profile storage', 'Active sessions', 'Open reports', 'Uptime'].every(label => stats.includes(label)), stats.join(', '));
  check('account count includes both accounts', Number(overview.data.accounts) >= 2, `accounts=${overview.data.accounts}`);
  check('catalog summary present', overview.data.catalog && overview.data.catalog.total > 0, `total=${overview.data.catalog?.total} availability=${JSON.stringify(overview.data.catalog?.availability)}`);
  check('report counter present', Number.isFinite(overview.data.openReports), `openReports=${overview.data.openReports}`);
  check('maintenance flag is reported off', overview.data.flags?.maintenance === false, `maintenance=${overview.data.flags?.maintenance}`);
  await shot(adminPage, '01-overview');

  // ---- 2. Users ------------------------------------------------------------
  screen('users', 'Users');
  await adminPage.click('[data-admin-tab="users"]');
  await adminPage.waitForSelector('#adminContent tbody tr');
  const userRows = await adminPage.locator('#adminContent tbody tr').count();
  check('users table lists both accounts', userRows >= 2, `${userRows} rows`);
  check('second ordinary account was created', (await adminPage.locator('#adminContent tbody tr', { hasText: USER.email }).count()) === 1);
  const search = await apiFrom(adminPage, `/api/admin/users?q=${encodeURIComponent(USER.email)}`);
  check('API search narrows to the ordinary user', search.data?.total === 1 && search.data.accounts[0].email === USER.email, `total=${search.data?.total}`);
  if ((await adminPage.locator('#adminContent input[type="search"], #adminContent input').count()) === 0) {
    finding('Users tab has no search control', 'The admin users API supports ?q= but the Users screen renders no search input, so an operator cannot search from the UI.', 'Open #admin -> Users; only the table is rendered.');
  }
  await adminPage.locator('#adminContent tbody tr', { hasText: USER.email }).locator('[data-admin-roles]').click();
  // A session created by signing in counts as freshly reauthenticated
  // (reauthAt = session creation), so the password prompt only appears when the
  // session is older than ten minutes. Accept either outcome and record which.
  const prompted = await confirmReauthIfPrompted(adminPage, ADMIN.password);
  check('role change completes', true, prompted ? 'password confirmation was prompted and accepted' : 'no prompt: fresh session counts as reauthenticated');
  if (!prompted) {
    finding('Reauth prompt not reachable right after sign-in', 'requireReauth compares against session.reauthAt, which is set to the session creation time. A fresh sign-in therefore skips the password prompt for ten minutes, so the confirmation dialog could not be exercised without waiting.', 'Sign in as admin, open #admin -> Users -> Make admin within ten minutes: no password dialog appears.');
  }
  await rowWith(adminPage, USER.email).locator('button', { hasText: 'Demote' }).waitFor({ timeout: 20000 });
  const promoted = await apiFrom(adminPage, `/api/admin/users?q=${encodeURIComponent(USER.email)}`);
  check('role change persisted to the API', promoted.data?.accounts[0]?.roles.includes('admin'), JSON.stringify(promoted.data?.accounts[0]?.roles));
  await adminPage.reload();
  await adminPage.waitForSelector('#adminContent .panel-grid');
  await adminPage.click('[data-admin-tab="users"]');
  await adminPage.waitForSelector('#adminContent tbody tr');
  check('role change persists after a reload', (await rowWith(adminPage, USER.email).locator('button', { hasText: 'Demote' }).count()) === 1);
  await shot(adminPage, '02-users');
  await rowWith(adminPage, USER.email).locator('[data-admin-roles]').click();
  await confirmReauthIfPrompted(adminPage, ADMIN.password);
  await rowWith(adminPage, USER.email).locator('button', { hasText: 'Make admin' }).waitFor({ timeout: 20000 });
  const demoted = await apiFrom(adminPage, `/api/admin/users?q=${encodeURIComponent(USER.email)}`);
  check('role restored to user', !demoted.data?.accounts[0]?.roles.includes('admin'), JSON.stringify(demoted.data?.accounts[0]?.roles));

  // ---- 3. Catalog ----------------------------------------------------------
  screen('catalog', 'Catalog');
  await adminPage.click('[data-admin-tab="catalog"]');
  await adminPage.waitForSelector('#adminContent tbody tr');
  const candidate = adminPage.locator('#adminContent tbody tr').filter({ has: adminPage.locator('[data-admin-quarantine]') }).first();
  const itemId = (await candidate.locator('.mono').first().textContent() || '').trim();
  check('catalog table renders entries', Boolean(itemId), `picked ${itemId}`);
  const before = await apiFrom(adminPage, '/api/games');
  const wasListed = before.data.games.some(game => game.id === itemId);
  check('picked entry is publicly listed before quarantine', wasListed, itemId);
  await adminPage.fill('#adminCatalogSearch', itemId);
  const visibleRows = await adminPage.locator('#adminContent tbody tr:not([hidden])').count();
  check('catalog filter narrows to the entry', visibleRows === 1, `${visibleRows} visible rows for "${itemId}"`);
  await candidate.locator('[data-admin-quarantine]').click();
  await adminPage.waitForSelector('#confirmDialog[open] #modalInput');
  await adminPage.fill('#modalInput', 'Admin journey quarantine');
  await adminPage.click('#confirmAccept');
  await adminPage.waitForFunction(id => {
    const row = [...document.querySelectorAll('#adminContent tbody tr')].find(tr => tr.textContent.includes(id));
    return Boolean(row && row.textContent.includes('Restore'));
  }, itemId, { timeout: 20000 });
  const quarantined = await apiFrom(adminPage, '/api/games');
  check('/api/games hides the quarantined entry', !quarantined.data.games.some(game => game.id === itemId));
  const detail = await adminPage.evaluate(async id => (await fetch(`/api/games/${encodeURIComponent(id)}`, { cache: 'no-store' })).status, itemId);
  check('/api/games/:id returns 404 for the quarantined entry', detail === 404, `status ${detail}`);
  const adminCatalog = await apiFrom(adminPage, `/api/admin/catalog?q=${encodeURIComponent(itemId)}`);
  check('admin catalog records the override', adminCatalog.data?.overrides?.overrides?.[itemId]?.quarantined === true, JSON.stringify(adminCatalog.data?.overrides?.overrides?.[itemId]));
  await shot(adminPage, '03-catalog-quarantined');
  await rowWith(adminPage, itemId).locator('[data-admin-quarantine]').click();
  await adminPage.waitForFunction(id => {
    const row = [...document.querySelectorAll('#adminContent tbody tr')].find(tr => tr.textContent.includes(id));
    return Boolean(row && row.textContent.includes('Quarantine'));
  }, itemId, { timeout: 20000 });
  const restored = await apiFrom(adminPage, '/api/games');
  check('/api/games lists the entry again after restore', restored.data.games.some(game => game.id === itemId));
  const afterOverride = await apiFrom(adminPage, `/api/admin/catalog?q=${encodeURIComponent(itemId)}`);
  check('override no longer quarantines', afterOverride.data?.overrides?.overrides?.[itemId]?.quarantined !== true, JSON.stringify(afterOverride.data?.overrides?.overrides?.[itemId]));

  // ---- 4. Reports ----------------------------------------------------------
  screen('reports', 'Reports');
  const details = `Admin journey report ${Date.now()}`;
  const submitted = await apiFrom(userPage, '/api/reports', { method: 'POST', body: { gameId: itemId, reason: 'broken', details } });
  check('ordinary user can submit a broken-game report', submitted.status === 201, `status ${submitted.status} id=${submitted.data?.report?.id}`);
  const reportId = submitted.data?.report?.id;
  await adminPage.click('[data-admin-tab="reports"]');
  await adminPage.waitForSelector('#adminContent tbody tr');
  const reportRow = rowWith(adminPage, details);
  check('report appears in the admin queue', (await reportRow.count()) === 1);
  await reportRow.locator('[data-resolve-report]').click();
  await adminPage.waitForFunction(text => {
    const row = [...document.querySelectorAll('#adminContent tbody tr')].find(tr => tr.textContent.includes(text));
    return Boolean(row && row.textContent.includes('resolved'));
  }, details, { timeout: 20000 });
  const reports = await apiFrom(adminPage, '/api/admin/reports?limit=50');
  const resolved = reports.data?.reports?.find(report => report.id === reportId);
  check('report status is resolved in the API', resolved?.status === 'resolved', `status=${resolved?.status} resolution=${resolved?.resolution}`);
  await shot(adminPage, '04-reports');

  // ---- 5. Flags -----------------------------------------------------------
  screen('flags', 'Flags');
  await adminPage.click('[data-admin-tab="flags"]');
  await adminPage.waitForSelector('[data-flag="maintenance"]');
  let maintenance = await adminPage.getAttribute('[data-flag="maintenance"]', 'aria-checked');
  if (maintenance === 'true') {
    await adminPage.click('[data-flag="maintenance"]');
    await adminPage.waitForFunction(() => document.querySelector('[data-flag="maintenance"]')?.getAttribute('aria-checked') === 'false');
    maintenance = 'false';
  }
  check('maintenance starts off', maintenance === 'false');
  await adminPage.click('[data-flag="maintenance"]');
  await adminPage.waitForFunction(() => document.querySelector('[data-flag="maintenance"]')?.getAttribute('aria-checked') === 'true');
  const flagsOn = await apiFrom(adminPage, '/api/admin/flags');
  check('maintenance flag is on in the API', flagsOn.data?.flags?.maintenance === true);
  // Navigate to "/" rather than "/#home": a hash-only change does not reload the
  // document, and /api/games is cached for 60 seconds, so both need a hard check.
  const maintenanceNavigation = await userPage.goto(`${base}/`);
  check('ordinary user gets the 503 maintenance page', maintenanceNavigation?.status() === 503, `status ${maintenanceNavigation?.status()}`);
  const maintenanceText = await userPage.textContent('body');
  check('maintenance page explains the outage', (maintenanceText || '').includes('Aether is undergoing maintenance'));
  const gamesDuring = await userPage.evaluate(async () => (await fetch('/api/games', { cache: 'no-store' })).status);
  check('/api/games is 503 during maintenance', gamesDuring === 503, `status ${gamesDuring}`);
  const adminDuring = await apiFrom(adminPage, '/api/admin/overview');
  check('admin API stays available during maintenance', adminDuring.status === 200);
  await shot(userPage, '05-maintenance-page');
  await adminPage.click('[data-flag="maintenance"]');
  await adminPage.waitForFunction(() => document.querySelector('[data-flag="maintenance"]')?.getAttribute('aria-checked') === 'false');
  const recovery = await userPage.goto(`${base}/`);
  check('ordinary user gets the shell again', recovery?.status() === 200, `status ${recovery?.status()}`);
  await userPage.waitForSelector('.hero-title');
  check('ordinary user recovers after maintenance is restored', true);
  const flagsOff = await apiFrom(adminPage, '/api/admin/flags');
  check('maintenance flag restored to off', flagsOff.data?.flags?.maintenance === false);
  await shot(adminPage, '06-flags');

  // ---- 6. Backup ----------------------------------------------------------
  screen('backup', 'Backup');
  await adminPage.click('[data-admin-tab="backup"]');
  await adminPage.waitForSelector('[data-action="create-backup"]');
  await adminPage.click('[data-action="create-backup"]');
  await adminPage.waitForFunction(() => document.querySelectorAll('#adminContent tbody tr').length > 0, null, { timeout: 30000 });
  const backupStatus = await apiFrom(adminPage, '/api/admin/backup/status');
  const backup = backupStatus.data?.backups?.[0];
  check('backup manifest is listed', Boolean(backup && backup.name && backup.createdAt), JSON.stringify(backup && { name: backup.name, createdAt: backup.createdAt }));
  check('manifest shape is complete', Boolean(backup && Number.isFinite(backup.files) && Number.isFinite(backup.bytes) && /^[a-f0-9]{64}$/.test(String(backup.sha256))), JSON.stringify(backup && { files: backup.files, bytes: backup.bytes, sha256: String(backup.sha256).slice(0, 16) }));
  check('restore is documented as an offline CLI step', /restore-backup\.mjs/.test(String(backupStatus.data?.restore)), String(backupStatus.data?.restore));
  if (usersDir && backup) {
    const backupDir = join(usersDir, 'backups', backup.name);
    if (existsSync(backupDir)) {
      const manifest = JSON.parse(readFileSync(join(backupDir, 'manifest.json'), 'utf8'));
      const names = readdirSync(backupDir, { recursive: true })
        .map(name => String(name).split(sep).join('/'))
        .filter(name => name !== 'manifest.json' && statSync(join(backupDir, name)).isFile())
        .sort();
      const hash = createHash('sha256');
      let bytes = 0;
      for (const name of names) {
        const body = readFileSync(join(backupDir, name));
        hash.update(name).update(body);
        bytes += body.length;
      }
      check('backup files and bytes match the manifest', names.length === manifest.files && bytes === manifest.bytes, `files=${names.length}/${manifest.files} bytes=${bytes}/${manifest.bytes}`);
      check('backup SHA-256 matches the manifest', hash.digest('hex') === manifest.sha256, `manifest=${String(manifest.sha256).slice(0, 16)}`);
      check('backup includes accounts and system state', names.some(name => name.startsWith('accounts/')) && names.some(name => name.startsWith('system/')), `${names.length} files`);
    } else {
      check('backup directory is readable for checksum verification', null, `missing ${backupDir}`);
    }
  } else {
    check('backup checksum verification', null, 'skipped: no users dir supplied');
  }
  await shot(adminPage, '07-backup');

  // ---- 7. Audit -----------------------------------------------------------
  screen('audit', 'Audit log');
  await adminPage.click('[data-admin-tab="audit"]');
  await adminPage.waitForSelector('#adminContent tbody tr');
  const expected = ['admin.roles_changed', 'admin.catalog_changed', 'admin.flags_changed', 'admin.report_resolved', 'admin.backup_created'];
  let actions = new Set();
  for (let attempt = 0; attempt < 10; attempt++) {
    const audit = await apiFrom(adminPage, '/api/admin/audit?limit=200');
    actions = new Set((audit.data?.entries || []).map(entry => entry.action));
    if (expected.every(action => actions.has(action))) break;
    await adminPage.waitForTimeout(300);
  }
  for (const action of expected) check(`audit log contains ${action}`, actions.has(action));
  const auditTabText = await adminPage.locator('#adminContent').innerText();
  check('audit tab renders the entries', expected.slice(0, 3).some(action => auditTabText.includes(action)), `${(await adminPage.locator('#adminContent tbody tr').count())} rows`);
  await shot(adminPage, '08-audit');

  // ---- 8. Authorization spot check ----------------------------------------
  screen('authorization', 'Authorization spot check');
  const forbidden = await apiFrom(userPage, '/api/admin/overview');
  check('ordinary user gets 403 on an admin API', forbidden.status === 403, `status ${forbidden.status}`);
  const forbiddenWrite = await apiFrom(userPage, '/api/admin/flags', { method: 'PATCH', body: { maintenance: true } });
  check('ordinary user gets 403 on an admin write', forbiddenWrite.status === 403, `status ${forbiddenWrite.status}`);
  check('ordinary user does not see the admin menu', userNav === false);
  check('admin sees the admin menu', adminNav === true);
  await userPage.goto(`${base}/#admin`);
  await userPage.waitForSelector('main');
  const deniedText = await userPage.locator('main').innerText();
  check('ordinary user sees the Not available page', deniedText.includes('Not available'), deniedText.split('\n').slice(0, 3).join(' / '));
  await shot(userPage, '09-authorization');
} catch (error) {
  if (current) current.error = error.message;
  if (current) current.status = 'FAIL';
  console.error(`journey aborted: ${error.message}`);
  report.ok = false;
} finally {
  await adminContext.close().catch(() => {});
  await userContext.close().catch(() => {});
  await browser.close().catch(() => {});
  if (started) {
    await started.close().catch(() => {});
    if (tempUsers && !keep) rmSync(tempUsers, { recursive: true, force: true });
  }
}

report.ok = report.screens.length > 0 && report.screens.every(entry => entry.status === 'PASS');
writeFileSync(join(evidenceDir, 'report.json'), JSON.stringify(report, null, 2));

console.log('\nScreen summary');
for (const entry of report.screens) console.log(`  ${entry.label.padEnd(28)} ${entry.status}${entry.error ? ` (${entry.error})` : ''}`);
for (const [name, errors] of Object.entries(report.consoleErrors)) if (errors.length) console.log(`  console errors (${name}): ${errors.length}`);
console.log(`overall: ${report.ok ? 'PASS' : 'FAIL'} (report: ${relative(root, join(evidenceDir, 'report.json'))})`);
process.exit(report.ok ? 0 : 1);

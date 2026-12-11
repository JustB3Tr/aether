#!/usr/bin/env node
// End-to-end check of Aether in local (non-hosted) deployment mode.
//
// Starts its own `node server.js` instance (never touches a hosted server),
// runs the checks, restarts the server on the same USERS_DIR to prove
// persistence, and stops it again. Safe to re-run: the check account is
// reused after the first run.
//
// Usage:
//   node tools/local-mode-check.mjs
// Optional environment:
//   AETHER_CHECK_PORT=15102
//   AETHER_CHECK_USERS_DIR=.aether-6.0/local-userdata
//   AETHER_CHECK_EMAIL=local@example.test
//   AETHER_CHECK_PASSWORD=Local mode check passphrase 1!
import { spawn } from 'node:child_process';
import { closeSync, existsSync, openSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';

const ROOT = resolve(import.meta.dirname, '..');
const PORT = Number(process.env.AETHER_CHECK_PORT || 15102);
const BASE = `http://localhost:${PORT}`;
const USERS_DIR = process.env.AETHER_CHECK_USERS_DIR
  ? resolve(process.env.AETHER_CHECK_USERS_DIR)
  : join(ROOT, '.aether-6.0', 'local-userdata');
const LOG_FILE = join(ROOT, '.aether-6.0', 'local-mode-server.log');
const EMAIL = process.env.AETHER_CHECK_EMAIL || 'local@example.test';
const PASSWORD = process.env.AETHER_CHECK_PASSWORD || 'Local mode check passphrase 1!';
const GAME_ID = '2048';
const ANALYTICS_FILE = join(USERS_DIR, 'system', 'analytics.json');

const sleep = ms => new Promise(resolveSleep => setTimeout(resolveSleep, ms));
const results = [];
let server = null;
let stopping = false;

function record(name, pass, evidence) {
  results.push({ name, pass, evidence });
  console.log(`${pass ? 'PASS' : 'FAIL'}  ${name}  -  ${evidence}`);
}

async function waitFor(check, timeoutMs, intervalMs = 500) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const value = await check();
    if (value) return value;
    await sleep(intervalMs);
  }
  return null;
}

async function startServer() {
  const log = openSync(LOG_FILE, 'a');
  const env = { ...process.env, PORT: String(PORT), USERS_DIR, AETHER_ADMIN_EMAIL: EMAIL };
  for (const key of ['AETHER_DEPLOYMENT', 'AETHER_APP_ORIGIN', 'AETHER_PROXY_ORIGIN']) delete env[key];
  server = spawn(process.execPath, ['server.js'], { cwd: ROOT, env, stdio: ['ignore', log, log], windowsHide: true });
  closeSync(log);
  server.once('exit', code => { if (!stopping) console.error(`[check] server exited unexpectedly (code ${code})`); });
  const health = await waitFor(async () => {
    try {
      const response = await fetch(`${BASE}/health`);
      if (!response.ok) return null;
      const body = await response.json();
      return body.deployment === 'local' ? body : null;
    } catch { return null; }
  }, 25_000);
  if (!health) throw new Error(`Aether did not start on ${BASE}; see ${LOG_FILE}`);
  console.log(`[check] server started (pid ${server.pid})`);
  return health;
}

async function stopServer() {
  if (!server) return;
  stopping = true;
  const exited = new Promise(resolveExit => server.once('exit', resolveExit));
  server.kill();
  await Promise.race([exited, sleep(5000)]);
  server = null;
  stopping = false;
}

// Runs fetch inside the page so it shares the session cookie and origin.
async function api(page, path, { method = 'GET', body, csrf } = {}) {
  const result = await Promise.race([
    page.evaluate(async ({ path: requestPath, method: requestMethod, body: requestBody, csrf: token }) => {
      const headers = {};
      if (requestBody !== undefined) headers['content-type'] = 'application/json';
      if (requestMethod !== 'GET') headers['x-aether-request'] = '1';
      if (token) headers['x-aether-csrf'] = token;
      const response = await fetch(requestPath, {
        method: requestMethod,
        headers,
        body: requestBody === undefined ? undefined : JSON.stringify(requestBody),
      });
      let json = null;
      try { json = await response.json(); } catch {}
      return { status: response.status, json };
    }, { path, method, body, csrf }),
    sleep(15_000).then(() => null),
  ]);
  if (!result) throw new Error(`API call timed out: ${method} ${path}`);
  return result;
}

async function authStatus(page) {
  return (await api(page, '/api/auth/status')).json;
}

async function ensureSignedIn(page) {
  await page.goto(`${BASE}/#auth`);
  await page.fill('#signinEmail', EMAIL);
  await page.fill('#signinPassword', PASSWORD);
  await page.click('form[data-auth-form="signin"] button[type="submit"]');
  const signedIn = await waitFor(async () => (await authStatus(page))?.authenticated, 8000);
  if (signedIn) return 'signed in with existing account';

  await page.goto(`${BASE}/#auth?mode=register`);
  await page.fill('#registerEmail', EMAIL);
  await page.fill('#registerPassword', PASSWORD);
  await page.fill('#registerConfirm', PASSWORD);
  await page.click('form[data-auth-form="register"] button[type="submit"]');
  await page.waitForSelector('[data-action="continue-after-codes"]', { timeout: 15_000 });
  await page.click('[data-action="continue-after-codes"]');
  const registered = await waitFor(async () => (await authStatus(page))?.authenticated, 8000);
  if (!registered) throw new Error(`Could not sign in or register ${EMAIL}`);
  return 'registered new account';
}

function serviceFrame(page) {
  return page.frames().find(frame => frame.url().startsWith(`${BASE}/service/`));
}

async function frameInfo(frame) {
  const read = () => frame.evaluate(() => ({ title: document.title, text: document.body?.innerText || '' }));
  return Promise.race([read().catch(() => null), sleep(2500).then(() => null)]);
}

async function checkPublicAccess(page) {
  const pages = {};
  for (const route of ['/', '/#games', '/#browser', '/#tools']) {
    await page.goto(`${BASE}${route}`);
    await sleep(350);
    const main = await page.locator('main').innerText().catch(() => '');
    pages[route] = !/welcome back/i.test(main) && main.trim().length > 0;
  }
  const apiStatuses = {};
  for (const path of ['/health', '/aether-config.js', '/api/games', '/api/games/2048']) {
    apiStatuses[path] = (await fetch(BASE + path)).status;
  }
  const guestProfile = (await fetch(`${BASE}/api/profile`)).status;
  const pass = Object.values(pages).every(Boolean) && Object.values(apiStatuses).every(status => status === 200) && guestProfile === 401;
  record('1. no sign-in gate for pages/public APIs', pass,
    `pages ${JSON.stringify(pages)}, APIs ${JSON.stringify(apiStatuses)}, /api/profile as guest ${guestProfile} (account-only, expected)`);
}

async function checkBrowserProxy(page) {
  const attempt = async () => {
    await page.goto(`${BASE}/#browser`);
    await page.fill('#browserUrl', 'https://example.com');
    await page.press('#browserUrl', 'Enter');
    await page.waitForSelector('#browserFrame', { timeout: 15_000 });
    const frame = await waitFor(() => serviceFrame(page), 20_000);
    if (!frame) return null;
    return waitFor(async () => {
      const info = await frameInfo(frame);
      if (!info) return null;
      const matches = info.title.includes('Example Domain') || info.text.includes('Example Domain') || info.text.includes('documentation examples');
      return matches ? info : null;
    }, 15_000, 1000);
  };
  let hit = await attempt();
  let retried = false;
  if (!hit) { retried = true; hit = await attempt(); }
  record('2. browser proxy https://example.com', Boolean(hit), hit
    ? `proxied frame title "${hit.title}", body ${JSON.stringify(hit.text.slice(0, 90))}${retried ? ' (after one retry)' : ''}`
    : 'no proxied Example Domain frame within the timeout');
}

async function checkArchived(page) {
  const paths = ['/focus', '/apps', '/multiplayer', '/shell', '/shell/app.js'];
  const statuses = {};
  for (const path of paths) statuses[path] = (await fetch(BASE + path)).status;
  const hashes = {};
  for (const hash of ['#focus', '#apps', '#multiplayer']) {
    await page.goto(`${BASE}/${hash}`);
    await sleep(300);
    hashes[hash] = (await page.locator('main').innerText()).includes('Page not found');
  }
  const pass = paths.every(path => statuses[path] === 404) && Object.values(hashes).every(Boolean);
  record('3. archived 5.x features absent', pass, `HTTP ${JSON.stringify(statuses)}, hash routes not found ${JSON.stringify(hashes)}`);
}

async function checkRemoteGame(page) {
  const catalog = await api(page, '/api/games');
  const items = catalog.json?.games || [];
  const item = items.find(entry => entry.id === GAME_ID) || items.find(entry => entry.canProxy);
  if (!item) throw new Error('No proxy-capable catalog entry found');
  const launch = async () => {
    await page.goto(`${BASE}/#play/${encodeURIComponent(item.id)}`);
    await page.waitForSelector('.launch-panel', { timeout: 15_000 });
    const panel = await page.locator('.launch-panel').innerText();
    const engines = ['Ultraviolet', 'Scramjet', 'Rammerhead'].filter(engine => panel.includes(engine));
    const explains = panel.includes('Runs in the Aether Browser');
    const external = await page.locator('.launch-panel a[target="_blank"]').count();
    await page.click('[data-action="start-proxy"]');
    await page.waitForSelector('#playerFrame', { timeout: 15_000 });
    const src = await page.locator('#playerFrame').getAttribute('src');
    const viewer = new URL(src, BASE);
    const target = viewer.searchParams.get('url');
    const viewerOk = viewer.pathname === '/proxy-viewer' && Boolean(target) && new URL(target).origin === new URL(item.url).origin;
    const frame = await waitFor(() => serviceFrame(page), 45_000);
    return { panel, engines, explains, external, src, viewerOk, frame: frame?.url() || null };
  };
  let evidence = await launch();
  let retried = false;
  if (!(evidence.engines.length === 3 && evidence.explains && evidence.external > 0 && evidence.viewerOk && evidence.frame)) {
    retried = true;
    evidence = await launch();
  }
  const pass = evidence.engines.length === 3 && evidence.explains && evidence.external > 0 && evidence.viewerOk && Boolean(evidence.frame);
  record('4. remote game route choice + proxy launch', pass,
    `${item.id}: engines ${JSON.stringify(evidence.engines)}, explains proxy ${evidence.explains}, source link ${evidence.external > 0}, viewer target ok ${evidence.viewerOk}, proxied frame ${evidence.frame ? evidence.frame.slice(0, 80) : 'none'}${retried ? ' (after one retry)' : ''}`);
  return item;
}

async function checkPersistence(page, csrf) {
  // Leave the running proxy iframe behind: its service worker and pending
  // navigations must not compete with the profile calls below.
  await page.goto(`${BASE}/#home`);
  await sleep(300);
  const value = { board: [2, 4, 8, 16], score: 1337, at: Date.now() };
  const sync = await api(page, '/api/profile/sync', {
    method: 'POST', csrf,
    body: { changes: { [GAME_ID]: { value, updatedAt: Date.now() } }, clientId: 'local-mode-check' },
  });
  const beforeRestart = await api(page, '/api/profile');
  const sameBefore = JSON.stringify(beforeRestart.json?.profile?.saves?.[GAME_ID]) === JSON.stringify(value);
  await stopServer();
  await startServer();
  const afterRestart = await api(page, '/api/profile');
  const sameAfter = JSON.stringify(afterRestart.json?.profile?.saves?.[GAME_ID]) === JSON.stringify(value);
  record('5. save persistence across server restart', sync.status === 200 && sameBefore && afterRestart.status === 200 && sameAfter,
    `sync ${sync.status}, before restart ${sameBefore}, /api/profile after restart ${afterRestart.status}, save intact ${sameAfter}`);
}

async function checkAnalytics(page, csrf) {
  // Run right after the restart: a fresh process flushes the first counter bump
  // immediately (the 30 s debounce only starts after the first flush).
  const readCount = () => {
    try { return JSON.parse(readFileSync(ANALYTICS_FILE, 'utf8')).launches?.[GAME_ID] || 0; } catch { return -1; }
  };
  const before = readCount();
  const response = await api(page, '/api/events/launch', { method: 'POST', csrf, body: { gameId: GAME_ID } });
  const admin = await api(page, '/api/admin/analytics');
  const inMemory = admin.json?.analytics?.topGames?.find(entry => entry.id === GAME_ID)?.count ?? 'n/a';
  const updated = await waitFor(async () => readCount() > before, 10_000, 500);
  const after = readCount();
  record('6. launch event recorded in analytics', response.status === 200 && Boolean(updated),
    `POST /api/events/launch ${response.status}, in-memory count ${inMemory}, file launches["${GAME_ID}"] ${before} -> ${after} in ${ANALYTICS_FILE}`);
}

const browser = await chromium.launch();
try {
  const health = await startServer();
  console.log(`[check] local server on ${BASE} (${health.version}), users dir ${USERS_DIR}`);
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const pageErrors = [];
  page.on('pageerror', error => pageErrors.push(error.message));

  await checkPublicAccess(page);
  const signIn = await ensureSignedIn(page);
  console.log(`[check] ${signIn}`);
  const status = await authStatus(page);
  const csrf = status?.csrf;
  if (!csrf) throw new Error('No CSRF token after sign-in');

  await checkBrowserProxy(page);
  await checkArchived(page);
  await checkRemoteGame(page);
  await checkPersistence(page, csrf);
  await checkAnalytics(page, csrf);

  if (pageErrors.length) console.log(`[check] page errors observed (external sites may cause these): ${pageErrors.slice(0, 5).join(' | ')}`);
} finally {
  await stopServer();
  await Promise.race([browser.close(), sleep(8000)]);
}

const failed = results.filter(result => !result.pass);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
process.exit(failed.length ? 1 : 0);

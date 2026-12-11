#!/usr/bin/env node
// Aether 6.0 cross-browser user journeys: Firefox and WebKit only.
// Chromium coverage lives in tools/visual-audit.mjs and tools/game-check.mjs.
//
// Runs seven real user journeys against a live Aether instance:
//   1-signin-routes  sign in through the UI, then visit all nine app routes
//   2-2048           launch 2048 through the browser, send arrow keys, check the board
//   3-soundboard     open the soundboard and press a pad
//   4-browser-proxy  load https://example.com through the Aether Browser proxy
//   5-account-menu   open the account menu, Escape closes it and returns focus
//   6-theme          Settings: switch dark -> light, then restore the original choice
//   7-mobile         spot check at 390x844: bottom nav visible, navigate two routes
//
//   node tools/cross-browser-journeys.mjs [--base=http://127.0.0.1:15101]
//        [--browsers=firefox,webkit] [--journeys=1,2,3,4,5,6,7] [--headed] [--no-shots]
//
// Credentials come from AETHER_AUDIT_EMAIL / AETHER_AUDIT_PASSWORD and default to
// the documented test account verify@example.test / Aether-verify-123!.
//
// Evidence (screenshots + report.json) is written to .aether-6.0/cross-browser/,
// which is gitignored. Exit code 1 means at least one journey failed, either its
// functional check or an uncaught exception on the page.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { firefox, webkit } from 'playwright';

const ROOT = resolve(import.meta.dirname, '..');
const OUT = join(ROOT, '.aether-6.0', 'cross-browser');

const args = new Map(process.argv.slice(2).map(argument => {
  const [key, ...rest] = argument.replace(/^--/, '').split('=');
  return [key, rest.join('=') || true];
}));

const BASE = String(args.get('base') || process.env.AETHER_AUDIT_BASE || 'http://127.0.0.1:15101').replace(/\/+$/, '');
const EMAIL = process.env.AETHER_AUDIT_EMAIL || 'verify@example.test';
const PASSWORD = process.env.AETHER_AUDIT_PASSWORD || 'Aether-verify-123!';
const BROWSER_NAMES = String(args.get('browsers') || 'firefox,webkit').split(',').map(name => name.trim()).filter(Boolean);
const SELECTED = args.has('journeys')
  ? new Set(String(args.get('journeys')).split(',').map(value => value.trim()).filter(Boolean))
  : null;
const HEADLESS = !args.has('headed');
const SHOTS = !args.has('no-shots');

const ENGINES = { firefox, webkit };
const DESKTOP = { width: 1264, height: 755 };
const MOBILE = { width: 390, height: 844 };

const ROUTES = [
  { route: 'home', ready: '.hero-title' },
  { route: 'games', ready: '.game-card', timeout: 20000 },
  { route: 'play/2048', ready: '.launch-panel' },
  { route: 'browser', ready: '#browserView' },
  { route: 'tools', ready: '.tools-grid' },
  { route: 'tools/soundboard', ready: '.soundboard-page' },
  { route: 'profile', ready: '.identity-row' },
  { route: 'settings', ready: '#appearanceTitle' },
  { route: 'admin', ready: '.admin-shell' },
];

// Journeys 2 and 4 involve proxied iframes, which can wedge a headless engine;
// screenshots are skipped there and the frame data in report.json is the evidence.
const SHOT_JOURNEYS = new Set(['1-signin-routes', '3-soundboard', '5-account-menu', '6-theme', '7-mobile']);

const clip = (value, limit = 240) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, limit);

function race(promise, ms, label) {
  return new Promise((resolvePromise, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms);
    Promise.resolve(promise).then(
      value => { clearTimeout(timer); resolvePromise(value); },
      error => { clearTimeout(timer); reject(error); },
    );
  });
}

function wants(name) {
  if (!SELECTED) return true;
  return SELECTED.has(name) || SELECTED.has(name.split('-')[0]);
}

async function openRoute(page, route) {
  await page.evaluate(target => {
    if (location.hash === `#${target}`) window.dispatchEvent(new HashChangeEvent('hashchange'));
    else location.hash = target;
  }, route);
  await page.waitForFunction(() => Boolean(document.querySelector('main .view-enter')), null, { timeout: 15000 });
}

async function ensureSignedIn(page, record) {
  await page.goto(`${BASE}/#home`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(
    () => document.querySelector('.hero-title') || document.querySelector('#signinEmail'),
    null,
    { timeout: 20000 },
  );
  if (!(await page.locator('#signinEmail').count())) return 'already signed in';
  record.step = 'sign-in';
  await page.fill('#signinEmail', EMAIL);
  await page.fill('#signinPassword', PASSWORD);
  await page.click('form[data-auth-form="signin"] button[type="submit"]');
  try {
    await page.waitForSelector('.hero-title', { timeout: 20000 });
  } catch {
    const error = await page.locator('#authError').innerText().catch(() => '');
    throw new Error(`sign-in did not reach the shell${error ? `: ${clip(error)}` : ''}`);
  }
  return 'signed in through the UI';
}

async function findChildFrame(page, predicate, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    for (const frame of page.frames()) {
      if (frame === page.mainFrame()) continue;
      try {
        if (await race(frame.evaluate(predicate), 4000, 'frame probe')) return frame;
      } catch { /* a wedged frame is skipped, not fatal */ }
    }
    await page.waitForTimeout(1000);
  }
  return null;
}

// ---- Journeys -----------------------------------------------------------

async function journeySignInRoutes(page) {
  const signedInAs = await page.locator('#accountLabel').innerText().catch(() => '');
  const signedIn = await page.evaluate(() => (document.getElementById('accountButton')?.getAttribute('aria-label') || '').includes('signed in as'));
  if (!signedIn) throw new Error('the session is not signed in');
  // The UI sign-in itself happens once at boot (see the runner) so partial
  // journey selections still start from an authenticated page.
  const routes = [];
  const failures = [];
  for (const entry of ROUTES) {
    try {
      await openRoute(page, entry.route);
      await page.waitForSelector(entry.ready, { timeout: entry.timeout || 15000 });
      if (entry.route === 'admin') {
        await page.waitForFunction(() => {
          const content = document.querySelector('#adminContent');
          return content && !/Loading/.test(content.textContent);
        }, null, { timeout: 15000 });
      }
      const text = clip(await page.locator(entry.ready).first().innerText().catch(() => ''), 80);
      routes.push({ route: `#${entry.route}`, status: 'pass', ready: entry.ready, text });
    } catch (error) {
      routes.push({ route: `#${entry.route}`, status: 'fail', error: clip(error.message.split('\n')[0]) });
      failures.push(`#${entry.route} (${clip(error.message.split('\n')[0], 120)})`);
    }
  }
  if (failures.length) throw Object.assign(new Error(`${routes.length - failures.length}/${routes.length} routes rendered; failed: ${failures.join(', ')}`), { routes });
  return { detail: `signed in through the UI as ${clip(signedInAs, 40)}; 9/9 routes rendered`, routes };
}

async function journey2048(page) {
  await openRoute(page, 'play/2048');
  await page.waitForSelector('.launch-panel', { timeout: 15000 });
  await page.click('[data-action="start-proxy"]');
  await page.waitForSelector('#playerFrame', { timeout: 15000 });

  const gameFrame = await findChildFrame(page, () => Boolean(document.querySelector('canvas')), 60000);
  if (!gameFrame) throw new Error('2048 never rendered a game frame with a canvas');

  // First-run welcome overlay: close it through the icon-only corner button.
  await race(gameFrame.evaluate(() => {
    const buttons = [...document.querySelectorAll('button')];
    const close = buttons.find(button => !(button.textContent || '').trim()
      && /absolute/.test(String(button.className)) && /right-0/.test(String(button.className)) && /top-0/.test(String(button.className)));
    close?.click();
    return Boolean(close);
  }), 6000, 'dismiss 2048 welcome').catch(() => false);

  const readBoard = () => race(gameFrame.evaluate(() => {
    const text = (document.body.innerText || '').replace(/\s+/g, ' ');
    let canvas = '';
    try { canvas = document.querySelector('canvas')?.toDataURL?.().slice(-48) || ''; } catch { canvas = 'unreadable'; }
    return {
      score: (text.match(/SCORE\s+(\d+)/) || [])[1] || '',
      best: (text.match(/BEST\s+(\d+)/) || [])[1] || '',
      canvas,
      brokenBanner: /Something went wrong while starting the game/i.test(text),
    };
  }), 8000, 'read 2048 board');

  const before = await readBoard();
  const keys = ['ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp'];
  await race(gameFrame.evaluate(list => {
    for (const key of list) document.dispatchEvent(new KeyboardEvent('keydown', { key, code: key, bubbles: true, cancelable: true }));
    return list.length;
  }, keys), 8000, 'send 2048 keys');
  const after = await readBoard();

  const scoreChanged = before.score !== after.score;
  const canvasChanged = before.canvas !== after.canvas;
  const banner = after.brokenBanner || before.brokenBanner ? '; site shows "Something went wrong while starting the game"' : '';
  if (!scoreChanged && !canvasChanged) {
    throw new Error(`board did not change after ${keys.length} arrow keys (score ${before.score} → ${after.score})${banner}`);
  }
  return { detail: `score ${before.score || '?'} → ${after.score || '?'}; canvas ${canvasChanged ? 'changed' : 'unchanged'}${banner}` };
}

async function journeySoundboard(page) {
  await openRoute(page, 'tools/soundboard');
  await page.waitForSelector('.soundboard-page', { timeout: 15000 });
  await page.waitForSelector('.sound-pad', { timeout: 15000 });
  const pads = await page.locator('.sound-pad').count();
  if (!pads) throw new Error('no sound pads rendered');
  const audio = await page.evaluate(() => Boolean(window.AudioContext || window.webkitAudioContext));
  const label = await page.locator('.sound-pad').first().getAttribute('aria-label');
  await page.locator('.sound-pad').first().click();
  await page.waitForTimeout(700);
  return { detail: `${pads} pads; clicked "${clip(label, 40)}"; Web Audio ${audio ? 'available' : 'unavailable in this engine'}` };
}

async function journeyBrowserProxy(page) {
  let last = '';
  for (let attempt = 1; attempt <= 4; attempt++) {
    if (attempt > 1) {
      await page.waitForTimeout(10000);
      await page.reload({ waitUntil: 'domcontentloaded' });
    }
    await openRoute(page, 'browser');
    await page.waitForSelector('#browserUrl', { timeout: 15000 });
    await page.fill('#browserUrl', 'https://example.com');
    await page.click('#browserForm button[type="submit"]');
    if (!(await page.waitForSelector('#browserFrame', { timeout: 15000 }).catch(() => null))) {
      last = 'browser iframe never appeared';
      continue;
    }

    let retry = false;
    const deadline = Date.now() + 45000;
    while (Date.now() < deadline) {
      await page.waitForTimeout(1500);
      for (const frame of page.frames()) {
        if (frame === page.mainFrame()) continue;
        let info;
        try {
          info = await race(frame.evaluate(() => ({
            title: document.title,
            h1: document.querySelector('h1')?.textContent || '',
            text: (document.body?.innerText || '').slice(0, 400),
          })), 5000, 'proxy frame read');
        } catch { continue; }
        if (/Example Domain/.test(`${info.title} ${info.h1} ${info.text}`)) {
          return { detail: `"Example Domain" rendered through the proxy on attempt ${attempt} (${clip(frame.url(), 80)})` };
        }
        if (/limit reached|too many requests|\b429\b/i.test(`${info.title} ${info.text}`)) {
          last = `proxy limit: ${clip(info.text, 120)}`;
          retry = true;
          break;
        }
      }
      const viewer = page.frames().find(frame => frame.url().includes('/proxy-viewer'));
      if (viewer) {
        try {
          const status = await race(viewer.evaluate(() => ({
            title: document.querySelector('#statusTitle')?.textContent || '',
            detail: document.querySelector('#statusDetail')?.textContent || '',
            hidden: Boolean(document.querySelector('#status')?.hidden),
          })), 3000, 'proxy status read');
          if (!status.hidden && status.title) last = `${status.title}: ${status.detail}`;
          if (/limit reached|too many requests|\b429\b/i.test(`${status.title} ${status.detail}`)) retry = true;
        } catch { /* status is best-effort */ }
      }
      if (retry) break;
    }
    if (!retry && !last) last = 'Example Domain never appeared through the proxy';
  }
  throw new Error(`${last || 'Example Domain never appeared through the proxy'} (after 4 attempts)`);
}

async function journeyAccountMenu(page) {
  await openRoute(page, 'home');
  await page.waitForSelector('.hero-title', { timeout: 15000 });
  await page.click('#accountButton');
  await page.waitForSelector('#accountMenu:not([hidden])', { timeout: 5000 });
  const expanded = await page.locator('#accountButton').getAttribute('aria-expanded');
  const firstFocus = clip(await page.evaluate(() => document.activeElement?.textContent || ''), 40);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.getElementById('accountMenu').hidden, null, { timeout: 5000 });
  const focusAfter = await page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName || 'none');
  const collapsed = await page.locator('#accountButton').getAttribute('aria-expanded');
  if (expanded !== 'true' || collapsed !== 'false') throw new Error(`aria-expanded was ${expanded}, became ${collapsed}`);
  if (focusAfter !== 'accountButton') throw new Error(`focus after Escape is ${focusAfter}, expected #accountButton`);
  return { detail: `menu opened (first focus: ${firstFocus || 'none'}), Escape closed it and focus returned to #accountButton` };
}

async function journeyTheme(page) {
  await openRoute(page, 'settings');
  await page.waitForSelector('#appearanceTitle', { timeout: 15000 });
  const original = await page.evaluate(() => document.documentElement.dataset.themePreference || 'system');

  await page.click('#main [data-theme-choice="dark"]');
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark', null, { timeout: 5000 });
  const dark = await page.evaluate(() => document.documentElement.dataset.theme);

  await page.click('#main [data-theme-choice="light"]');
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'light', null, { timeout: 5000 });
  const light = await page.evaluate(() => document.documentElement.dataset.theme);

  let restored = 'not needed';
  if (original !== 'light') {
    await page.click(`#main [data-theme-choice="${original}"]`);
    await page.waitForFunction(expected => document.documentElement.dataset.themePreference === expected, original, { timeout: 5000 });
    restored = original;
  }
  if (dark !== 'dark' || light !== 'light') throw new Error(`data-theme was dark=${dark}, light=${light}`);
  return { detail: `data-theme "dark" → "light"; restored the account preference "${restored}"` };
}

async function journeyMobile(page) {
  await page.setViewportSize(MOBILE);
  try {
    await openRoute(page, 'home');
    await page.waitForSelector('.hero-title', { timeout: 15000 });
    const navVisible = await page.locator('.mobile-nav').isVisible();
    if (!navVisible) throw new Error('bottom nav is not visible at 390x844');
    await page.click('.mobile-nav a[data-nav="games"]');
    await page.waitForSelector('.game-card', { timeout: 20000 });
    await page.click('.mobile-nav a[data-nav="browser"]');
    await page.waitForSelector('#browserView', { timeout: 15000 });
    return { detail: 'bottom nav visible at 390x844; navigated home → games → browser through it' };
  } finally {
    await page.setViewportSize(DESKTOP);
  }
}

const JOURNEYS = [
  ['1-signin-routes', journeySignInRoutes],
  ['2-2048', journey2048],
  ['3-soundboard', journeySoundboard],
  ['4-browser-proxy', journeyBrowserProxy],
  ['5-account-menu', journeyAccountMenu],
  ['6-theme', journeyTheme],
  ['7-mobile', journeyMobile],
];

// ---- Runner -------------------------------------------------------------

function recorder(page, limit = 400) {
  const record = { step: 'boot', console: [], pageErrors: [] };
  page.on('console', message => {
    if (message.type() !== 'error') return;
    if (record.console.length >= limit) return;
    record.console.push({ step: record.step, text: clip(message.text()), url: clip(message.location()?.url || '') });
  });
  page.on('pageerror', error => {
    if (record.pageErrors.length >= limit) return;
    record.pageErrors.push({ step: record.step, text: clip(error.message) });
  });
  return record;
}

const report = {
  generatedAt: new Date().toISOString(),
  base: BASE,
  viewports: { desktop: `${DESKTOP.width}x${DESKTOP.height}`, mobile: `${MOBILE.width}x${MOBILE.height}` },
  browsers: {},
  notes: [],
};

mkdirSync(OUT, { recursive: true });

for (const browserName of BROWSER_NAMES) {
  const launcher = ENGINES[browserName];
  if (!launcher) { console.warn(`unknown browser "${browserName}" - expected firefox or webkit`); continue; }

  const engine = await launcher.launch({ headless: HEADLESS });
  const context = await engine.newContext({ viewport: DESKTOP, reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  const record = recorder(page);
  const entry = report.browsers[browserName] = {
    version: engine.version(),
    userAgent: '',
    journeys: {},
    console: record.console,
    pageErrors: record.pageErrors,
  };
  entry.userAgent = await page.evaluate(() => navigator.userAgent).catch(() => '');

  try {
    let bootError = null;
    record.step = 'boot';
    try {
      await ensureSignedIn(page, record);
    } catch (error) {
      bootError = clip(error.message.split('\n')[0], 200);
      entry.notes = [`sign-in failed: ${bootError}`];
    }

    for (const [name, run] of JOURNEYS) {
      if (!wants(name)) continue;
      record.step = name;
      const consoleStart = record.console.length;
      const errorStart = record.pageErrors.length;
      const startedAt = Date.now();
      let result;
      if (bootError) {
        result = { status: 'fail', detail: `sign-in failed: ${bootError}`, ms: 0, consoleErrors: [], pageErrors: [] };
      } else {
        try {
          const outcome = (await run(page, record)) || {};
          result = { status: 'pass', ...(typeof outcome === 'string' ? { detail: outcome } : outcome) };
        } catch (error) {
          result = { status: 'fail', detail: clip(error.message.split('\n')[0], 400), ...(error.routes ? { routes: error.routes } : {}) };
        }
        result.ms = Date.now() - startedAt;
        result.consoleErrors = record.console.slice(consoleStart);
        result.pageErrors = record.pageErrors.slice(errorStart);
        if (result.pageErrors.length) {
          result.status = 'fail';
          result.detail = `${result.detail} · ${result.pageErrors.length} uncaught exception(s)`;
        }
      }
      entry.journeys[name] = result;

      if (SHOTS && SHOT_JOURNEYS.has(name)) {
        const file = `${browserName}-${name}.png`;
        try {
          await race(page.screenshot({ path: join(OUT, file), animations: 'disabled' }), 12000, 'screenshot');
          result.screenshot = `.aether-6.0/cross-browser/${file}`;
        } catch { /* evidence only */ }
      }
      console.log(`${browserName.padEnd(7)} ${name.padEnd(16)} ${result.status.toUpperCase().padEnd(4)} ${clip(result.detail, 160)} (${result.ms} ms)`);
    }
  } finally {
    await race(context.close(), 15000, 'context close').catch(() => {});
    await race(engine.close(), 10000, 'engine close').catch(() => {});
  }
}

writeFileSync(join(OUT, 'report.json'), `${JSON.stringify(report, null, 2)}\n`);

// ---- Summary ------------------------------------------------------------

let passes = 0;
let failures = 0;
for (const [browserName, entry] of Object.entries(report.browsers)) {
  const journeyEntries = Object.entries(entry.journeys);
  const browserPasses = journeyEntries.filter(([, journey]) => journey.status === 'pass').length;
  passes += browserPasses;
  failures += journeyEntries.length - browserPasses;
  console.log(`\n${browserName} ${entry.version}: ${browserPasses}/${journeyEntries.length} journeys passed · ${entry.console.length} console errors · ${entry.pageErrors.length} uncaught exceptions`);
  for (const [name, journey] of journeyEntries) {
    if (journey.status === 'fail') console.log(`  FAIL ${name}: ${clip(journey.detail, 200)}`);
  }
}
console.log(`\n${passes} passed, ${failures} failed · report: ${join(OUT, 'report.json')}`);

process.exitCode = failures ? 1 : 0;
// Pending Playwright calls on a wedged frame can keep the event loop alive.
setTimeout(() => process.exit(failures ? 1 : 0), 3000).unref();

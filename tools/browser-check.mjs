#!/usr/bin/env node
// Cross-browser verification for the Aether 6.0 hosted shell.
// Runs Chromium, Firefox and WebKit with Playwright against an in-process server.
// Checks rendering, console errors, mobile overflow, 200% text, reduced motion,
// WCAG A/AA axe rules, and (Chromium) a real passkey ceremony with a virtual authenticator.
//
//   node tools/browser-check.mjs [--engines chromium,firefox,webkit]
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { chromium, firefox, webkit } from 'playwright';
import { loadConfig } from '../server/config.js';
import { startAether } from '../server.js';

const require = createRequire(import.meta.url);
const root = resolve(import.meta.dirname, '..');
const enginesArg = process.argv.find(argument => argument.startsWith('--engines='));
const requested = enginesArg ? enginesArg.split('=')[1].split(',') : ['chromium', 'firefox', 'webkit'];
const engines = { chromium, firefox, webkit };
const axeSource = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const userdata = mkdtempSync(join(tmpdir(), 'aether-browser-check-'));
const evidence = join(root, '.aether-6.0');
mkdirSync(evidence, { recursive: true });

const config = loadConfig({ NODE_ENV: 'development', AETHER_DEPLOYMENT: 'hosted', USERS_DIR: userdata, PORT: '0' });
const started = await startAether({ config });
const base = `http://localhost:${started.server.address().port}`;
const report = { base, generatedAt: new Date().toISOString(), engines: {}, passkey: null, ok: true };

function check(report, condition, message) {
  if (!condition) { report.failures.push(message); report.ok = false; }
}

const password = 'correct horse battery staple';

async function register(page, email) {
  await page.goto(`${base}/#auth?mode=register`);
  await page.fill('#registerEmail', email);
  await page.fill('#registerPassword', password);
  await page.fill('#registerConfirm', password);
  await page.click('form[data-auth-form="register"] button[type="submit"]');
  await page.waitForSelector('[data-action="continue-after-codes"]', { timeout: 15000 });
  await page.click('[data-action="continue-after-codes"]');
  await page.waitForSelector('.hero-title', { timeout: 15000 });
}

async function overflow(page) {
  return page.evaluate(() => {
    const width = window.innerWidth;
    const offenders = [];
    for (const element of document.querySelectorAll('body *')) {
      const rect = element.getBoundingClientRect();
      if (rect.width > 0 && rect.right > width + 1) {
        offenders.push(`${element.tagName.toLowerCase()}.${[...element.classList].slice(0, 2).join('.')} right=${Math.round(rect.right)}`);
        if (offenders.length >= 6) break;
      }
    }
    return { scrollWidth: document.documentElement.scrollWidth, innerWidth: width, overflow: document.documentElement.scrollWidth > width + 1, offenders };
  });
}

for (const name of requested) {
  if (!engines[name]) continue;
  const engineReport = { failures: [], consoleErrors: [], axe: {}, overflow: {}, ok: true };
  const browser = await engines[name].launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  page.on('pageerror', error => engineReport.consoleErrors.push(`pageerror: ${error.message}`));
  page.on('console', message => { if (message.type() === 'error') engineReport.consoleErrors.push(`console: ${message.text().slice(0, 300)}`); });
  try {
    await register(page, `${name}-${Date.now()}@example.test`);
    check(engineReport, await page.locator('.primary-nav a').count() === 3, 'primary navigation has three links');

    // Accessibility tree (what a screen reader consumes): landmarks, names and roles.
    const aria = await page.locator('body').ariaSnapshot();
    engineReport.aria = aria.slice(0, 1200);
    for (const expected of [/banner/, /navigation "Primary"/, /main/, /button "Search games"/, /button "Account menu/]) {
      check(engineReport, expected.test(aria), `accessibility tree exposes ${expected}`);
    }
    await page.keyboard.press('/');
    const dialog = await page.locator('#searchDialog').ariaSnapshot();
    check(engineReport, /dialog/.test(dialog) && /combobox "Search games"/.test(dialog), 'search dialog is exposed as a dialog with a labelled combobox');
    await page.keyboard.press('Escape');
    await page.goto(`${base}/#games`);
    await page.waitForSelector('.game-card');
    const cards = await page.locator('.game-card').count();
    check(engineReport, cards > 20, `games grid renders cards (${cards})`);

    // Mobile widths.
    for (const [width, height] of [[390, 844], [360, 800], [320, 800]]) {
      await page.setViewportSize({ width, height });
      for (const route of ['home', 'games', 'profile', 'settings']) {
        await page.goto(`${base}/#${route}`);
        await page.waitForTimeout(120);
        const result = await overflow(page);
        engineReport.overflow[`${route}@${width}`] = result;
        check(engineReport, !result.overflow, `${route} has no horizontal overflow at ${width}px`);
      }
    }
    await page.setViewportSize({ width: 1280, height: 800 });

    // 200% text size.
    await page.goto(`${base}/#home`);
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    await page.waitForTimeout(120);
    check(engineReport, !(await overflow(page)).overflow, 'Home reflows at 200% text size');
    await page.evaluate(() => { document.documentElement.style.fontSize = ''; });

    // Reduced motion (same session via storage state).
    const storageState = await context.storageState();
    const reducedContext = await browser.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce', storageState });
    const reduced = await reducedContext.newPage();
    const reducedErrors = [];
    reduced.on('pageerror', error => reducedErrors.push(error.message));
    await reduced.goto(`${base}/#home`);
    await reduced.waitForSelector('.hero-title');
    const motion = await reduced.evaluate(() => ({ dataset: document.documentElement.dataset.motion, orbit: getComputedStyle(document.querySelector('.orbit-spin')).animationName }));
    engineReport.reducedMotion = motion;
    check(engineReport, motion.dataset === 'reduced', 'reduced-motion preference is applied');
    await reducedContext.close();

    // axe accessibility scan (same session).
    const scanContext = await browser.newContext({ viewport: { width: 1280, height: 800 }, storageState, reducedMotion: 'reduce' });
    await scanContext.addInitScript({ content: axeSource });
    const scan = await scanContext.newPage();
    await scan.goto(`${base}/#home`);
    await scan.waitForSelector('.hero-title');
    for (const route of ['home', 'games', 'auth', 'settings', 'tools', 'tools/soundboard']) {
      await scan.goto(`${base}/#${route}`);
      await scan.waitForTimeout(250);
      const result = await scan.evaluate(async () => {
        const outcome = await window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] } });
        return outcome.violations.map(violation => ({ id: violation.id, impact: violation.impact, nodes: violation.nodes.length, help: violation.help, targets: violation.nodes.slice(0, 6).map(node => ({ target: node.target.join(' '), summary: (node.failureSummary || '').slice(0, 220) })) }));
      });
      engineReport.axe[route] = result;
      for (const violation of result) {
        if (['critical', 'serious'].includes(violation.impact)) check(engineReport, false, `axe ${violation.impact}: ${violation.id} (${violation.nodes} nodes) on ${route}`);
      }
    }
    await scanContext.close();

    // Soundboard utility: Tools card, bundled audio playback, filters and Stop All.
    const audioRequests = [];
    page.on('request', request => { if (request.resourceType() === 'media' || /\.wav(\?|$)/.test(request.url())) audioRequests.push(request.url()); });
    await page.goto(`${base}/#tools`);
    await page.waitForSelector('.tools-grid');
    await page.click('.tool-card[href="#tools/soundboard"]');
    await page.waitForSelector('.soundboard-page');
    const audioSupported = await page.evaluate(() => Boolean(window.AudioContext || window.webkitAudioContext));
    engineReport.soundboard = { audioSupported };
    if (audioSupported) {
      await page.click('[data-sound="squeaky-fart"]');
      await page.click('[data-sound="boing"]');
      await page.waitForTimeout(600);
      const recents = await page.locator('[data-sound-recents]').innerText();
      check(engineReport, recents.includes('Squeaky Fart') && recents.includes('Boing'), 'soundboard records recent sounds');
      await page.fill('#memeSearch', 'fart');
      await page.waitForTimeout(200);
      const memePads = await page.locator('[data-meme-grid] .sound-pad').count();
      check(engineReport, memePads > 0, `licensed meme pack is searchable (${memePads} pads)`);
      await page.click('[data-meme-grid] .sound-pad >> nth=0');
      await page.waitForTimeout(600);
      await page.click('[data-filter="Farts"]');
      const visibleSections = await page.locator('[data-sound-section]:not([hidden])').count();
      check(engineReport, visibleSections === 1, 'sound category filter narrows to one section');
      await page.click('[data-action="stop-sounds"]');
      check(engineReport, audioRequests.length > 0 && audioRequests.every(url => url.startsWith(`${base}/sounds/`) || url.startsWith(`${base}/api/sounds/`)), `all audio requests are local (${audioRequests.length})`);
    } else {
      // Playwright's WebKit build on Windows exposes no Web Audio; record it as unsupported.
      check(engineReport, (await page.locator('.form-error').count()) === 1, 'unsupported audio is explained in the UI');
    }
  } catch (error) {
    let detail = '';
    try { detail = await page.evaluate(() => ({ hash: location.hash, text: (document.querySelector('main')?.innerText || '').slice(0, 160) })); }
    catch (inner) { detail = `evaluate failed: ${inner.message.split('\n')[0]}`; }
    engineReport.failures.push(`exception: ${error.message.split('\n')[0]} | url=${page.url()} | closed=${page.isClosed()} | ${JSON.stringify(detail)}`);
    engineReport.ok = false;
  } finally {
    await browser.close();
  }
  report.engines[name] = engineReport;
  if (!engineReport.ok) report.ok = false;
}

// Passkey ceremony in Chromium with a CDP virtual authenticator.
if (requested.includes('chromium')) {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('WebAuthn.enable');
  const { authenticatorId } = await cdp.send('WebAuthn.addVirtualAuthenticator', {
    options: { protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true },
  });
  const result = { registered: false, signedOut: false, signedInWithPasskey: false, failures: [] };
  try {
    await register(page, `passkey-${Date.now()}@example.test`);
    await page.goto(`${base}/#settings`);
    await page.waitForSelector('#sessionList');
    await page.click('[data-action="add-passkey"]');
    await page.waitForFunction(() => document.body.innerText.includes('Passkey added'), null, { timeout: 15000 }).catch(() => {});
    result.registered = (await page.evaluate(async () => (await fetch('/api/auth/status')).json())).account?.passkeyCount > 0;

    // Sign out and sign back in with the passkey.
    await page.evaluate(async () => {
      const status = await (await fetch('/api/auth/status')).json();
      await fetch('/api/auth/logout', { method: 'POST', headers: { 'x-aether-request': '1', 'x-aether-csrf': status.csrf } });
    });
    result.signedOut = true;
    await page.goto(`${base}/#auth`);
    await page.click('[data-action="passkey-signin"]');
    await page.waitForSelector('.hero-title', { timeout: 20000 });
    result.signedInWithPasskey = true;
  } catch (error) {
    result.failures.push(error.message);
  } finally {
    await cdp.send('WebAuthn.removeVirtualAuthenticator', { authenticatorId }).catch(() => {});
    await browser.close();
  }
  if (!(result.registered && result.signedInWithPasskey)) report.ok = false;
  report.passkey = result;
}

await started.close();
rmSync(userdata, { recursive: true, force: true });
writeFileSync(join(evidence, 'browser-report.json'), JSON.stringify(report, null, 2));

for (const [name, engine] of Object.entries(report.engines)) {
  const violations = Object.values(engine.axe).flat();
  console.log(`${name}: ${engine.ok ? 'PASS' : 'FAIL'} | console errors ${engine.consoleErrors.length} | axe violations ${violations.length} | overflow issues ${Object.values(engine.overflow).filter(entry => entry.overflow).length}`);
  for (const failure of engine.failures.slice(0, 8)) console.log(`  - ${failure}`);
}
if (report.passkey) console.log(`passkey: ${report.passkey.registered && report.passkey.signedInWithPasskey ? 'PASS' : 'FAIL'} ${JSON.stringify({ registered: report.passkey.registered, signedInWithPasskey: report.passkey.signedInWithPasskey, failures: report.passkey.failures })}`);
console.log(`overall: ${report.ok ? 'PASS' : 'FAIL'} (report: .aether-6.0/browser-report.json)`);
process.exit(report.ok ? 0 : 1);

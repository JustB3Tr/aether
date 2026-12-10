#!/usr/bin/env node
// Catalog checks in the local browser using Playwright Chromium. For each game it
// launches the authorized route, inspects the real frame document (frames are
// inspected through Playwright, not through contentDocument), attempts real input,
// and records whether the game state changed. Unverified stays unverified.
//
//   node tools/game-check.mjs [gameId ...]
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { loadConfig } from '../server/config.js';
import { startAether } from '../server.js';

const root = resolve(import.meta.dirname, '..');
const observationsPath = join(root, 'docs', 'aether-6.0', 'matrix-observations.json');
let games = process.argv.slice(2).filter(argument => !argument.startsWith('--'));
// --next N picks the next N launchable catalog entries that have no observation yet,
// so coverage can be extended systematically rather than cherry-picked.
const nextIndex = process.argv.indexOf('--next');
if (nextIndex >= 0) {
  const count = Math.max(1, Number(process.argv[nextIndex + 1]) || 16);
  const sampled = new Set(existsSync(observationsPath) ? Object.keys(JSON.parse(readFileSync(observationsPath, 'utf8'))).map(key => key.split('|')[0]) : []);
  const catalog = JSON.parse(readFileSync(join(root, 'data', 'games.json'), 'utf8'));
  games = (catalog.games || []).filter(entry => !entry.local && !sampled.has(entry.id)).map(entry => entry.id).slice(0, count);
}
const gameList = games.length ? games : ['2048', 'tic-tac-toe', '13-steps-to-escape', 'slope', 'cookie-clicker', 'wordle', 'a-dark-room', 'hexgl'];
const userdata = mkdtempSync(join(tmpdir(), 'aether-game-check-'));
mkdirSync(join(root, '.aether-6.0', 'shots'), { recursive: true });
const started = await startAether({ config: loadConfig({ NODE_ENV: 'development', AETHER_DEPLOYMENT: 'local', USERS_DIR: userdata, PORT: '0' }) });
const base = `http://localhost:${started.server.address().port}`;
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await context.newPage();
const observations = {};
const log = (...args) => console.log(new Date().toISOString(), ...args);

// Saved after every game so a stuck or interrupted batch keeps its finished rows.
function saveObservations() {
  const existing = existsSync(observationsPath) ? JSON.parse(readFileSync(observationsPath, 'utf8')) : {};
  for (const [id, observation] of Object.entries(observations)) {
    if (!observation.method) continue;
    existing[`${id}|${observation.method}|Desktop|local`] = {
      date: observation.date,
      load_outcome: observation.load_outcome,
      time_to_playable_s: observation.time_to_playable_s ?? null,
      input_verified: observation.input_verified || 'no',
      save_behavior: 'third-party storage; not checked',
      evidence_path: observation.evidence_path,
      failure_reason: observation.failure_reason || '',
      disposition: observation.disposition,
    };
  }
  writeFileSync(observationsPath, JSON.stringify(existing, null, 2) + '\n');
}
let consoleErrors = [];
page.on('console', message => { if (message.type() === 'error') consoleErrors.push(`${message.location().url?.slice(0, 100)} :: ${message.text().slice(0, 160)}`); });
page.on('pageerror', error => consoleErrors.push(`pageerror :: ${error.message.slice(0, 160)}`));

const snapshot = frame => Promise.race([
  frame.evaluate(() => ({
    title: document.title,
    text: (document.body?.innerText || '').slice(0, 600),
    canvases: document.querySelectorAll('canvas').length,
    controls: document.querySelectorAll('button, a, input').length,
    ready: document.readyState,
  })),
  // A blocked game frame can never answer evaluate; do not let it hang the batch.
  new Promise((_, reject) => setTimeout(() => reject(new Error('Frame did not answer within 10s')), 10000)),
]);

try {
  log('registering');
  await page.goto(`${base}/#auth?mode=register`);
  await page.fill('#registerEmail', `game-${Date.now()}@example.test`);
  await page.fill('#registerPassword', 'correct horse battery staple');
  await page.fill('#registerConfirm', 'correct horse battery staple');
  await page.click('form[data-auth-form="register"] button[type="submit"]');
  await page.waitForSelector('[data-action="continue-after-codes"]');
  await page.click('[data-action="continue-after-codes"]');
  await page.waitForSelector('.hero-title');

  for (const id of gameList) {
    log('game', id, 'starting');
    consoleErrors = [];
    const launchedAt = Date.now();
    const observation = { id, date: new Date().toISOString().slice(0, 10), method: null, load_outcome: 'not-launched', disposition: 'unverified', evidence_path: '' };
    try {
      await page.goto(`${base}/#play/${encodeURIComponent(id)}`);
      await page.waitForTimeout(400);
      const start = page.locator('[data-action="start-proxy"]');
      const direct = page.locator('iframe#playerFrame');
      if (await start.count()) { observation.method = 'proxy'; await start.click(); }
      else if (await direct.count()) { observation.method = 'direct-embed'; }
      else { observation.load_outcome = 'no-launch'; observation.failure_reason = 'No authorized launch method in local mode'; }

      if (observation.method) {
        const deadline = Date.now() + 30000;
        let frame = null;
        let info = null;
        while (Date.now() < deadline) {
          const frames = page.frames();
          frame = frames.find(candidate => candidate.name() === 'targetFrame') ||
            frames.find(candidate => !candidate.url().startsWith(base) && /^https?:/.test(candidate.url()) && candidate !== page.mainFrame());
          if (frame && !/^(about:blank|chrome-error)/.test(frame.url())) {
            try { info = await snapshot(frame); } catch { info = null; }
            if (info?.ready === 'complete') break;
          }
          await page.waitForTimeout(600);
        }
        observation.frame_url = frame?.url()?.slice(0, 120) || null;
        if (!frame || !info || /^(about:blank|chrome-error)/.test(frame.url())) {
          observation.load_outcome = 'no-document';
          observation.failure_reason = frame ? `Frame ended at ${frame.url().slice(0, 80)}` : 'No game frame appeared';
        } else {
          observation.page_title = info.title;
          observation.render = { textLength: info.text.length, canvases: info.canvases, controls: info.controls };
          observation.text_sample = info.text.slice(0, 160).replace(/\s+/g, ' ');
          observation.load_outcome = info.canvases ? 'canvas-rendered' : info.text.length ? 'dom-rendered' : 'empty-document';

          const challenge = /just a moment|attention required|checking your browser|cloudflare/i.test(info.title);
          const errorPage = /^(error|404|403|500|not found)$/i.test(info.title.trim());
          if (challenge || errorPage) {
            observation.load_outcome = challenge ? 'challenge-page' : 'error-page';
            observation.disposition = challenge ? 'blocked-by-challenge' : 'blocked-by-error-page';
            observation.failure_reason = challenge
              ? 'Cloudflare or bot interstitial. Aether does not attempt to solve CAPTCHAs.'
              : `Upstream returned an error document (title "${info.title}").`;
            observation.input_verified = 'no';
          } else {

          // Real input: focus the game, press keys, click a start control if present.
          await frame.locator('body').click({ position: { x: 12, y: 12 }, timeout: 4000 }).catch(() => {});
          const before = await snapshot(frame);
          const startButton = frame.getByRole('button', { name: /start|play|new game/i }).first();
          if (await startButton.count().catch(() => 0)) await startButton.click({ timeout: 3000 }).catch(() => {});
          for (const key of ['ArrowLeft', 'ArrowRight', 'Space']) await page.keyboard.press(key).catch(() => {});
          await page.waitForTimeout(900);
          const after = await snapshot(frame);
          observation.input = {
            attempted: 'click body, start control if present, ArrowLeft/ArrowRight/Space',
            text_changed: before.text !== after.text,
            controls_changed: before.controls !== after.controls,
          };
          observation.input_verified = observation.input.text_changed || observation.input.controls_changed ? 'yes' : 'no';
          observation.time_to_playable_s = observation.input_verified === 'yes' ? Number(((Date.now() - launchedAt) / 1000).toFixed(1)) : null;
          observation.disposition = observation.input_verified === 'yes' ? 'observed-input-change' : 'loaded-input-unverified';
          }
        }
      }
      await page.screenshot({ path: join(root, '.aether-6.0', 'shots', `game-${id}.png`) }).catch(() => {});
      observation.evidence_path = `.aether-6.0/shots/game-${id}.png`;
      observation.console_errors = consoleErrors.slice(0, 5);
    } catch (error) {
      observation.load_outcome = 'error';
      observation.failure_reason = error.message.split('\n')[0];
    }
    observations[id] = observation;
    saveObservations();
    log('game', id, 'done', JSON.stringify({ method: observation.method, load_outcome: observation.load_outcome, disposition: observation.disposition, input_verified: observation.input_verified, title: observation.page_title, reason: observation.failure_reason }));
  }
} finally {
  log('closing');
  await browser.close();
  await started.close();
  rmSync(userdata, { recursive: true, force: true });
  log('closed');
}

saveObservations();
console.log(`Observations saved to ${observationsPath}`);
process.exit(0);

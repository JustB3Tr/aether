#!/usr/bin/env node
// Deeper catalog checks in the local proxy browser using Playwright Chromium.
// For each game it launches through Ultraviolet, inspects the proxied document,
// attempts one real input, and records whether the game state changed.
//
//   node tools/game-check.mjs [gameId ...]
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';
import { loadConfig } from '../server/config.js';
import { startAether } from '../server.js';

const root = resolve(import.meta.dirname, '..');
const games = process.argv.slice(2).filter(argument => !argument.startsWith('--'));
const gameList = games.length ? games : ['2048', 'tic-tac-toe', '13-steps-to-escape', 'slope'];
const userdata = mkdtempSync(join(tmpdir(), 'aether-game-check-'));
const started = await startAether({ config: loadConfig({ NODE_ENV: 'development', AETHER_DEPLOYMENT: 'local', USERS_DIR: userdata, PORT: '0' }) });
const base = `http://localhost:${started.server.address().port}`;
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
const page = await context.newPage();
const observations = {};
const log = (...args) => { console.log(new Date().toISOString(), ...args); };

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
    const observation = { id, date: new Date().toISOString().slice(0, 10), load_outcome: 'not-launched', evidence_path: '', disposition: 'unverified' };
    try {
      await page.goto(`${base}/#play/${encodeURIComponent(id)}`);
      await page.waitForTimeout(400);
      const start = page.locator('[data-action="start-proxy"]');
      if (!await start.count()) {
        observation.load_outcome = 'no-proxy-launch';
        observation.failure_reason = 'Entry is not proxy-launchable in local mode';
      } else {
        await start.click();
        await page.waitForSelector('#playerFrame');
        // Wait until the viewer reports the document or 30 s pass.
        const deadline = Date.now() + 30000;
        let frameInfo = null;
        while (Date.now() < deadline) {
          frameInfo = await page.evaluate(() => {
            const outer = document.querySelector('#playerFrame')?.contentDocument;
            const target = outer?.querySelector('#targetFrame');
            const status = outer?.querySelector('#status');
            if (!target?.src) return null;
            try {
              const doc = target.contentDocument;
              return { src: target.src, ready: doc?.readyState, title: doc?.title || '', text: (doc?.body?.innerText || '').slice(0, 400), canvases: doc?.querySelectorAll('canvas').length || 0, statusHidden: Boolean(status?.hidden) };
            } catch (error) {
              return { src: target.src, blocked: error.message.slice(0, 120) };
            }
          });
          if (frameInfo && (frameInfo.ready === 'complete' || frameInfo.blocked)) break;
          await page.waitForTimeout(700);
        }
        observation.frame = frameInfo ? { src: frameInfo.src?.slice(0, 100), ready: frameInfo.ready, title: frameInfo.title, canvases: frameInfo.canvases, blocked: frameInfo.blocked } : null;
        if (!frameInfo) { observation.load_outcome = 'no-frame'; observation.failure_reason = 'Proxy viewer never received a document'; }
        else if (frameInfo.blocked) { observation.load_outcome = 'loaded-cross-origin'; observation.failure_reason = `Cannot inspect: ${frameInfo.blocked}`; }
        else if (!frameInfo.text && !frameInfo.canvases) { observation.load_outcome = 'empty-document'; observation.failure_reason = 'Document loaded but rendered no text or canvas'; }
        else {
          const before = `${frameInfo.text}|${frameInfo.canvases}`;
          // Real input: focus the game frame, click its center, press a key.
          await page.evaluate(() => document.querySelector('#playerFrame')?.contentDocument?.querySelector('#targetFrame')?.contentWindow?.focus());
          const box = await page.locator('#playerFrame').boundingBox();
          if (box) await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
          await page.keyboard.press('ArrowLeft');
          await page.keyboard.press('ArrowRight');
          await page.waitForTimeout(800);
          const after = await page.evaluate(() => {
            const outer = document.querySelector('#playerFrame')?.contentDocument;
            const target = outer?.querySelector('#targetFrame');
            try { const doc = target?.contentDocument; return `${(doc?.body?.innerText || '').slice(0, 400)}|${doc?.querySelectorAll('canvas').length || 0}`; } catch { return 'blocked'; }
          });
          observation.input = { attempted: 'click center + ArrowLeft/ArrowRight', state_changed: after !== before };
          observation.text_sample = frameInfo.text.slice(0, 160).replace(/\s+/g, ' ');
          observation.load_outcome = frameInfo.canvases ? 'canvas-rendered' : 'dom-rendered';
          observation.disposition = after !== before ? 'observed-input-change' : 'loaded-input-unverified';
        }
      }
      await page.screenshot({ path: join(root, '.aether-6.0', 'shots', `game-${id}.png`) }).catch(() => {});
      observation.evidence_path = `.aether-6.0/shots/game-${id}.png`;
    } catch (error) {
      observation.load_outcome = 'error';
      observation.failure_reason = error.message.split('\n')[0];
    }
    observations[id] = observation;
    log('game', id, 'done', JSON.stringify({ load_outcome: observation.load_outcome, disposition: observation.disposition, input: observation.input, title: observation.frame?.title, reason: observation.failure_reason }));
  }
} finally {
  log('closing');
  await browser.close();
  await started.close();
  rmSync(userdata, { recursive: true, force: true });
  log('closed');
}

const path = join(root, 'docs', 'aether-6.0', 'matrix-observations.json');
const existing = existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {};
for (const [id, observation] of Object.entries(observations)) {
  if (!observation.frame) continue;
  existing[`${id}|proxy|Desktop|local`] = {
    date: observation.date,
    load_outcome: observation.load_outcome,
    time_to_playable_s: null,
    input_verified: observation.input?.state_changed ? 'yes (state changed)' : 'no',
    save_behavior: 'third-party storage; not checked',
    evidence_path: observation.evidence_path,
    failure_reason: observation.failure_reason || '',
    disposition: observation.disposition,
  };
}
writeFileSync(path, JSON.stringify(existing, null, 2) + '\n');
console.log(`Observations saved to ${path}`);

process.exit(0);
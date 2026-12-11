#!/usr/bin/env node
// Exercise the three viewer engines and both Scramjet transports with an actual
// game on a throwaway, authenticated Aether instance. Requires Playwright Chromium.
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { startAether } from '../server.js';
import { loadConfig } from '../server/config.js';

const email = 'smoke@example.test';
const password = 'Local-only browser smoke check';
// The original game's old GitHub Pages address now redirects to a site with a
// different UI and ad dependencies. This open-source edition serves the tile game.
const target = 'https://ovolve.github.io/2048-AI/';
const dir = await mkdtemp(join(tmpdir(), 'aether-proxy-smoke-'));
let app;
let browser;
try {
  const config = loadConfig({ AETHER_DEPLOYMENT: 'hosted', AETHER_ADMIN_EMAIL: email, USERS_DIR: dir });
  app = await startAether({ config, port: 0, host: '127.0.0.1' });
  const base = `http://127.0.0.1:${app.server.address().port}`;
  browser = await chromium.launch();
  const seed = await browser.newContext();
  const denied = await seed.request.get(`${base}/proxy-viewer`);
  assert.equal(denied.status(), 401, 'anonymous viewer is denied');
  const registered = await seed.request.post(`${base}/api/auth/register`, {
    data: { email, password }, headers: { origin: base, 'x-aether-request': '1' },
  });
  assert.equal(registered.status(), 201, 'test account created');
  const bare = await seed.request.get(`${base}/bare/v3/`, {
    headers: { 'x-bare-url': target, 'x-bare-headers': JSON.stringify({ Host: new URL(target).host }) }, timeout: 12_000,
  });
  assert.equal(bare.status(), 200, 'Bare transport returned a response');
  assert.equal(bare.headers()['x-bare-status'], '200', 'the destination returned HTTP 200');
  assert.match(await bare.text(), /<title>2048<\/title>/i);
  console.log('PASS Bare v3: fetched the upstream game document');
  const storageState = await seed.storageState();
  await seed.close();

  for (const [engine, transport] of [['uv', ''], ['scramjet', 'libcurl'], ['scramjet', 'epoxy'], ['rammer', '']]) {
    const context = await browser.newContext({ storageState });
    const page = await context.newPage();
    const label = transport ? `${engine} + ${transport}` : engine;
    try {
      const query = new URLSearchParams({ engine, url: target });
      if (transport) query.set('transport', transport);
      const viewer = await page.goto(`${base}/proxy-viewer?${query}`, { waitUntil: 'domcontentloaded' });
      assert.equal(viewer?.status(), 200);
      const frame = page.frameLocator('#targetFrame');
      const tiles = frame.locator('.tile-container > .tile');
      await tiles.nth(1).waitFor({ timeout: 30_000, state: 'attached' });
      const before = await tiles.evaluateAll(list => list.map(tile => tile.className).sort().join(','));
      await frame.locator('.heading h1').click();
      let moved = false;
      for (const key of ['ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp']) {
        await page.keyboard.press(key);
        const after = await tiles.evaluateAll(list => list.map(tile => tile.className).sort().join(','));
        if (after !== before) { moved = true; break; }
      }
      assert.ok(moved, 'the game responds to arrow keys');
      console.log(`PASS ${label}: 2048 loaded and moved`);
    } catch (error) {
      process.exitCode = 1;
      console.error(`FAIL ${label}: ${error.message}`);
      console.error('Viewer status:', await page.locator('#statusDetail').textContent({ timeout: 1000 }).catch(() => '(unavailable)'));
      console.error('Target frame:', page.frames()[1]?.url().slice(0, 200));
    } finally {
      await context.close();
    }
  }
} catch (error) {
  console.error(`Smoke setup/transport failed: ${error.message}`);
  process.exitCode = 1;
} finally {
  await browser?.close();
  await app?.aether.audit.flush();
  await app?.aether.accounts.persistSessions(true);
  await app?.close();
  await rm(dir, { recursive: true, force: true });
}
// Some optional transports keep maintenance timers running after the HTTP and
// browser sockets have closed; the standalone smoke command owns this process.
process.exit(process.exitCode || 0);

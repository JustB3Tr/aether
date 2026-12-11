#!/usr/bin/env node
// Aether 6.0 visual + accessibility audit against a running instance.
//
// For every route x viewport x theme it saves a screenshot to
// .aether-6.0/shots-6.0/<theme>/<route>-<viewport>.png and runs an axe-core
// WCAG A/AA scan. It also re-runs axe at 200% text size for the text-heavy
// routes, and does axe-only spot checks in Firefox and WebKit (desktop, dark).
// Violations are reported, not fatal: the only non-zero exit is an
// axe injection/execution failure.
//
//   node tools/visual-audit.mjs [--base=http://127.0.0.1:15101] [--themes=light,dark,oled]
//
// Credentials come from AETHER_AUDIT_EMAIL / AETHER_AUDIT_PASSWORD.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { chromium, firefox, webkit } from 'playwright';

const require = createRequire(import.meta.url);
const ROOT = resolve(import.meta.dirname, '..');
const OUT = join(ROOT, '.aether-6.0', 'shots-6.0');
const AXE_PATH = require.resolve('axe-core/axe.min.js');
const AXE_VERSION = require('axe-core/package.json').version;

const args = new Map(process.argv.slice(2).map(argument => {
  const [key, ...rest] = argument.replace(/^--/, '').split('=');
  return [key, rest.join('=') || true];
}));
const BASE = String(args.get('base') || process.env.AETHER_AUDIT_BASE || 'http://127.0.0.1:15101').replace(/\/+$/, '');
const EMAIL = process.env.AETHER_AUDIT_EMAIL || 'verify@example.test';
const PASSWORD = process.env.AETHER_AUDIT_PASSWORD || 'Aether-verify-123!';
const THEMES = String(args.get('themes') || 'light,dark,oled').split(',').map(theme => theme.trim()).filter(Boolean);

const VIEWPORTS = [
  { name: 'desktop', width: 1264, height: 755 },
  { name: 'mobile', width: 390, height: 844 },
];

const ROUTES = [
  { route: 'home', slug: 'home', ready: '.hero-title' },
  { route: 'games', slug: 'games', ready: '.game-card', timeout: 20000 },
  { route: 'play/2048', slug: 'play-2048', ready: '.launch-panel' },
  { route: 'browser', slug: 'browser', ready: '#browserView' },
  { route: 'tools', slug: 'tools', ready: '.tools-grid' },
  { route: 'tools/soundboard', slug: 'tools-soundboard', ready: '.soundboard-page' },
  { route: 'profile', slug: 'profile', ready: '.identity-row' },
  { route: 'settings', slug: 'settings', ready: '#appearanceTitle' },
  { route: 'admin', slug: 'admin', ready: '.admin-shell' },
];

// WCAG 2.0/2.1/2.2 A and AA rule tags available in axe 4.14.
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const TEXT_200_ROUTES = new Set(['home', 'games', 'settings']);
// Cross-browser spot checks: desktop, dark theme. Chromium covers the full matrix;
// WebAuthn/passkey flows and proxied iframes are Chromium-only coverage.
const CROSS_BROWSER_ROUTES = ['home', 'games', 'settings', 'tools/soundboard'];
const CROSS_BROWSER_ENGINES = [['firefox', firefox], ['webkit', webkit]];

const report = {
  generatedAt: new Date().toISOString(),
  base: BASE,
  axeVersion: AXE_VERSION,
  axeTags: AXE_TAGS,
  viewports: Object.fromEntries(VIEWPORTS.map(viewport => [viewport.name, `${viewport.width}x${viewport.height}`])),
  routes: ROUTES.map(entry => `#${entry.route}`),
  themes: {},
  browsers: {},
  notes: [],
};

let axeUnavailable = false;

async function runAxe(page) {
  return page.evaluate(async tags => {
    if (!window.axe) throw new Error('axe is not available on this page');
    const outcome = await window.axe.run(document, {
      runOnly: { type: 'tag', values: tags },
      iframes: false,
      resultTypes: ['violations'],
    });
    return outcome.violations.map(violation => ({
      id: violation.id,
      impact: violation.impact,
      help: violation.help,
      nodes: violation.nodes.length,
      targets: violation.nodes.slice(0, 6).map(node => node.target.join(' ')),
    }));
  }, AXE_TAGS);
}

async function signIn(page) {
  await page.goto(`${BASE}/#home`, { waitUntil: 'domcontentloaded' });
  const result = await page.evaluate(async ({ email, password }) => {
    const response = await fetch('/api/auth/login', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', 'x-aether-request': '1' },
      body: JSON.stringify({ email, password }),
    });
    return { status: response.status, body: await response.json().catch(() => null) };
  }, { email: EMAIL, password: PASSWORD });
  if (result.status !== 200) throw new Error(`Sign-in failed (${result.status}): ${result.body?.error || 'unknown error'}`);
  // The session cookie is set; reload so the SPA boots with the signed-in state.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.hero-title', { timeout: 15000 });
}

async function navigateHash(page, route) {
  await page.evaluate(target => { location.hash = target; }, route);
  await page.waitForFunction(() => Boolean(document.querySelector('main .view-enter')), null, { timeout: 10000 });
}

async function settle(page, entry) {
  if (entry.ready) await page.waitForSelector(entry.ready, { timeout: entry.timeout || 8000 }).catch(() => {});
  if (entry.route === 'admin') {
    await page.waitForFunction(() => {
      const content = document.querySelector('#adminContent');
      return content && !/Loading/.test(content.textContent);
    }, null, { timeout: 10000 }).catch(() => {});
  }
  await page.evaluate(() => document.fonts.ready.then(() => true)).catch(() => {});
  await page.waitForTimeout(entry.route === 'games' ? 400 : 250);
}

async function setTheme(page, theme) {
  await page.setViewportSize({ width: VIEWPORTS[0].width, height: VIEWPORTS[0].height });
  await navigateHash(page, 'settings');
  await page.waitForSelector('#appearanceTitle', { timeout: 10000 });
  await page.click(`#main [data-theme-choice="${theme}"]`);
  await page.waitForFunction(expected => document.documentElement.dataset.theme === expected, theme, { timeout: 5000 });
}

// Firefox/WebKit spot check: desktop viewport, dark theme, four text-heavy routes.
// Screenshots stay Chromium-only; this pass is axe-only.
async function runBrowserSpotCheck(engineName, launcher) {
  const result = { axe: {}, errors: [] };
  report.browsers[engineName] = result;
  let engine;
  try {
    engine = await launcher.launch({ headless: true });
  } catch (error) {
    result.errors.push(`launch failed: ${error.message.split('\n')[0]}`);
    return;
  }
  try {
    const crossContext = await engine.newContext({
      viewport: { width: VIEWPORTS[0].width, height: VIEWPORTS[0].height },
      reducedMotion: 'reduce',
    });
    await crossContext.addInitScript({ path: AXE_PATH });
    const crossPage = await crossContext.newPage();
    await signIn(crossPage);
    if (!(await crossPage.evaluate(() => typeof window.axe !== 'undefined'))) {
      axeUnavailable = true;
      throw new Error('axe-core could not be injected');
    }
    await setTheme(crossPage, 'dark');
    for (const route of CROSS_BROWSER_ROUTES) {
      try {
        await navigateHash(crossPage, route);
        await settle(crossPage, ROUTES.find(entry => entry.route === route));
        result.axe[route] = await runAxe(crossPage);
      } catch (error) {
        result.errors.push(`${route}: ${error.message.split('\n')[0]}`);
      }
    }
    await crossContext.close();
  } catch (error) {
    result.errors.push(error.message.split('\n')[0]);
  } finally {
    await engine.close().catch(() => {});
  }
}

function impactSummary(violations) {
  const counts = {};
  for (const violation of violations) {
    const impact = violation.impact || 'unknown';
    counts[impact] = (counts[impact] || 0) + violation.nodes;
  }
  return counts;
}

function formatCounts(counts) {
  return Object.entries(counts).map(([impact, nodes]) => `${impact} ${nodes}`).join(', ');
}

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({
  viewport: { width: VIEWPORTS[0].width, height: VIEWPORTS[0].height },
  reducedMotion: 'reduce',
});
await context.addInitScript({ path: AXE_PATH });
const page = await context.newPage();
page.on('pageerror', error => report.notes.push(`pageerror: ${error.message.split('\n')[0]}`));

try {
  await signIn(page);
  const axeLoaded = await page.evaluate(() => typeof window.axe !== 'undefined');
  if (!axeLoaded) {
    await page.addScriptTag({ path: AXE_PATH }).catch(() => {});
    if (!(await page.evaluate(() => typeof window.axe !== 'undefined'))) {
      axeUnavailable = true;
      throw new Error('axe-core could not be injected');
    }
  }

  for (const theme of THEMES) {
    const themeReport = { captured: false, axe: {}, text200: {}, errors: [] };
    report.themes[theme] = themeReport;
    try {
      await setTheme(page, theme);
    } catch (error) {
      themeReport.errors.push(`theme could not be set: ${error.message.split('\n')[0]}`);
      continue;
    }
    themeReport.captured = true;
    mkdirSync(join(OUT, theme), { recursive: true });

    for (const viewport of VIEWPORTS) {
      await page.setViewportSize({ width: viewport.width, height: viewport.height });
      for (const entry of ROUTES) {
        const key = `${entry.route}/${viewport.name}`;
        try {
          await navigateHash(page, entry.route);
          await settle(page, entry);
          const screenshot = join(OUT, theme, `${entry.slug}-${viewport.name}.png`);
          await page.screenshot({ path: screenshot, animations: 'disabled' });
          themeReport.axe[key] = { screenshot: `${theme}/${entry.slug}-${viewport.name}.png`, violations: await runAxe(page) };

          if (TEXT_200_ROUTES.has(entry.route)) {
            await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
            await page.waitForTimeout(200);
            themeReport.text200[key] = await runAxe(page);
            await page.evaluate(() => { document.documentElement.style.fontSize = ''; });
          }
        } catch (error) {
          themeReport.errors.push(`${key}: ${error.message.split('\n')[0]}`);
        }
      }
    }
  }
} catch (error) {
  report.notes.push(`fatal: ${error.message.split('\n')[0]}`);
} finally {
  await browser.close();
}

// Cross-browser spot checks (Firefox, WebKit). The Chromium matrix above is the
// full pass; these two runs verify the same rules in other engines.
for (const [engineName, launcher] of CROSS_BROWSER_ENGINES) {
  await runBrowserSpotCheck(engineName, launcher);
}

mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'axe-report.json'), JSON.stringify(report, null, 2));

// ---- Summary ----
let shotTotal = 0;
let violationTotal = 0;
let nodeTotal = 0;
const rules = new Map();

for (const theme of THEMES) {
  const themeReport = report.themes[theme];
  if (!themeReport || !themeReport.captured) {
    console.log(`${theme}: SKIPPED${themeReport?.errors?.length ? ` (${themeReport.errors.join('; ')})` : ''}`);
    continue;
  }
  const runs = Object.values(themeReport.axe);
  const shots = runs.filter(run => run.screenshot).length;
  shotTotal += shots;
  const violations = runs.flatMap(run => run.violations || []);
  const nodes = violations.reduce((sum, violation) => sum + violation.nodes, 0);
  violationTotal += violations.length;
  nodeTotal += nodes;
  console.log(`\n${theme}: ${shots} screenshots · ${runs.length} axe runs · ${violations.length} violations / ${nodes} nodes${violations.length ? ` (${formatCounts(impactSummary(violations))})` : ' (none)'}`);

  for (const [key, run] of Object.entries(themeReport.axe)) {
    if (!run.violations.length) continue;
    console.log(`  ${key}: ${run.violations.map(violation => `${violation.id} (${violation.impact}, ${violation.nodes} nodes)`).join(' · ')}`);
    for (const violation of run.violations) {
      const rule = rules.get(violation.id) || { impact: violation.impact, help: violation.help, nodes: 0, where: new Set() };
      rule.nodes += violation.nodes;
      rule.where.add(`${theme}/${key}`);
      rules.set(violation.id, rule);
    }
  }

  const text200 = Object.entries(themeReport.text200);
  if (text200.length) {
    const textViolations = text200.flatMap(([, violations]) => violations);
    const textNodes = textViolations.reduce((sum, violation) => sum + violation.nodes, 0);
    console.log(`  200% text: ${textViolations.length} violations / ${textNodes} nodes${textViolations.length ? ` (${formatCounts(impactSummary(textViolations))})` : ' (none)'}`);
    for (const [key, violations] of text200) {
      if (violations.length) console.log(`    ${key}: ${violations.map(violation => `${violation.id} (${violation.impact}, ${violation.nodes})`).join(' · ')}`);
    }
  }

  for (const error of themeReport.errors) console.log(`  error: ${error}`);
}

for (const [engine, result] of Object.entries(report.browsers)) {
  if (!Object.keys(result.axe).length) {
    console.log(`\n${engine}: SKIPPED${result.errors.length ? ` (${result.errors.join('; ')})` : ''}`);
    continue;
  }
  const runs = Object.entries(result.axe);
  const violations = runs.flatMap(([, list]) => list);
  const nodes = violations.reduce((sum, violation) => sum + violation.nodes, 0);
  console.log(`\n${engine} spot check (dark, desktop): ${runs.length} axe runs · ${violations.length} violations / ${nodes} nodes${violations.length ? ` (${formatCounts(impactSummary(violations))})` : ' (none)'}`);
  for (const [route, list] of runs) {
    if (!list.length) continue;
    console.log(`  ${route}: ${list.map(violation => `${violation.id} (${violation.impact}, ${violation.nodes} nodes)`).join(' · ')}`);
    for (const violation of list) {
      const rule = rules.get(violation.id) || { impact: violation.impact, help: violation.help, nodes: 0, where: new Set() };
      rule.nodes += violation.nodes;
      rule.where.add(`${engine}/${route}`);
      rules.set(violation.id, rule);
    }
  }
  for (const error of result.errors) console.log(`  error: ${error}`);
}

console.log(`\nAxe ${AXE_VERSION} · tags ${AXE_TAGS.join(', ')} · screenshots ${shotTotal} · violations ${violationTotal} / ${nodeTotal} nodes`);
if (rules.size) {
  console.log('Violations by rule:');
  for (const [id, rule] of [...rules.entries()].sort((a, b) => b[1].nodes - a[1].nodes)) {
    console.log(`  ${id} (${rule.impact}, ${rule.nodes} nodes): ${[...rule.where].join(', ')}`);
  }
}
for (const note of report.notes) console.log(`note: ${note}`);
console.log(`report: ${join(OUT, 'axe-report.json')}`);
if (axeUnavailable) {
  console.error('FAILED: axe could not be injected; audit is not trustworthy.');
  process.exit(1);
}
console.log('done (violations are reported, not fatal)');

#!/usr/bin/env node
// Aether 6.0 keyboard + semantics accessibility audit against a running instance.
//
// For every route this script:
//   1. Tabs through the page (60 stops by default) and records the role, name,
//      visibility and computed focus indicator (outline / box-shadow) of each
//      stop, flagging focusable-but-invisible elements and keyboard traps.
//   2. Checks the skip link (first Tab from page load, then activation).
//   3. Checks the account menu, the search overlay ("/") and the confirm dialog
//      for focus traps, Escape handling and focus return.
//   4. Checks heading order and landmarks (header/nav/main/footer).
//   5. Re-samples computed transition/animation durations and running
//      animations with prefers-reduced-motion: reduce emulated.
//   6. Runs axe-core (WCAG A/AA) with forced-colors: active emulated, plus a
//      normal-mode axe run as a cross-check (axe cannot see the forced palette).
//   7. Checks reflow (no horizontal scrolling) at 320 CSS px on #home, #games
//      and #settings.
//
//   node tools/a11y-keyboard.mjs [--base=http://127.0.0.1:15101]
//                                [--routes=home,games,...] [--max-stops=60]
//
// Credentials come from AETHER_AUDIT_EMAIL / AETHER_AUDIT_PASSWORD:
//   AETHER_AUDIT_EMAIL     default verify@example.test
//   AETHER_AUDIT_PASSWORD  default Aether-verify-123!
//   AETHER_AUDIT_BASE      alternative to --base (default http://127.0.0.1:15101)
//
// The full machine-readable report is written to
// .aether-6.0/a11y-keyboard-report.json. Findings are reported, not fatal: the
// only non-zero exits are a failed sign-in or an axe injection failure.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';

const require = createRequire(import.meta.url);
const ROOT = resolve(import.meta.dirname, '..');
const OUT_DIR = join(ROOT, '.aether-6.0');
const AXE_PATH = require.resolve('axe-core/axe.min.js');
const AXE_VERSION = require('axe-core/package.json').version;

const args = new Map(process.argv.slice(2).map(argument => {
  const [key, ...rest] = argument.replace(/^--/, '').split('=');
  return [key, rest.join('=') || true];
}));
const BASE = String(args.get('base') || process.env.AETHER_AUDIT_BASE || 'http://127.0.0.1:15101').replace(/\/+$/, '');
const EMAIL = process.env.AETHER_AUDIT_EMAIL || 'verify@example.test';
const PASSWORD = process.env.AETHER_AUDIT_PASSWORD || 'Aether-verify-123!';
const MAX_STOPS = Number(args.get('max-stops') || 60);
const VIEWPORT = { width: 1264, height: 755 };
const REFLOW_VIEWPORT = { width: 320, height: 640 };

const ALL_ROUTES = [
  { route: 'home', ready: '.hero-title' },
  { route: 'games', ready: '.game-card', timeout: 20000 },
  { route: 'apps', ready: '.app-grid .game-card', timeout: 20000 },
  { route: 'play/2048', ready: '.launch-panel' },
  { route: 'browser', ready: '#browserView' },
  { route: 'tools/soundboard', ready: '.soundboard-page' },
  { route: 'profile', ready: '.identity-row' },
  { route: 'settings', ready: '#appearanceTitle' },
  { route: 'admin', ready: '.admin-shell' },
];
const ROUTE_FILTER = args.get('routes')
  ? String(args.get('routes')).split(',').map(route => route.trim()).filter(Boolean)
  : null;
const ROUTES = ALL_ROUTES.filter(entry => !ROUTE_FILTER || ROUTE_FILTER.includes(entry.route));
const REFLOW_ROUTES = new Set(['home', 'games', 'apps', 'settings']);

// WCAG 2.0/2.1/2.2 A and AA rule tags available in axe 4.14.
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const SEVERITY_ORDER = ['critical', 'serious', 'moderate', 'minor', 'info'];

const report = {
  generatedAt: new Date().toISOString(),
  base: BASE,
  browser: 'chromium (headless)',
  viewport: `${VIEWPORT.width}x${VIEWPORT.height}`,
  axeVersion: AXE_VERSION,
  axeTags: AXE_TAGS,
  maxStops: MAX_STOPS,
  routes: [],
  shell: {},
  findings: [],
  notes: [],
};

const findings = [];
function addFinding(severity, route, check, detail) {
  findings.push({ severity, route: route || 'shell', check, detail });
}

function firstLine(error) {
  return String(error?.message || error).split('\n')[0];
}

function log(message) {
  console.log(message);
}

// ---------------------------------------------------------------- browser ---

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
  await page.evaluate(target => { location.hash = target; }, `#${route}`);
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

async function visit(page, entry) {
  await navigateHash(page, entry.route);
  await settle(page, entry);
}

async function resetUi(page) {
  await page.keyboard.press('Escape').catch(() => {});
  await page.evaluate(() => {
    document.querySelectorAll('dialog[open]').forEach(dialog => dialog.close());
    const menu = document.getElementById('accountMenu');
    if (menu) menu.hidden = true;
    document.getElementById('accountButton')?.setAttribute('aria-expanded', 'false');
    document.activeElement?.blur?.();
  }).catch(() => {});
}

// Retry transient Playwright failures once, as required by the audit brief.
async function withRoute(page, entry, label, action) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      await visit(page, entry);
      return await action();
    } catch (error) {
      if (attempt === 2) throw error;
      log(`  retry ${label} on #${entry.route}: ${firstLine(error)}`);
      await resetUi(page);
      await page.waitForTimeout(200);
    }
  }
}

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
      details: violation.nodes.slice(0, 6).map(node => {
        const check = node.any?.[0];
        const data = check?.data || {};
        return {
          target: node.target.join(' '),
          message: check?.message || node.failureSummary || '',
          fgColor: data.fgColor || null,
          bgColor: data.bgColor || null,
          contrastRatio: data.contrastRatio ?? null,
          expectedContrastRatio: data.expectedContrastRatio || null,
        };
      }),
    }));
  }, AXE_TAGS);
}

// ------------------------------------------------------- page-side probes ---

// Runs in the page. Kept self-contained: it is serialized by Playwright, so it
// cannot close over Node-side helpers.
function describeActive() {
  const implicitRole = el => {
    const tag = el.tagName;
    if (tag === 'A') return el.hasAttribute('href') ? 'link' : 'generic';
    if (tag === 'BUTTON') return 'button';
    if (tag === 'INPUT') {
      const type = (el.getAttribute('type') || 'text').toLowerCase();
      return ({
        checkbox: 'checkbox', radio: 'radio', range: 'slider', number: 'spinbutton',
        submit: 'button', button: 'button', reset: 'button', file: 'button',
        search: 'searchbox', email: 'textbox', tel: 'textbox', url: 'textbox', text: 'textbox',
      })[type] || 'textbox';
    }
    if (tag === 'SELECT') return 'combobox';
    if (tag === 'TEXTAREA') return 'textbox';
    if (/^H[1-6]$/.test(tag)) return 'heading';
    if (tag === 'MAIN') return 'main';
    if (tag === 'NAV') return 'navigation';
    if (tag === 'HEADER') return el.closest('main, article, aside, nav, section') ? 'group' : 'banner';
    if (tag === 'FOOTER') return el.closest('main, article, aside, nav, section') ? 'group' : 'contentinfo';
    if (tag === 'ASIDE') return 'complementary';
    if (tag === 'DIALOG') return 'dialog';
    if (tag === 'IFRAME') return 'iframe';
    if (tag === 'IMG') return el.hasAttribute('alt') ? 'img' : 'presentation';
    if (tag === 'UL' || tag === 'OL') return 'list';
    if (tag === 'LI') return 'listitem';
    if (tag === 'FORM') return 'form';
    if (tag === 'SECTION') return el.hasAttribute('aria-label') || el.hasAttribute('aria-labelledby') ? 'region' : 'generic';
    if (tag === 'P') return 'paragraph';
    if (tag === 'SVG') return 'graphics-document';
    return 'generic';
  };
  const accessibleName = el => {
    const labelledBy = el.getAttribute('aria-labelledby');
    if (labelledBy) {
      const text = labelledBy.split(/\s+/).map(id => document.getElementById(id)?.textContent || '').join(' ').replace(/\s+/g, ' ').trim();
      if (text) return text;
    }
    const ariaLabel = el.getAttribute('aria-label');
    if (ariaLabel) return ariaLabel;
    if (el.id) {
      const label = document.querySelector(`label[for="${CSS.escape(el.id)}"]`);
      if (label) return label.textContent.replace(/\s+/g, ' ').trim();
    }
    const wrappingLabel = el.closest('label');
    if (wrappingLabel) return wrappingLabel.textContent.replace(/\s+/g, ' ').trim();
    if (el.getAttribute('alt')) return el.getAttribute('alt');
    if (el.getAttribute('title')) return el.getAttribute('title');
    const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (text) return text.slice(0, 100);
    if (el.getAttribute('placeholder')) return el.getAttribute('placeholder');
    if (typeof el.value === 'string' && el.value) return el.value;
    return '';
  };
  const el = document.activeElement;
  if (!el) return { tag: 'NONE', role: 'none', name: '', isBody: true };
  if (el === document.body || el === document.documentElement) {
    return { tag: el.tagName, role: 'document', name: '', isBody: true, visible: true, hasIndicator: false };
  }
  const cs = getComputedStyle(el);
  const rect = el.getBoundingClientRect();
  const opacity = Number.parseFloat(cs.opacity);
  const visible = cs.display !== 'none' && cs.visibility !== 'hidden' && opacity > 0.01 && rect.width > 1 && rect.height > 1;
  const outlineWidth = Number.parseFloat(cs.outlineWidth) || 0;
  const outlineStyle = cs.outlineStyle;
  const hasOutline = outlineStyle !== 'none' && outlineWidth > 0;
  const boxShadow = cs.boxShadow;
  const hasShadow = Boolean(boxShadow && boxShadow !== 'none' && !/^rgba?\(0, 0, 0, 0\)/.test(boxShadow));
  // Some controls remove their own outline and style a wrapper with
  // :focus-within instead. Compare ancestors against the snapshot taken before
  // the traversal started so that counts as a (weaker) focus indicator.
  const ancestorIndicators = [];
  let ancestor = el.parentElement;
  for (let depth = 0; ancestor && depth < 3; depth++, ancestor = ancestor.parentElement) {
    const ancestorStyle = getComputedStyle(ancestor);
    const baseline = window.__a11yBaseline?.get(ancestor);
    if (!baseline) continue;
    const outlineNow = `${ancestorStyle.outlineStyle} ${ancestorStyle.outlineWidth} ${ancestorStyle.outlineColor}`;
    if (baseline.borderColor !== ancestorStyle.borderColor || baseline.boxShadow !== ancestorStyle.boxShadow || baseline.outline !== outlineNow || baseline.backgroundColor !== ancestorStyle.backgroundColor) {
      const ancestorClasses = typeof ancestor.className === 'string' ? ancestor.className.trim().split(/\s+/).filter(Boolean).slice(0, 1) : [];
      ancestorIndicators.push({
        element: ancestor.tagName.toLowerCase() + (ancestor.id ? `#${ancestor.id}` : '') + ancestorClasses.map(name => `.${name}`).join(''),
        borderColor: ancestorStyle.borderColor,
        boxShadow: ancestorStyle.boxShadow,
        backgroundColor: ancestorStyle.backgroundColor,
        outline: outlineNow,
      });
    }
  }
  const classList = typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 3) : [];
  return {
    tag: el.tagName,
    id: el.id || '',
    classes: classList,
    role: el.getAttribute('role') || implicitRole(el),
    name: accessibleName(el),
    isBody: false,
    inMain: Boolean(document.getElementById('main')?.contains(el)),
    visible,
    inViewport: rect.bottom > 0 && rect.top < window.innerHeight && rect.right > 0 && rect.left < window.innerWidth,
    rect: { x: Math.round(rect.x), y: Math.round(rect.y), width: Math.round(rect.width), height: Math.round(rect.height) },
    outline: { width: outlineWidth, style: outlineStyle, color: cs.outlineColor, offset: cs.outlineOffset },
    boxShadow,
    ancestorIndicators,
    indicatorSource: hasOutline ? 'outline' : hasShadow ? 'box-shadow' : ancestorIndicators.length ? 'ancestor' : 'none',
    hasIndicator: hasOutline || hasShadow || ancestorIndicators.length > 0,
  };
}

function collectSemantics() {
  const visible = el => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  };
  const headings = [...document.querySelectorAll('h1,h2,h3,h4,h5,h6')]
    .filter(visible)
    .map(heading => ({ level: Number(heading.tagName[1]), text: heading.textContent.replace(/\s+/g, ' ').trim().slice(0, 90) }));
  const skips = [];
  for (let index = 1; index < headings.length; index++) {
    if (headings[index].level > headings[index - 1].level + 1) skips.push({ from: headings[index - 1], to: headings[index] });
  }
  const count = selector => [...document.querySelectorAll(selector)].filter(visible).length;
  const banners = [...document.querySelectorAll('header')].filter(el => visible(el) && !el.closest('main, article, aside, nav, section')).length
    + [...document.querySelectorAll('[role="banner"]')].filter(visible).length;
  const contentinfo = [...document.querySelectorAll('footer')].filter(el => visible(el) && !el.closest('main, article, aside, nav, section')).length
    + [...document.querySelectorAll('[role="contentinfo"]')].filter(visible).length;
  return {
    h1: headings.filter(heading => heading.level === 1),
    headingCount: headings.length,
    headings,
    skips,
    landmarks: {
      banner: banners,
      navigation: count('nav, [role="navigation"]'),
      main: count('main, [role="main"]'),
      contentinfo,
      complementary: count('aside, [role="complementary"]'),
      region: count('[role="region"], section[aria-label], section[aria-labelledby]'),
      search: count('[role="search"], form[role="search"]'),
    },
  };
}

function sampleMotion() {
  const maxSeconds = value => Math.max(0, ...String(value).split(',').map(part => Number.parseFloat(part) || 0));
  const describe = el => {
    const classes = typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 2) : [];
    return el.tagName.toLowerCase() + (el.id ? `#${el.id}` : '') + classes.map(name => `.${name}`).join('');
  };
  const visible = el => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0;
  };
  const samples = [];
  for (const selector of ['body', 'header', 'main', 'nav a', 'button', 'input', 'dialog', '.hero-title', '.game-card', '.view-enter > *']) {
    const el = document.querySelector(selector);
    if (!el) continue;
    const cs = getComputedStyle(el);
    samples.push({
      selector,
      element: describe(el),
      transitionSeconds: maxSeconds(cs.transitionDuration),
      animationSeconds: maxSeconds(cs.animationDuration),
    });
  }
  const long = [];
  let scanned = 0;
  for (const el of document.querySelectorAll('*')) {
    if (scanned++ > 2500) break;
    if (!visible(el)) continue;
    const cs = getComputedStyle(el);
    const transitionSeconds = maxSeconds(cs.transitionDuration);
    const animationSeconds = maxSeconds(cs.animationDuration);
    if (Math.max(transitionSeconds, animationSeconds) > 0.1) {
      long.push({ element: describe(el), transitionSeconds, animationSeconds });
      if (long.length >= 20) break;
    }
  }
  const running = document.getAnimations()
    .filter(animation => animation.playState === 'running')
    .slice(0, 25)
    .map(animation => {
      const timing = animation.effect?.getTiming?.() || {};
      return {
        target: animation.effect?.target ? describe(animation.effect.target) : 'unknown',
        animationName: animation.animationName || null,
        transitionProperty: animation.transitionProperty || null,
        duration: typeof timing.duration === 'number' ? timing.duration : null,
        iterations: timing.iterations ?? null,
      };
    });
  return { reduced: matchMedia('(prefers-reduced-motion: reduce)').matches, samples, long, running };
}

function measureReflow() {
  const doc = document.documentElement;
  const viewport = doc.clientWidth;
  const scrollWidth = Math.max(doc.scrollWidth, document.body.scrollWidth);
  const offenders = [];
  if (scrollWidth > viewport + 1) {
    for (const el of document.querySelectorAll('*')) {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') continue;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) continue;
      if (rect.right > viewport + 1 || rect.left < -1) {
        const classes = typeof el.className === 'string' ? el.className.trim().split(/\s+/).filter(Boolean).slice(0, 2) : [];
        offenders.push({
          element: el.tagName.toLowerCase() + (el.id ? `#${el.id}` : '') + classes.map(name => `.${name}`).join(''),
          left: Math.round(rect.left),
          right: Math.round(rect.right),
          width: Math.round(rect.width),
          position: cs.position,
          text: (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60),
        });
        if (offenders.length >= 15) break;
      }
    }
  }
  return { viewport, scrollWidth, overflow: Math.max(0, scrollWidth - viewport), offenders };
}

// ------------------------------------------------------------- tab stops ---

// Snapshot pre-focus styles so focus-within styling on ancestors can be
// detected as a focus indicator for elements that style their wrapper.
async function captureFocusBaseline(page) {
  await page.evaluate(() => {
    window.__a11yBaseline = new WeakMap();
    for (const el of document.querySelectorAll('*')) {
      const cs = getComputedStyle(el);
      window.__a11yBaseline.set(el, {
        borderColor: cs.borderColor,
        boxShadow: cs.boxShadow,
        outline: `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor}`,
        backgroundColor: cs.backgroundColor,
      });
    }
  });
}

async function tabTraversal(page, maxStops) {
  const stops = [];
  await captureFocusBaseline(page);
  await page.evaluate(() => {
    // Start tabbing from the top of the document: focusing body resets the
    // sequential focus navigation starting point left over from earlier checks.
    document.activeElement?.blur?.();
    document.body.setAttribute('tabindex', '-1');
    document.body.focus({ preventScroll: true });
    document.body.removeAttribute('tabindex');
    window.scrollTo({ top: 0 });
  });
  let previousKey = null;
  let iframeStreak = 0;
  for (let index = 0; index < maxStops; index++) {
    await page.keyboard.press('Tab');
    await page.waitForTimeout(35);
    let stop = await page.evaluate(describeActive);
    if (!stop.isBody && !stop.visible) {
      // Fade-in transitions (e.g. .game-favorite opacity) can still be at
      // opacity 0 right after focus; re-sample once the transition is done.
      await page.waitForTimeout(220);
      stop = await page.evaluate(describeActive);
    }
    stop.index = index + 1;
    if (stop.isBody) {
      stop.note = 'focus left the document (body) - traversal ends';
      stops.push(stop);
      break;
    }
    const key = `${stop.tag}|${stop.id}|${stop.role}|${stop.name}|${stop.rect?.x}|${stop.rect?.y}`;
    if (key === previousKey) {
      stop.note = 'same element focused twice in a row - possible keyboard trap';
      stops.push(stop);
      break;
    }
    if (stop.tag === 'IFRAME') {
      iframeStreak += 1;
      if (iframeStreak >= 2) {
        stop.note = 'focus entered an iframe - traversal inside frames is out of scope';
        stops.push(stop);
        break;
      }
    } else {
      iframeStreak = 0;
    }
    previousKey = key;
    stops.push(stop);
  }
  const summary = {
    stops: stops.length,
    complete: stops.length < maxStops,
    missingIndicator: stops.filter(stop => !stop.isBody && !stop.hasIndicator).length,
    invisible: stops.filter(stop => !stop.isBody && !stop.visible).length,
    inMain: stops.filter(stop => stop.inMain).length,
    insideViewport: stops.filter(stop => stop.inViewport).length,
    iframeReached: stops.some(stop => stop.tag === 'IFRAME'),
    trapped: stops.some(stop => /trap/.test(stop.note || '')),
  };
  return { stops, summary };
}

// -------------------------------------------------------------- skip link ---

async function checkSkipLink(page) {
  const result = {
    activeOnLoad: null, firstTab: null, isSkipLinkFirst: false, skipLinkFocusable: false,
    activated: false, hashAfter: '', focusAfter: null, mainContentAfter: '',
    focusMovedToMain: false, mainShowsNotFound: false, notes: [],
  };
  // What actually has focus right after load, and where the first Tab goes.
  await captureFocusBaseline(page);
  result.activeOnLoad = await page.evaluate(describeActive);
  await page.keyboard.press('Tab');
  await page.waitForTimeout(100);
  result.firstTab = await page.evaluate(describeActive);
  result.isSkipLinkFirst = (result.firstTab.classes || []).includes('skip-link') || /skip to content/i.test(result.firstTab.name || '');
  if (!result.isSkipLinkFirst) {
    result.notes.push(`first Tab stop is ${result.firstTab.role} "${result.firstTab.name}", not the skip link (focus on load: ${result.activeOnLoad.tag}${result.activeOnLoad.id ? `#${result.activeOnLoad.id}` : ''})`);
  }
  // The skip link is still tested directly: it stays reachable with Shift+Tab.
  await page.evaluate(() => document.querySelector('a.skip-link')?.focus());
  const focused = await page.evaluate(describeActive);
  result.skipLinkFocusable = (focused.classes || []).includes('skip-link');
  if (!result.skipLinkFocusable) return result;
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  result.activated = true;
  result.hashAfter = await page.evaluate(() => location.hash);
  result.focusAfter = await page.evaluate(describeActive);
  const main = await page.evaluate(() => {
    const element = document.getElementById('main');
    return {
      present: Boolean(element),
      focused: document.activeElement === element,
      text: (element?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 180),
      notFound: /page not found/i.test(element?.textContent || ''),
    };
  });
  result.focusMovedToMain = main.focused;
  result.mainContentAfter = main.text;
  result.mainShowsNotFound = main.notFound;
  return result;
}

// ------------------------------------------------------------- menus etc. ---

async function checkAccountMenu(page, home) {
  const result = { opened: false, focusMovedIntoMenu: false, tabSequence: [], leftMenu: false, escapeClosed: false, focusReturned: false };
  await visit(page, home);
  await page.focus('#accountButton');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(150);
  result.opened = await page.evaluate(() => {
    const menu = document.getElementById('accountMenu');
    return Boolean(menu && !menu.hidden);
  });
  result.focusMovedIntoMenu = await page.evaluate(() => Boolean(document.getElementById('accountMenu')?.contains(document.activeElement)));
  for (let index = 0; index < 14; index++) {
    await page.keyboard.press('Tab');
    await page.waitForTimeout(30);
    const stop = await page.evaluate(describeActive);
    result.tabSequence.push({ role: stop.role, name: stop.name, inMenu: Boolean(await page.evaluate(() => document.getElementById('accountMenu')?.contains(document.activeElement))) });
    if (!result.tabSequence[result.tabSequence.length - 1].inMenu) { result.leftMenu = true; break; }
  }
  // Tabbing out dismisses the menu. Escape needs its own open menu.
  if (await page.locator('#accountMenu').isHidden()) {
    await page.locator('#accountButton').press('Enter');
  }
  await page.locator('#accountMenu a, #accountMenu button').first().focus();
  await page.keyboard.press('Escape');
  await page.waitForTimeout(120);
  result.escapeClosed = await page.evaluate(() => document.getElementById('accountMenu')?.hidden === true);
  result.focusReturned = await page.evaluate(() => document.activeElement?.id === 'accountButton');
  return result;
}

// Records where Tab goes inside a modal dialog. A stop on <body> means focus
// wrapped to the browser chrome (normal browser behaviour); landing on another
// focusable in the page would be a real escape from the modal.
async function tabInsideDialog(page, dialogId, rounds = 6) {
  const sequence = [];
  const result = { sequence, escapedToPageContent: false, browserChromeWrap: false };
  for (let index = 0; index < rounds; index++) {
    await page.keyboard.press('Tab');
    await page.waitForTimeout(30);
    const stop = await page.evaluate(id => {
      const dialog = document.getElementById(id);
      const el = document.activeElement;
      const inDialog = Boolean(dialog?.contains(el));
      const isBody = el === document.body || el === document.documentElement;
      return {
        tag: el?.tagName || 'NONE',
        id: el?.id || '',
        role: el?.getAttribute('role') || '',
        name: (el?.getAttribute('aria-label') || el?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60),
        inDialog,
        isBody,
        focusableOutside: Boolean(!inDialog && !isBody && el?.matches?.('a[href], button, input, select, textarea, [tabindex]')),
      };
    }, dialogId);
    sequence.push(stop);
    if (stop.focusableOutside) { result.escapedToPageContent = true; break; }
    if (stop.isBody) result.browserChromeWrap = true;
  }
  return result;
}

async function checkSearchOverlay(page, entry) {
  const result = { opened: false, focusInInput: false, escapedToPageContent: false, browserChromeWrap: false, tabSequence: [], escapeClosed: false, focusAfterEscape: null };
  await visit(page, entry);

  await page.evaluate(() => {
    document.activeElement?.blur?.();
    window.scrollTo({ top: 0 });
  });
  await page.keyboard.press('/');
  await page.waitForTimeout(200);
  result.opened = await page.evaluate(() => document.getElementById('searchDialog')?.open === true);
  if (!result.opened) return result;
  result.focusInInput = await page.evaluate(() => document.activeElement?.id === 'searchInput');
  const tabs = await tabInsideDialog(page, 'searchDialog');
  Object.assign(result, { escapedToPageContent: tabs.escapedToPageContent, browserChromeWrap: tabs.browserChromeWrap, tabSequence: tabs.sequence });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  result.escapeClosed = await page.evaluate(() => document.getElementById('searchDialog')?.open === false);
  result.focusAfterEscape = await page.evaluate(describeActive);
  return result;
}

async function checkConfirmDialog(page, settings) {
  const result = { triggerFound: false, opened: false, focusInside: false, escapedToPageContent: false, browserChromeWrap: false, tabSequence: [], escapeClosed: false, focusReturned: false };
  await visit(page, settings);
  const trigger = page.locator('[data-action="clear-history"]');
  result.triggerFound = await trigger.count() > 0;
  if (!result.triggerFound) return result;
  await trigger.first().focus();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(250);
  result.opened = await page.evaluate(() => document.getElementById('confirmDialog')?.open === true);
  if (!result.opened) return result;
  result.focusInside = await page.evaluate(() => Boolean(document.getElementById('confirmDialog')?.contains(document.activeElement)));
  const tabs = await tabInsideDialog(page, 'confirmDialog');
  Object.assign(result, { escapedToPageContent: tabs.escapedToPageContent, browserChromeWrap: tabs.browserChromeWrap, tabSequence: tabs.sequence });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  result.escapeClosed = await page.evaluate(() => document.getElementById('confirmDialog')?.open === false);
  result.focusReturned = await page.evaluate(() => document.activeElement?.matches('[data-action="clear-history"]') || false);
  return result;
}

// ----------------------------------------------------------------- phases ---

async function auditRoute(page, entry) {
  const routeReport = { route: entry.route, semantics: null, keyboard: null, normalAxe: null, reducedMotion: null, forcedColorsAxe: null, reflow: null, errors: [] };

  // 1 + 4: semantics and keyboard traversal under default media settings.
  // A normal-mode axe run is included as a cross-check for the forced-colors
  // pass, because axe cannot see the forced system palette.
  try {
    const combined = await withRoute(page, entry, 'keyboard', async () => {
      const semantics = await page.evaluate(collectSemantics);
      const normalAxe = await runAxe(page);
      const keyboard = await tabTraversal(page, MAX_STOPS);
      return { semantics, normalAxe, keyboard };
    });
    routeReport.semantics = combined.semantics;
    routeReport.keyboard = combined.keyboard;
    routeReport.normalAxe = combined.normalAxe;
  } catch (error) {
    routeReport.errors.push(`keyboard/semantics: ${firstLine(error)}`);
  }
  await resetUi(page);

  // 5: prefers-reduced-motion: reduce.
  try {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    routeReport.reducedMotion = await withRoute(page, entry, 'reduced-motion', () => page.evaluate(sampleMotion));
  } catch (error) {
    routeReport.errors.push(`reduced-motion: ${firstLine(error)}`);
  } finally {
    await page.emulateMedia({ reducedMotion: null }).catch(() => {});
  }

  // 6: forced-colors: active + axe.
  try {
    await page.emulateMedia({ forcedColors: 'active' });
    routeReport.forcedColorsAxe = await withRoute(page, entry, 'forced-colors', async () => ({
      forcedColors: await page.evaluate(() => matchMedia('(forced-colors: active)').matches),
      violations: await runAxe(page),
    }));
  } catch (error) {
    routeReport.errors.push(`forced-colors axe: ${firstLine(error)}`);
  } finally {
    await page.emulateMedia({ forcedColors: null }).catch(() => {});
  }

  // 7: reflow at 320 CSS px.
  if (REFLOW_ROUTES.has(entry.route)) {
    try {
      await page.setViewportSize(REFLOW_VIEWPORT);
      routeReport.reflow = await withRoute(page, entry, 'reflow', () => page.evaluate(measureReflow));
    } catch (error) {
      routeReport.errors.push(`reflow: ${firstLine(error)}`);
    } finally {
      await page.setViewportSize(VIEWPORT).catch(() => {});
    }
  }

  log(`#${entry.route}: keyboard ${routeReport.keyboard?.summary.stops ?? 0} stops` +
    ` (${routeReport.keyboard?.summary.missingIndicator ?? '?'} missing indicator, ${routeReport.keyboard?.summary.invisible ?? '?'} invisible)` +
    ` · h1 ${routeReport.semantics?.h1.length ?? '?'}` +
    ` · axe ${routeReport.normalAxe?.length ?? 'n/a'}` +
    ` · axe(forced) ${routeReport.forcedColorsAxe?.violations.length ?? 'n/a'}` +
    (routeReport.reflow ? ` · reflow ${routeReport.reflow.overflow}px overflow` : '') +
    (routeReport.errors.length ? ` · errors: ${routeReport.errors.join('; ')}` : ''));
  return routeReport;
}

// ------------------------------------------------------------------ main ---

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: VIEWPORT });
await context.addInitScript({ path: AXE_PATH });
const page = await context.newPage();
page.on('pageerror', error => report.notes.push(`pageerror: ${firstLine(error)}`));

try {
  await signIn(page);
  if (!(await page.evaluate(() => typeof window.axe !== 'undefined'))) {
    await page.addScriptTag({ path: AXE_PATH }).catch(() => {});
    if (!(await page.evaluate(() => typeof window.axe !== 'undefined'))) throw new Error('axe-core could not be injected');
  }
  const home = ROUTES.find(entry => entry.route === 'home') || ALL_ROUTES[0];

  // 3: skip link, before anything else has moved focus.
  report.shell.skipLink = await checkSkipLink(page).catch(error => ({ error: firstLine(error) }));
  await resetUi(page);
  await navigateHash(page, 'home').catch(() => {});
  await page.waitForTimeout(200);

  // 2: account menu, search overlay, confirm dialog.
  report.shell.accountMenu = await checkAccountMenu(page, home).catch(error => ({ error: firstLine(error) }));
  await resetUi(page);
  // Home has an inline combobox. The library still uses the global search dialog.
  const library = ALL_ROUTES.find(entry => entry.route === 'games');
  report.shell.searchOverlay = await checkSearchOverlay(page, library).catch(error => ({ error: firstLine(error) }));
  await resetUi(page);
  const settings = ROUTES.find(entry => entry.route === 'settings') || ALL_ROUTES.find(entry => entry.route === 'settings');
  report.shell.confirmDialog = await checkConfirmDialog(page, settings).catch(error => ({ error: firstLine(error) }));
  await resetUi(page);

  for (const entry of ROUTES) report.routes.push(await auditRoute(page, entry));
} catch (error) {
  report.notes.push(`fatal: ${firstLine(error)}`);
} finally {
  await browser.close();
}

// -------------------------------------------------------------- findings ---

const skipLink = report.shell.skipLink || {};
if (skipLink.error) {
  addFinding('moderate', 'all', 'skip link', `Skip link could not be exercised: ${skipLink.error}`);
} else {
  if (!skipLink.isSkipLinkFirst) {
    addFinding('moderate', 'all', 'skip link', `The first Tab stop from page load is ${skipLink.firstTab?.role} "${skipLink.firstTab?.name}" instead of the skip link, because ${skipLink.activeOnLoad?.tag}${skipLink.activeOnLoad?.id ? `#${skipLink.activeOnLoad.id}` : ''} receives focus on boot.`);
  }
  if (!skipLink.skipLinkFocusable) {
    addFinding('serious', 'all', 'skip link', 'The skip link is not focusable.');
  } else if (skipLink.mainShowsNotFound) {
    addFinding('critical', 'all', 'skip link', `Activating the skip link navigates to ${skipLink.hashAfter} and replaces the page with the not-found view ("${skipLink.mainContentAfter}"). Focus moves to #main but the content is destroyed.`);
  } else if (!skipLink.focusMovedToMain) {
    addFinding('serious', 'all', 'skip link', `Activating the skip link did not move focus to #main (hash ${skipLink.hashAfter}, focus ${skipLink.focusAfter?.tag}/${skipLink.focusAfter?.name}).`);
  }
}

const accountMenu = report.shell.accountMenu || {};
if (accountMenu.error) addFinding('moderate', 'all', 'account menu', `Account menu could not be exercised: ${accountMenu.error}`);
else {
  if (!accountMenu.opened) addFinding('serious', 'all', 'account menu', 'Enter on the account button did not open the menu.');
  else {
    if (!accountMenu.focusMovedIntoMenu) addFinding('moderate', 'all', 'account menu', 'Opening the account menu leaves focus on the trigger instead of moving into the menu.');
    if (!accountMenu.leftMenu) addFinding('serious', 'all', 'account menu', 'Tab from inside the account menu never leaves the menu (keyboard dead-end).');
    if (!accountMenu.escapeClosed) addFinding('serious', 'all', 'account menu', 'Escape does not close the account menu.');
    else if (!accountMenu.focusReturned) addFinding('moderate', 'all', 'account menu', 'Escape closes the account menu but does not return focus to the account button.');
  }
}

const search = report.shell.searchOverlay || {};
if (search.error) addFinding('moderate', 'all', 'search overlay', `Search overlay could not be exercised: ${search.error}`);
else {
  if (!search.opened) addFinding('serious', 'all', 'search overlay', 'Pressing "/" did not open the search dialog.');
  else {
    if (!search.focusInInput) addFinding('moderate', 'all', 'search overlay', 'The search dialog opens without moving focus to the search input.');
    if (search.escapedToPageContent) addFinding('serious', 'all', 'search overlay', 'Tab escapes the modal search dialog into page content.');
    if (!search.escapeClosed) addFinding('serious', 'all', 'search overlay', 'Escape does not close the search dialog.');
  }
}

const confirm = report.shell.confirmDialog || {};
if (confirm.error) addFinding('minor', 'settings', 'confirm dialog', `Confirm dialog could not be exercised: ${confirm.error}`);
else if (confirm.triggerFound) {
  if (!confirm.opened) addFinding('moderate', 'settings', 'confirm dialog', 'The clear-history action did not open the confirm dialog.');
  else {
    if (!confirm.focusInside) addFinding('moderate', 'settings', 'confirm dialog', 'The confirm dialog opens without moving focus inside.');
    if (confirm.escapedToPageContent) addFinding('serious', 'settings', 'confirm dialog', 'Tab escapes the modal confirm dialog into page content.');
    if (!confirm.escapeClosed) addFinding('serious', 'settings', 'confirm dialog', 'Escape does not close the confirm dialog.');
    else if (!confirm.focusReturned) addFinding('moderate', 'settings', 'confirm dialog', 'Escape closes the confirm dialog but focus does not return to the trigger.');
  }
}

const missingIndicator = new Map();
const invisible = new Map();
for (const routeReport of report.routes) {
  for (const stop of routeReport.keyboard?.stops || []) {
    if (stop.isBody) continue;
    const key = `${stop.role} "${stop.name}"`;
    if (!stop.hasIndicator) missingIndicator.set(key, [...(missingIndicator.get(key) || []), routeReport.route]);
    if (!stop.visible) invisible.set(key, [...(invisible.get(key) || []), routeReport.route]);
  }
}
for (const [element, routes] of invisible) addFinding('critical', routes[0], 'keyboard', `Focused element is invisible: ${element} (on ${[...new Set(routes)].map(route => `#${route}`).join(', ')}).`);
for (const [element, routes] of missingIndicator) addFinding('serious', routes[0], 'keyboard', `Focused element has no visible focus indicator: ${element} (on ${[...new Set(routes)].map(route => `#${route}`).join(', ')}).`);

for (const routeReport of report.routes) {
  const semantics = routeReport.semantics;
  if (!semantics) continue;
  if (semantics.h1.length === 0) addFinding('serious', routeReport.route, 'semantics', 'No h1 on the route.');
  else if (semantics.h1.length > 1) addFinding('moderate', routeReport.route, 'semantics', `${semantics.h1.length} h1 elements: ${semantics.h1.map(heading => `"${heading.text}"`).join(', ')}.`);
  for (const skip of semantics.skips) addFinding('moderate', routeReport.route, 'semantics', `Heading level skipped: h${skip.from.level} "${skip.from.text}" -> h${skip.to.level} "${skip.to.text}".`);
  if (semantics.landmarks.main !== 1) addFinding('critical', routeReport.route, 'semantics', `Expected exactly one main landmark, found ${semantics.landmarks.main}.`);
  if (semantics.landmarks.banner === 0) addFinding('moderate', routeReport.route, 'semantics', 'No banner/header landmark.');
  if (semantics.landmarks.navigation === 0) addFinding('moderate', routeReport.route, 'semantics', 'No navigation landmark.');
  if (semantics.landmarks.contentinfo === 0) addFinding('minor', routeReport.route, 'semantics', 'No contentinfo/footer landmark.');

  const motion = routeReport.reducedMotion;
  if (motion) {
    if (!motion.reduced) addFinding('moderate', routeReport.route, 'reduced motion', 'prefers-reduced-motion: reduce was not reported as matched by the page.');
    for (const sample of motion.long) {
      addFinding('serious', routeReport.route, 'reduced motion', `${sample.element} still has transition ${sample.transitionSeconds}s / animation ${sample.animationSeconds}s under reduced motion.`);
    }
    for (const animation of motion.running) {
      if ((animation.duration ?? 0) > 100) addFinding('serious', routeReport.route, 'reduced motion', `Animation still running under reduced motion: ${animation.target} ${animation.animationName || animation.transitionProperty || ''} (${animation.duration}ms).`);
    }
  }

  if (routeReport.normalAxe) {
    for (const violation of routeReport.normalAxe) {
      const severity = ({ critical: 'critical', serious: 'serious', moderate: 'moderate', minor: 'minor' })[violation.impact] || 'minor';
      addFinding(severity, routeReport.route, `axe: ${violation.id}`, `${violation.help} (${violation.nodes} node${violation.nodes === 1 ? '' : 's'}: ${violation.targets.join(' | ')}).`);
    }
  }

  if (routeReport.forcedColorsAxe) {
    for (const violation of routeReport.forcedColorsAxe.violations) {
      if (violation.id === 'color-contrast') {
        // axe resolves author colors, not the forced system palette, so its
        // contrast maths is not meaningful under forced-colors emulation.
        const sample = violation.details?.[0];
        addFinding('info', routeReport.route, 'axe/forced-colors: color-contrast', `${violation.nodes} nodes flagged, but axe evaluates author colors (e.g. ${sample?.fgColor || '?'} on ${sample?.bgColor || '?'}) instead of the forced system palette, so this is an emulation artifact, not an app defect.`);
        continue;
      }
      const severity = ({ critical: 'critical', serious: 'serious', moderate: 'moderate', minor: 'minor' })[violation.impact] || 'minor';
      addFinding(severity, routeReport.route, `axe/forced-colors: ${violation.id}`, `${violation.help} (${violation.nodes} node${violation.nodes === 1 ? '' : 's'}: ${violation.targets.join(' | ')}).`);
    }
  }

  const reflow = routeReport.reflow;
  if (reflow && reflow.overflow > 1) {
    addFinding('serious', routeReport.route, 'reflow', `Horizontal scrolling at 320px: content is ${reflow.overflow}px wider than the viewport (${reflow.scrollWidth}px vs ${reflow.viewport}px). Offenders: ${reflow.offenders.map(offender => `${offender.element} [${offender.left}..${offender.right}]`).join(', ') || 'none identified'}.`);
  }
}

report.findings = findings.sort((a, b) => SEVERITY_ORDER.indexOf(a.severity) - SEVERITY_ORDER.indexOf(b.severity));

// -------------------------------------------------------------- summary ---

mkdirSync(OUT_DIR, { recursive: true });
const reportPath = join(OUT_DIR, 'a11y-keyboard-report.json');
writeFileSync(reportPath, JSON.stringify(report, null, 2));

const counts = Object.fromEntries(SEVERITY_ORDER.map(severity => [severity, report.findings.filter(finding => finding.severity === severity).length]));
log('');
log(`Axe ${AXE_VERSION} · tags ${AXE_TAGS.join(', ')} · Chromium · ${report.routes.length} routes · max ${MAX_STOPS} tab stops`);
log(`Findings: ${SEVERITY_ORDER.filter(severity => counts[severity]).map(severity => `${counts[severity]} ${severity}`).join(', ') || 'none'}`);
for (const finding of report.findings) log(`  [${finding.severity}] #${finding.route} ${finding.check}: ${finding.detail}`);
for (const note of report.notes) log(`note: ${note}`);
log(`report: ${reportPath}`);

const fatal = report.notes.some(note => /^fatal:/.test(note));
if (fatal) process.exitCode = 1;

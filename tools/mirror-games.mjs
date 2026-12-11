#!/usr/bin/env node
// Mirror every DuckMath and CalcSolver game into aether/local/games/<id>/.
//
// For each catalog entry it crawls the game's own directory only (never escaping
// above it), pulls the entry HTML plus every relative asset it references
// (recursively through CSS/JS), and also fetches the overlay image the portal
// paints on top of the tile. Absolute third-party URLs are recorded, not
// followed. Output is resumable: finished games are skipped on a re-run.
//
//   node tools/mirror-games.mjs [--sources=DuckMath,CalcSolver] [--concurrency=4]
//                               [--max-file-mb=40] [--max-game-mb=200] [--limit=N]
//                               [--out=aether/local/games] [--restart]
import { readFileSync, writeFileSync, mkdirSync, existsSync, appendFileSync, symlinkSync, cpSync, copyFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve, posix } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

function args() {
  const o = { sources: ['DuckMath', 'CalcSolver', 'selenite', 'truffled', 'velara', 'gn-math'], concurrency: 4, maxFileMb: 80, maxGameMb: 400, limit: Infinity, out: 'aether/local/games', restart: false };
  for (const a of process.argv.slice(2)) {
    if (a.startsWith('--sources=')) o.sources = a.slice(10).split(',').map(s => s.trim()).filter(Boolean);
    else if (a.startsWith('--concurrency=')) o.concurrency = Math.max(1, Math.min(10, Number(a.slice(14)) || 4));
    else if (a.startsWith('--max-file-mb=')) o.maxFileMb = Number(a.slice(14)) || 80;
    else if (a.startsWith('--max-game-mb=')) o.maxGameMb = Number(a.slice(14)) || 400;
    else if (a.startsWith('--limit=')) o.limit = Number(a.slice(8)) || Infinity;
    else if (a.startsWith('--out=')) o.out = a.slice(6);
    else if (a.startsWith('--only=')) o.only = a.slice(7).split(',').map(s => s.trim()).filter(Boolean);
    else if (a === '--restart') o.restart = true;
  }
  return o;
}

const OPTS = args();
const OUT_ROOT = resolve(ROOT, OPTS.out);
const LOG = resolve(ROOT, '.aether-6.0', 'mirror.log');
const STATE = resolve(ROOT, '.aether-6.0', 'mirror-state.json');

const SKIP_EXT = new Set(['.map', '.unityweb.hash', '.symbols.json']);

function log(msg) {
  const line = `[${new Date().toISOString()}] ${msg}`;
  console.log(line);
  appendFileSync(LOG, `${line}\n`);
}

const safeName = s => s.replace(/[^a-zA-Z0-9._-]/g, '_');
const extOf = p => { const m = /\.[a-zA-Z0-9]{1,8}$/.exec(p); return m ? m[0].toLowerCase() : ''; };

// Resolve a reference against the page URL. Same-origin refs outside the game
// directory are still fetched and parked under _root/<path>; foreign origins are
// recorded only.
function resolveRef(baseUrl, rootPath, ref) {
  let url;
  try { url = new URL(ref, baseUrl); } catch { return null; }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
  if (url.origin !== new URL(baseUrl).origin) return { external: url.href };
  url.hash = '';
  if (url.pathname.startsWith(rootPath)) return { url };
  return { url, rel: `_root${url.pathname}` };
}

function extractRefs(body, isCss) {
  const refs = new Set();
  const push = r => { const t = r.trim(); if (t && !t.startsWith('data:') && !t.startsWith('#') && !t.startsWith('blob:') && !t.startsWith('javascript:')) refs.add(t); };
  if (isCss) {
    for (const m of body.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/gi)) push(m[1]);
    for (const m of body.matchAll(/@import\s+['"]([^'"]+)['"]/gi)) push(m[1]);
    return refs;
  }
  for (const m of body.matchAll(/<script\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)) push(m[1]);
  for (const m of body.matchAll(/<link\b[^>]*\bhref\s*=\s*["']([^"']+)["']/gi)) push(m[1]);
  for (const m of body.matchAll(/<(?:img|source|video|audio|embed|track)\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)) push(m[1]);
  for (const m of body.matchAll(/<img\b[^>]*\bsrcset\s*=\s*["']([^"']+)["']/gi)) {
    for (const part of m[1].split(',')) push(part.trim().split(/\s+/)[0]);
  }
  for (const m of body.matchAll(/<iframe\b[^>]*\bsrc\s*=\s*["']([^"']+)["']/gi)) push(m[1]);
  for (const m of body.matchAll(/["']([^"'\s]+\.(?:js|css|png|jpg|jpeg|gif|webp|svg|wav|mp3|ogg|json|wasm|unityweb|data|br|gz|glb|gltf|fbx|obj|atlas|fnt|ttf|woff2?|xml|txt))["']/gi)) push(m[1]);
  return refs;
}

async function fetchOnce(url, { method = 'GET' } = {}) {
  const res = await fetch(url, { method, headers: { 'user-agent': UA, referer: 'https://duckmath.global.ssl.fastly.net/' }, redirect: 'follow', signal: AbortSignal.timeout(45000) });
  return res;
}

async function fetchWithRetry(url, tries = 3) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetchOnce(url);
      if (res.ok || (res.status >= 400 && res.status < 500 && res.status !== 429)) return res;
      last = res;
    } catch (e) { last = e; }
    await new Promise(r => setTimeout(r, 400 * (i + 1)));
  }
  return last;
}

async function mirrorGame(entry) {
  const dir = join(OUT_ROOT, safeName(entry.id));
  const manifestPath = join(dir, 'manifest.json');
  if (!OPTS.restart && existsSync(manifestPath)) {
    const m = JSON.parse(readFileSync(manifestPath, 'utf8'));
    return { skipped: true, id: entry.id, files: m.files.length, bytes: m.bytes };
  }
  mkdirSync(dir, { recursive: true });

  const entryUrl = new URL(entry.url);
  const rootPath = entryUrl.pathname.replace(/[^/]*$/, '');
  const manifest = {
    id: entry.id, name: entry.name, category: entry.category, source: entry.source,
    sourceUrl: entry.sourceUrl, entryUrl: entry.url, rootPath,
    startedAt: new Date().toISOString(), files: [], external: [], failures: [], bytes: 0,
  };

  const seen = new Set();
  const rewrites = [];
  const queue = [{ url: entry.url, rel: entryUrl.pathname.slice(rootPath.length) || 'index.html' }];
  let total = 0;

  // Overlay image the portal paints over the tile.
  if (entry.logo) {
    try {
      const res = await fetchWithRetry(entry.logo);
      if (res && res.ok) {
        const buf = Buffer.from(await res.arrayBuffer());
        const name = `_overlay${extOf(new URL(entry.logo).pathname) || '.img'}`;
        writeFileSync(join(dir, name), buf);
        manifest.files.push({ path: name, url: entry.logo, bytes: buf.length, kind: 'overlay' });
        total += buf.length;
      } else manifest.failures.push({ url: entry.logo, status: res?.status || 'error', kind: 'overlay' });
    } catch (e) { manifest.failures.push({ url: entry.logo, error: e.message, kind: 'overlay' }); }
  }

  while (queue.length) {
    const { url, rel } = queue.shift();
    if (seen.has(url)) continue;
    seen.add(url);
    if (queue.length > 4000) break;

    let res;
    try { res = await fetchWithRetry(url); } catch (e) { manifest.failures.push({ url, error: e.message }); continue; }
    if (!res) { manifest.failures.push({ url, error: 'fetch failed' }); continue; }
    if (!res.ok) { manifest.failures.push({ url, status: res.status }); continue; }

    const type = (res.headers.get('content-type') || '').toLowerCase();
    const declared = Number(res.headers.get('content-length') || 0);
    if (declared > OPTS.maxFileMb * 1024 * 1024) { manifest.failures.push({ url, error: `too large (${declared} bytes)` }); continue; }

    const buf = Buffer.from(await res.arrayBuffer());
    if (total + buf.length > OPTS.maxGameMb * 1024 * 1024) { manifest.failures.push({ url, error: 'game size cap reached' }); break; }
    total += buf.length;

    const cleanRel = posix.normalize(rel).replace(/^\.\.\//, '');
    const dest = join(dir, ...cleanRel.split('/'));
    if (!dest.startsWith(dir)) { manifest.failures.push({ url, error: `escaped root: ${cleanRel}` }); continue; }
    mkdirSync(dirname(dest), { recursive: true });
    writeFileSync(dest, buf);
    manifest.files.push({ path: cleanRel, url, bytes: buf.length, type });

    const isHtml = /html|xml/.test(type) || extOf(cleanRel) === '.html';
    const isCss = /css/.test(type) || extOf(cleanRel) === '.css';
    const isJs = /javascript|ecmascript/.test(type) || extOf(cleanRel) === '.js';
    const isJson = /json/.test(type) || extOf(cleanRel) === '.json';
    if (!isHtml && !isCss && !isJs && !isJson) continue;

    const text = buf.toString('utf8');
    const refs = extractRefs(text, isCss);    if (isJs) {
      for (const m of text.matchAll(/["'`]([^"'`\s]+\.(?:png|jpg|jpeg|gif|webp|svg|wav|mp3|ogg|json|wasm|unityweb|data|br|gz|atlas|ttf|woff2?))["'`]/gi)) refs.add(m[1]);
    }
    if (isJson) {
      // Unity build descriptors name their payloads; pull them relative to the json.
      let parsed;
      try { parsed = JSON.parse(text); } catch { parsed = null; }
      if (parsed) {
        for (const key of ['dataUrl', 'wasmCodeUrl', 'wasmFrameworkUrl', 'asmCodeUrl', 'asmMemoryUrl', 'asmFrameworkUrl', 'codeUrl', 'frameworkUrl', 'memoryUrl']) {
          if (typeof parsed[key] === 'string') refs.add(parsed[key]);
        }
      }
      for (const m of text.matchAll(/"([^"]+\.(?:unityweb|data|wasm|mem|json|png|jpg|ogg|mp3|br|gz))"/gi)) refs.add(m[1]);
    }
    const baseForPage = new URL(url);
    for (const ref of refs) {
      const r = resolveRef(baseForPage.href, rootPath, ref);
      if (!r) continue;
      if (r.external) { if (manifest.external.length < 400) manifest.external.push(r.external); continue; }
      // Unity payloads are written as "/name.br" but the loader concatenates them
      // onto "Build", so the real file lives in Build/name.br. Fetch it there and
      // leave the reference untouched (rewriting it would double the prefix).
      if (/\.(?:br|unityweb|data|wasm|mem|loader\.js|framework\.js)$/i.test(ref)) {
        const name = ref.split('/').pop();
        // These names get rewritten by the loader in ways we cannot follow
        // ("Build" + "_root_root/x"). Try every plausible location; the server also
        // resolves by basename, so wherever it lands the game still finds it.
        const candidates = [`${rootPath}Build/${name}`, `${rootPath}${ref.replace(/^\.?\//, '')}`, `${rootPath}${name}`];
        for (const path of candidates) {
          const href = `${baseForPage.origin}${path}`;
          if (!seen.has(href)) queue.push({ url: href, rel: path.slice(rootPath.length) });
        }
        continue;
      }
      // Any other same-origin reference is rewritten to where the copy will live,
      // so a missing file 404s instead of silently hitting the app root.
      const relTarget = r.rel || r.url.pathname.slice(rootPath.length);
      if (relTarget && (ref.startsWith('/') || r.rel || /^https?:\/\//.test(ref))) rewrites.push([ref, relTarget]);
      if (seen.has(r.url.href)) continue;
      if (SKIP_EXT.has(extOf(r.url.pathname))) continue;
      const childRel = r.rel || r.url.pathname.slice(rootPath.length);
      if (!childRel || childRel.endsWith('/')) continue;
      queue.push({ url: r.url.href, rel: childRel });
    }

    if (rewrites.length && (isHtml || isCss || isJs || isJson)) {
      let out = text;
      for (const [from, to] of rewrites) if (from !== to) out = out.split(from).join(to);
      if (out !== text) {
        const buf2 = Buffer.from(out, 'utf8');
        writeFileSync(dest, buf2);
        const rec = manifest.files.find(f => f.path === cleanRel);
        if (rec) rec.bytes = buf2.length;
      }
    }
  }

  // The viewer loads /local-games/<id>/ and needs an index.html; several upstreams
  // name the entry page after an id (889.html).
  const entryRel = (() => { try { return new URL(entry.url).pathname.slice(rootPath.length); } catch { return ''; } })();
  if (entryRel && entryRel !== 'index.html') {
    const entryFile = join(dir, ...entryRel.split('/'));
    const indexPath = join(dir, 'index.html');
    if (existsSync(entryFile) && !existsSync(indexPath)) { try { copyFileSync(entryFile, indexPath); } catch { /* best effort */ } }
  }

  manifest.bytes = total;
  manifest.finishedAt = new Date().toISOString();
  // Unity builds on this host concatenate the build dir and "_root"
  // ("Build" + "_root/yandexGames.loader.js"), while the files really live in
  // Build/. Mirror any _root payload into Build/ and alias Build_root -> Build so
  // the concatenated path resolves.
  const rootMirror = join(dir, '_root');
  for (const buildDir of ['Build', 'build']) {
    const src = join(dir, buildDir);
    const alias = join(dir, `${buildDir}_root`);
    if (!existsSync(src)) continue;
    if (existsSync(rootMirror)) {
      for (const file of readdirSync(rootMirror, { withFileTypes: true })) {
        if (!file.isFile()) continue;
        const target = join(src, file.name);
        if (!existsSync(target)) { try { copyFileSync(join(rootMirror, file.name), target); } catch { /* best effort */ } }
      }
    }
    if (!existsSync(alias)) {
      try { symlinkSync(src, alias, 'junction'); }
      catch { try { cpSync(src, alias, { recursive: true }); } catch { /* best effort */ } }
    }
  }
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 1)}\n`);
  return { id: entry.id, name: entry.name, files: manifest.files.length, bytes: total, failures: manifest.failures.length };
}

// ---- main ----
const data = JSON.parse(readFileSync(join(ROOT, 'data', 'games.json'), 'utf8'));
const targets = (data.games || []).filter(g => OPTS.sources.includes(g.source) && (!OPTS.only || OPTS.only.includes(g.id))).slice(0, OPTS.limit === Infinity ? undefined : OPTS.limit);mkdirSync(OUT_ROOT, { recursive: true });
let idx = 0;
const results = [];
log(`mirror start: ${targets.length} games from ${OPTS.sources.join(',')} -> ${OUT_ROOT} (concurrency ${OPTS.concurrency})`);

async function worker(n) {
  while (idx < targets.length) {
    const entry = targets[idx++];
    const started = Date.now();
    try {
      const r = await mirrorGame(entry);
      results.push(r);
      if (!r.skipped) log(`ok   ${r.files} files ${(r.bytes / 1048576).toFixed(1)}MB ${r.failures} fails ${((Date.now() - started) / 1000).toFixed(0)}s ${entry.name}`);
    } catch (e) {
      results.push({ id: entry.id, error: e.message });
      log(`FAIL ${entry.name}: ${e.message}`);
    }
  }
}
await Promise.all(Array.from({ length: OPTS.concurrency }, (_, n) => worker(n)));

const ok = results.filter(r => !r.error);
const bytes = ok.reduce((sum, r) => sum + (r.bytes || 0), 0);
writeFileSync(STATE, `${JSON.stringify({ finishedAt: new Date().toISOString(), targets: targets.length, completed: ok.length, failed: results.filter(r => r.error).length, bytes, results }, null, 1)}\n`);
log(`mirror done: ${ok.length}/${targets.length} games, ${(bytes / 1048576).toFixed(1)}MB, ${results.filter(r => r.error).length} failed`);

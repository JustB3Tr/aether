#!/usr/bin/env node
// Drive a flaky mirror host: wait for it to answer, pull in a burst, prune the
// timeouts, and repeat until a round stops gaining.
//
// Some hosts serve in bursts and then drop connections for minutes. Retrying
// straight into an outage burns ~70 s per game; this waits instead.
//
//   node tools/mirror-flaky-host.mjs --source=velara [--rounds=12] [--concurrency=2]
import { spawnSync } from 'node:child_process';
import { readdirSync, existsSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(import.meta.dirname, '..');
const OUT = join(ROOT, 'aether', 'local', 'games');
const arg = k => (process.argv.find(a => a.startsWith(`--${k}=`)) || '').split('=')[1];
const SOURCE = arg('source') || 'velara';
const ROUNDS = Number(arg('rounds') || 12);
const CONCURRENCY = Number(arg('concurrency') || 2);
const WAIT_MAX_MS = 20 * 60 * 1000;
const host = (() => {
  const lists = {
    velara: 'https://velara.cc/',
    truffled: 'https://truffled.lol/',
    selenite: 'https://selenite.cc/',
    'gn-math': 'https://raw.githubusercontent.com/gn-math/assets/main/zones.json',
  };
  return lists[SOURCE];
})();
if (!host) { console.error(`unknown source ${SOURCE}`); process.exit(1); }

const sleep = ms => new Promise(r => setTimeout(r, ms));
const stamp = () => new Date().toISOString();
const log = m => console.log(`[${stamp()}] ${m}`);

const countCopies = () => {
  if (!existsSync(OUT)) return 0;
  let n = 0;
  for (const d of readdirSync(OUT, { withFileTypes: true })) {
    if (d.isDirectory() && existsSync(join(OUT, d.name, 'index.html'))) n++;
  }
  return n;
};

async function alive() {
  try {
    const r = await fetch(host, { signal: AbortSignal.timeout(8000), redirect: 'follow' });
    return r.ok || r.status < 500;
  } catch { return false; }
}

async function waitForHost() {
  const started = Date.now();
  let ticks = 0;
  while (Date.now() - started < WAIT_MAX_MS) {
    if (await alive()) return true;
    if (++ticks % 10 === 1) log(`host asleep, waiting (${Math.round((Date.now() - started) / 1000)}s)`);
    await sleep(30000);
  }
  return false;
}

let best = countCopies();
log(`start ${SOURCE}: ${best} copies on disk`);

for (let round = 1; round <= ROUNDS; round++) {
  if (!(await waitForHost())) { log('host stayed down; giving up'); break; }
  log(`round ${round}: host answered`);

  spawnSync(process.execPath, [join(ROOT, 'tools', 'mirror-games.mjs'), `--sources=${SOURCE}`, `--concurrency=${CONCURRENCY}`], { cwd: ROOT, stdio: 'inherit' });
  spawnSync(process.execPath, [join(ROOT, 'tools', 'prune-empty-mirrors.mjs')], { cwd: ROOT, stdio: 'inherit' });

  const now = countCopies();
  const gained = now - best;
  log(`round ${round}: ${now} copies (${gained >= 0 ? '+' : ''}${gained})`);
  if (gained <= 0) { log('no progress this round; stopping'); break; }
  best = now;
  await sleep(20000);
}

log(`done: ${countCopies()} copies (from ${best === 0 ? 'start' : 'previous best'})`);

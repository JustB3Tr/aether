import { readFile, writeFile } from 'node:fs/promises';
import { dirname, join, sep } from 'node:path';
import { createRequire } from 'node:module';

// Resolve from the project being installed, never from a parent folder's node_modules.
const require = createRequire(join(process.cwd(), 'package.json'));

// These packages are optional dependencies: a hosted Aether build omits the local
// proxy stack entirely, so the patches must be skippable rather than fatal.
async function patchHammerhead() {
  let entry;
  try { entry = require.resolve('testcafe-hammerhead'); }
  catch { console.log('Local proxy packages are not installed; skipping Hammerhead TLS patch.'); return; }
  if (!entry.startsWith(join(process.cwd(), 'node_modules') + sep)) { console.log('Resolved Hammerhead outside this project; skipping TLS patch.'); return; }
  const root = dirname(dirname(entry));
  const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  if (manifest.version !== '31.7.8') {
    throw new Error(`Expected testcafe-hammerhead 31.7.8, found ${manifest.version}. Review the TLS patch before upgrading.`);
  }
  const patches = [
    {
      path: join(root, 'lib/request-pipeline/request-options.js'),
      before: 'ignoreSSLAuth() {\n        this.rejectUnauthorized = false;',
      after: 'ignoreSSLAuth() {\n        this.rejectUnauthorized = true;',
    },
    {
      path: join(root, 'lib/request-pipeline/destination-request/agent.js'),
      before: 'httpsOverHttp({\n            proxy,\n            rejectUnauthorized: false,',
      after: 'httpsOverHttp({\n            proxy,\n            rejectUnauthorized: true,',
    },
  ];
  for (const patch of patches) {
    const source = await readFile(patch.path, 'utf8');
    if (source.includes(patch.after)) continue;
    const occurrences = source.split(patch.before).length - 1;
    if (occurrences !== 1) throw new Error(`Expected one reviewed TLS marker in ${patch.path}, found ${occurrences}.`);
    await writeFile(patch.path, source.replace(patch.before, patch.after));
  }
  console.log('Rammerhead destination TLS verification enforced for testcafe-hammerhead 31.7.8.');
}

async function patchWisp() {
  let entry;
  try { entry = require.resolve('@mercuryworkshop/wisp-js'); }
  catch { console.log('Local proxy packages are not installed; skipping Wisp limiter patch.'); return; }
  if (!entry.startsWith(join(process.cwd(), 'node_modules') + sep)) { console.log('Resolved Wisp outside this project; skipping limiter patch.'); return; }
  // Wisp 0.5 stores streams in an object, but its enabled per-host limiter
  // iterates that object directly. The first permitted stream then never starts.
  const root = dirname(dirname(entry));
  const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'));
  if (manifest.version !== '0.5.0') throw new Error('Review Wisp stream limiter patch before upgrading');
  const filterPath = join(root, 'src/server/filter.mjs');
  const filterSource = await readFile(filterPath, 'utf8');
  const broken = 'for (let stream of connection.streams) {';
  const fixed = 'for (let stream of Object.values(connection.streams)) {';
  if (!filterSource.includes(fixed)) {
    if (filterSource.split(broken).length !== 2) throw new Error('Wisp limiter marker changed');
    await writeFile(filterPath, filterSource.replace(broken, fixed));
  }
  console.log('Wisp 0.5 per-host stream limiter supports its stream object.');
}

await patchHammerhead();
await patchWisp();

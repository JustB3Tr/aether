import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import { createServer, request as httpRequest } from 'node:http';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { brotliDecompressSync, gunzipSync } from 'node:zlib';
import { staticFiles } from '../server/static.js';

const largeSource = `// generated test asset\nexport const payload = '${'abcdefghij'.repeat(120)}';\n`;
const smallSource = 'export const tiny = 1;\n';

async function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'aether-static-'));
  writeFileSync(join(dir, 'asset.js'), largeSource);
  writeFileSync(join(dir, 'small.js'), smallSource);
  const app = express();
  app.use(staticFiles(dir, { version: '1.2.3' }));
  const server = createServer(app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  return {
    dir,
    port: server.address().port,
    async cleanup() {
      server.closeAllConnections?.();
      await new Promise(resolve => server.close(resolve));
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

function rawRequest(port, path, { method = 'GET', headers = {} } = {}) {
  return new Promise((resolve, reject) => {
    const request = httpRequest({ host: '127.0.0.1', port, path, method, headers }, response => {
      const chunks = [];
      response.on('data', chunk => chunks.push(chunk));
      response.on('end', () => resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks) }));
    });
    request.on('error', reject);
    request.end();
  });
}

test('static delivery compresses, caches and validates conditional requests', async t => {
  const app = await setup();
  t.after(() => app.cleanup());

  const gzip = await rawRequest(app.port, '/asset.js', { headers: { 'accept-encoding': 'gzip' } });
  assert.equal(gzip.status, 200);
  assert.equal(gzip.headers['content-encoding'], 'gzip');
  assert.equal(gunzipSync(gzip.body).toString(), largeSource);
  assert.match(gzip.headers.vary, /Accept-Encoding/i);

  const brotli = await rawRequest(app.port, '/asset.js', { headers: { 'accept-encoding': 'br' } });
  assert.equal(brotli.status, 200);
  assert.equal(brotli.headers['content-encoding'], 'br');
  assert.equal(brotliDecompressSync(brotli.body).toString(), largeSource);

  const conditional = await rawRequest(app.port, '/asset.js', {
    headers: { 'accept-encoding': 'gzip', 'if-none-match': gzip.headers.etag },
  });
  assert.equal(conditional.status, 304);
  assert.equal(conditional.body.length, 0);

  const head = await rawRequest(app.port, '/asset.js', { method: 'HEAD', headers: { 'accept-encoding': 'gzip' } });
  assert.equal(head.status, 200);
  assert.equal(head.headers['content-encoding'], 'gzip');
  assert.equal(head.body.length, 0);

  const immutable = await rawRequest(app.port, '/asset.js?v=1.2.3', { headers: { 'accept-encoding': 'gzip' } });
  assert.match(immutable.headers['cache-control'], /immutable/);
});

test('static delivery falls back for small files, ranges and non-read methods', async t => {
  const app = await setup();
  t.after(() => app.cleanup());

  const small = await rawRequest(app.port, '/small.js', { headers: { 'accept-encoding': 'gzip' } });
  assert.equal(small.status, 200);
  assert.equal(small.headers['content-encoding'], undefined);
  assert.equal(small.body.toString(), smallSource);

  const range = await rawRequest(app.port, '/asset.js', { headers: { 'accept-encoding': 'gzip', range: 'bytes=0-9' } });
  assert.equal(range.status, 206);
  assert.equal(range.headers['content-encoding'], undefined);
  assert.equal(range.body.toString(), largeSource.slice(0, 10));

  const post = await rawRequest(app.port, '/asset.js', { method: 'POST', headers: { 'accept-encoding': 'gzip' } });
  assert.equal(post.status, 404);
});

test('static delivery refuses encoded traversal outside its root', async t => {
  const app = await setup();
  t.after(() => app.cleanup());

  const traversal = await rawRequest(app.port, '/..%2Fpackage.json', { headers: { 'accept-encoding': 'gzip' } });
  assert.equal(traversal.status, 404);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import { createArtworkService } from '../server/artwork.js';

const IMAGE_URL = 'https://example.com/artwork.png';
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x01]);
const PNG_ALT = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x02]);

function response() {
  const headers = {};
  return {
    headers,
    statusCode: 200,
    body: undefined,
    type(value) { headers['content-type'] = value; return this; },
    set(values) { Object.assign(headers, values); return this; },
    status(code) { this.statusCode = code; return this; },
    end(body) { this.body = body; return this; },
    send(body) { this.body = body; return this; },
  };
}

test('artwork rejects non-default ports and credentials, and strips fragments', async () => {
  const service = createArtworkService({ allowedURLs: new Set([IMAGE_URL]), allowedHosts: new Map([[IMAGE_URL, 'example.com']]) });
  for (const url of ['https://example.com:8443/artwork.png', 'https://user:pass@example.com/artwork.png']) {
    await assert.rejects(service.handle({ query: { url } }, response()), error => error.status === 400, url);
  }
  let seen;
  const fragment = createArtworkService({
    allowedURLs: new Set([IMAGE_URL]),
    allowedHosts: new Map([[IMAGE_URL, 'example.com']]),
    imageFetcher: async url => { seen = url.href; return { body: PNG, type: 'image/png' }; },
  });
  const res = response();
  await fragment.handle({ query: { url: `${IMAGE_URL}#section` } }, res);
  assert.equal(seen, IMAGE_URL);
  assert.equal(res.headers['content-type'], 'image/png');
});

test('artwork etags are stable for identical bytes and differ for different bytes', async () => {
  const first = response();
  await createArtworkService({
    allowedURLs: new Set([IMAGE_URL]), allowedHosts: new Map([[IMAGE_URL, 'example.com']]), imageFetcher: async () => ({ body: PNG, type: 'image/png' }),
  }).handle({ query: { url: IMAGE_URL } }, first);
  const second = response();
  await createArtworkService({
    allowedURLs: new Set([IMAGE_URL]), allowedHosts: new Map([[IMAGE_URL, 'example.com']]), imageFetcher: async () => ({ body: PNG, type: 'image/png' }),
  }).handle({ query: { url: IMAGE_URL } }, second);
  const third = response();
  await createArtworkService({
    allowedURLs: new Set([IMAGE_URL]), allowedHosts: new Map([[IMAGE_URL, 'example.com']]), imageFetcher: async () => ({ body: PNG_ALT, type: 'image/png' }),
  }).handle({ query: { url: IMAGE_URL } }, third);
  assert.equal(first.headers.ETag, second.headers.ETag);
  assert.notEqual(first.headers.ETag, third.headers.ETag);
});

test('artwork fails fast when its queue is saturated and drains afterwards', async () => {
  const urls = Array.from({ length: 65 }, (_, index) => `https://example.com/${index}.png`);
  const allowedHosts = new Map(urls.map(u => [u, 'example.com']));
  const releases = [];
  const service = createArtworkService({
    allowedURLs: new Set(urls),
    allowedHosts,
    imageFetcher: () => new Promise(resolve => releases.push(() => resolve({ body: PNG, type: 'image/png' }))),
  });
  const pending = urls.slice(0, 64).map(url => service.handle({ query: { url } }, response()));
  await assert.rejects(service.handle({ query: { url: urls[64] } }, response()), error => error.status === 503);

  const settled = Promise.allSettled(pending);
  for (;;) {
    while (releases.length) releases.shift()();
    const done = await Promise.race([
      settled.then(() => true),
      new Promise(resolve => setImmediate(() => resolve(false))),
    ]);
    if (done) break;
  }
  assert.equal((await settled).every(result => result.status === 'fulfilled'), true);
});

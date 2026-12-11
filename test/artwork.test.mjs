import test from 'node:test';
import assert from 'node:assert/strict';
import { createArtworkService, detectImageType } from '../server/artwork.js';

const IMAGE_URL = 'https://example.com/artwork.png';
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
const WEBP = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 '), Buffer.alloc(8)]);
const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46]);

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

const request = (url = IMAGE_URL, fresh = false) => ({ query: { url }, fresh });

test('artwork detects the real image type instead of trusting the upstream header', () => {
  // Several catalog covers are mislabeled upstream (a .png URL that actually
  // contains WebP, for example), so the response type has to come from the bytes.
  const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
  assert.equal(detectImageType(PNG, 'image/png'), 'image/png');
  assert.equal(detectImageType(WEBP, 'image/png'), 'image/webp');
  assert.equal(detectImageType(JPEG, 'image/webp'), 'image/jpeg');
  assert.equal(detectImageType(Buffer.from('GIF89a------'), 'image/gif'), 'image/gif');
  assert.equal(detectImageType(svg, 'image/svg+xml'), 'image/svg+xml');
  assert.equal(detectImageType(svg, 'image/png'), null, 'raster claims cannot become active SVG');
  assert.equal(detectImageType(PNG, 'text/html'), null, 'non-image headers are rejected');
  assert.equal(detectImageType(Buffer.from('<html><svg></svg></html>'), 'image/svg+xml'), null);
  assert.equal(detectImageType(Buffer.from('<!DOCTYPE svg><svg></svg>'), 'image/svg+xml'), null);
  assert.equal(detectImageType(Buffer.from([0x00, 0x01]), 'image/png'), null);
});

test('artwork validates the URL and catalog allowlist before fetching', async () => {
  const service = createArtworkService({ allowedURLs: new Set([IMAGE_URL]), allowedHosts: new Map([[IMAGE_URL, 'example.com']]) });
  await assert.rejects(service.handle({ query: {} }, response()), error => error.status === 400);
  await assert.rejects(service.handle(request('not a url'), response()), error => error.status === 400);
  await assert.rejects(service.handle(request('https://other.example/artwork.png'), response()), error => error.status === 404);
  await assert.rejects(service.handle(request(`https://example.com/${'x'.repeat(4096)}`), response()), error => error.status === 400);
});

test('artwork caches successful images, honors conditional requests and expires the cache', async () => {
  let clock = 1_000_000;
  let calls = 0;
  const service = createArtworkService({
    allowedURLs: new Set([IMAGE_URL]),
    allowedHosts: new Map([[IMAGE_URL, 'example.com']]),
    now: () => clock,
    imageFetcher: async (url, deadline) => {
      calls++;
      assert.equal(url.href, IMAGE_URL);
      assert.equal(deadline, clock + 15_000);
      return { body: PNG, type: 'image/png' };
    },
  });

  const first = response();
  await service.handle(request(), first);
  assert.equal(calls, 1);
  assert.deepEqual(first.body, PNG);
  assert.equal(first.headers['content-type'], 'image/png');
  assert.match(first.headers.ETag, /^"artwork-[a-f0-9]{24}"$/);

  await service.handle(request(), response());
  assert.equal(calls, 1, 'second request is served from cache');

  const conditional = response();
  await service.handle(request(IMAGE_URL, true), conditional);
  assert.equal(conditional.statusCode, 304);
  assert.equal(conditional.body, undefined);
  assert.equal(calls, 1);

  clock += 24 * 60 * 60 * 1000 + 1;
  await service.handle(request(), response());
  assert.equal(calls, 2, 'expired cache entry is refetched');
});

test('artwork caches failures briefly and retries after the backoff', async () => {
  let clock = 1_000_000;
  let calls = 0;
  const service = createArtworkService({
    allowedURLs: new Set([IMAGE_URL]),
    allowedHosts: new Map([[IMAGE_URL, 'example.com']]),
    now: () => clock,
    imageFetcher: async () => { calls++; throw new Error('upstream failed'); },
  });

  await assert.rejects(service.handle(request(), response()), error => error.status === 502);
  await assert.rejects(service.handle(request(), response()), error => error.status === 502);
  assert.equal(calls, 1, 'failure is cached for 60 seconds');

  clock += 60_001;
  await assert.rejects(service.handle(request(), response()), error => error.status === 502);
  assert.equal(calls, 2, 'backoff expiry allows a retry');
});

test('concurrent artwork requests share one upstream job', async () => {
  let calls = 0;
  let release;
  const gate = new Promise(resolve => { release = resolve; });
  const service = createArtworkService({
    allowedURLs: new Set([IMAGE_URL]),
    allowedHosts: new Map([[IMAGE_URL, 'example.com']]),
    imageFetcher: async () => { calls++; await gate; return { body: PNG, type: 'image/png' }; },
  });

  const first = service.handle(request(), response());
  const second = service.handle(request(), response());
  await Promise.resolve();
  assert.equal(calls, 1);
  release();
  await Promise.all([first, second]);
  assert.equal(calls, 1);
});

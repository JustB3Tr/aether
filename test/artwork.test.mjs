import test from 'node:test';
import assert from 'node:assert/strict';
import { createArtworkService } from '../server/artwork.js';

const IMAGE_URL = 'https://example.com/artwork.png';
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);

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

test('artwork validates the URL and catalog allowlist before fetching', async () => {
  const service = createArtworkService({ allowedURLs: new Set([IMAGE_URL]) });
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

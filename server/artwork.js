import { createHash } from 'node:crypto';
import { lookup } from 'node:dns/promises';
import { request as requestHTTP } from 'node:http';
import { request as requestHTTPS } from 'node:https';
import { createGunzip, createBrotliDecompress, createInflate } from 'node:zlib';
import { publicAddress } from '../security/public-guard.js';

// Catalog artwork fetcher. It is deliberately not a general proxy: only URLs present
// in the catalog are accepted, and the destination must resolve to public addresses.

const MAX_ARTWORK_BYTES = 5 * 1024 * 1024;
const artworkTypes = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'image/avif', 'image/svg+xml', 'image/x-icon', 'image/vnd.microsoft.icon']);

function apiError(status, message) {
  return Object.assign(new Error(message), { status, expose: true });
}

function artworkURL(value) {
  const url = new URL(value);
  const defaultPort = url.protocol === 'https:' ? '443' : '80';
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || (url.port && url.port !== defaultPort)) {
    throw new Error('Artwork destination is not allowed');
  }
  url.hash = '';
  return url;
}

// Some cover CDNs mislabel raster images. Correct mismatches between supported
// raster types, but don't reinterpret arbitrary documents or promote bytes to SVG.
export function detectImageType(body, declaredType) {
  if (!artworkTypes.has(declaredType) || body.length < 8) return null;
  if (declaredType === 'image/svg+xml') {
    const text = body.toString('utf-8');
    let head = text.slice(0, 8192).trimStart().replace(/^<\?xml[^?]*\?>\s*/i, '');
    while (head.startsWith('<!--')) {
      const end = head.indexOf('-->');
      if (end === -1) return null;
      head = head.slice(end + 3).trimStart();
    }
    return /^<svg(?:\s|>)/i.test(head) && !/<!DOCTYPE|<!ENTITY/i.test(text) ? 'image/svg+xml' : null;
  }
  if (body.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) return 'image/png';
  if (body[0] === 0xff && body[1] === 0xd8 && body[2] === 0xff) return 'image/jpeg';
  if (/^GIF8[79]a$/.test(body.subarray(0, 6).toString('ascii'))) return 'image/gif';
  if (body.subarray(0, 4).toString('ascii') === 'RIFF' && body.subarray(8, 12).toString('ascii') === 'WEBP') return 'image/webp';
  if (body.subarray(4, 8).toString('ascii') === 'ftyp' && /avif|avis/.test(body.subarray(8, 32).toString('ascii'))) return 'image/avif';
  if (body[0] === 0 && body[1] === 0 && body[2] === 1 && body[3] === 0) return 'image/x-icon';
  return null;
}

async function fetchArtwork(url, deadline, redirects = 0) {
  if (Date.now() >= deadline) throw new Error('Artwork request timed out');
  const hostname = url.hostname.replace(/^\[|\]$/g, '');
  let dnsTimeout;
  const addresses = await Promise.race([
    lookup(hostname, { all: true, verbatim: true }),
    new Promise((_resolve, reject) => { dnsTimeout = setTimeout(() => reject(new Error('Artwork DNS timed out')), Math.max(1, Math.min(5000, deadline - Date.now()))); dnsTimeout.unref(); }),
  ]).finally(() => clearTimeout(dnsTimeout));
  if (!addresses.length || addresses.some(item => !publicAddress(item.address))) throw new Error('Artwork destination must resolve only to public addresses');
  if (Date.now() >= deadline) throw new Error('Artwork request timed out');
  const response = await new Promise((resolveRequest, rejectRequest) => {
    let timeout;
    const request = (url.protocol === 'https:' ? requestHTTPS : requestHTTP)(url, {
      agent: false, rejectUnauthorized: true,
      headers: { Accept: 'image/avif,image/webp,image/*', 'Accept-Encoding': 'identity', 'User-Agent': 'Aether catalog artwork' },
      lookup(_hostname, options, callback) {
        if (options.all) callback(null, addresses);
        else callback(null, addresses[0].address, addresses[0].family);
      },
    }, upstream => {
      if ([301, 302, 303, 307, 308].includes(upstream.statusCode)) {
        const location = upstream.headers.location;
        upstream.destroy(); clearTimeout(timeout);
        if (!location) return rejectRequest(new Error('Artwork redirect has no destination'));
        return resolveRequest({ redirect: new URL(location, url) });
      }
      const declaredType = String(upstream.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      if (upstream.statusCode !== 200 || !artworkTypes.has(declaredType) || Number(upstream.headers['content-length']) > MAX_ARTWORK_BYTES) {
        upstream.destroy(); clearTimeout(timeout);
        return rejectRequest(new Error('Artwork response is not a supported bounded image'));
      }
      const encoding = String(upstream.headers['content-encoding'] || 'identity').trim().toLowerCase();
      const decoder = encoding === 'gzip' ? createGunzip() : encoding === 'br' ? createBrotliDecompress() : encoding === 'deflate' ? createInflate() : null;
      if (encoding !== 'identity' && !decoder) { upstream.destroy(); clearTimeout(timeout); return rejectRequest(new Error('Unsupported artwork content encoding')); }
      const stream = decoder ? upstream.pipe(decoder) : upstream;
      const chunks = []; let received = 0;
      const fail = error => { clearTimeout(timeout); upstream.destroy(); if (decoder) decoder.destroy(); rejectRequest(error); };
      upstream.on('error', fail);
      upstream.on('aborted', () => fail(new Error('Artwork response was interrupted')));
      if (decoder) decoder.on('error', fail);
      stream.on('data', chunk => { received += chunk.length; if (received > MAX_ARTWORK_BYTES) return fail(new Error('Artwork exceeds the 5 MiB limit')); chunks.push(chunk); });
      stream.on('end', () => {
        clearTimeout(timeout);
        const body = Buffer.concat(chunks);
        const detected = detectImageType(body, declaredType);
        if (!detected) return rejectRequest(new Error('Artwork is not a supported image'));
        resolveRequest({ body, type: detected });
      });
    });
    request.on('error', error => { clearTimeout(timeout); rejectRequest(error); });
    timeout = setTimeout(() => request.destroy(new Error('Artwork request timed out')), Math.max(1, deadline - Date.now()));
    timeout.unref();
    request.end();
  });
  if (!response.redirect) return response;
  if (redirects >= 3) throw new Error('Artwork redirected too many times');
  const nextURL = artworkURL(response.redirect.href);
  if (url.protocol === 'https:' && nextURL.protocol !== 'https:') throw new Error('Artwork cannot redirect from HTTPS to HTTP');
  return fetchArtwork(nextURL, deadline, redirects + 1);
}

export function createArtworkService({ allowedURLs, allowedHosts = new Map(), imageFetcher = fetchArtwork, now = Date.now }) {
  const cache = new Map();
  const jobs = new Map();
  const failures = new Map();
  const queue = [];
  let active = 0;
  let bytes = 0;

  function pump() {
    while (active < 8 && queue.length) {
      const job = queue.shift();
      active++;
      imageFetcher(artworkURL(job.url), job.deadline).then(item => {
        item.expires = now() + 24 * 60 * 60 * 1000;
        item.etag = `"artwork-${createHash('sha256').update(item.type).update(item.body).digest('hex').slice(0, 24)}"`;
        if (cache.has(job.url)) { bytes -= cache.get(job.url).body.length; cache.delete(job.url); }
        cache.set(job.url, item); bytes += item.body.length;
        while (cache.size > 256 || bytes > 32 * 1024 * 1024) { const oldest = cache.keys().next().value; bytes -= cache.get(oldest).body.length; cache.delete(oldest); }
        job.resolve(item);
      }, () => {
        failures.set(job.url, now() + 60_000);
        while (failures.size > 256) failures.delete(failures.keys().next().value);
        job.reject(apiError(502, 'Catalog artwork is temporarily unavailable'));
      }).finally(() => { active--; jobs.delete(job.url); pump(); });
    }
  }

  function load(url) {
    const cached = cache.get(url);
    if (cached && cached.expires > now()) { cache.delete(url); cache.set(url, cached); return Promise.resolve(cached); }
    if ((failures.get(url) || 0) > now()) return Promise.reject(apiError(502, 'Catalog artwork is temporarily unavailable'));
    failures.delete(url);
    if (jobs.has(url)) return jobs.get(url);
    if (jobs.size >= 64) return Promise.reject(apiError(503, 'Artwork queue is busy. Please retry shortly.'));
    const job = new Promise((resolve, reject) => queue.push({ url, deadline: now() + 15_000, resolve, reject }));
    jobs.set(url, job);
    pump();
    return job;
  }

  async function handle(req, res) {
    if (typeof req.query.url !== 'string' || req.query.url.length > 4096) throw apiError(400, 'Catalog artwork URL is required');
    let url;
    try { url = artworkURL(req.query.url).href; } catch { throw apiError(400, 'Invalid catalog artwork URL'); }
    // Verify the requested URL's hostname matches the expected one from the catalog.
    // This prevents a compromised catalog entry from pointing to an attacker's server.
    const expectedHost = allowedHosts.get(url);
    if (!expectedHost) throw apiError(404, 'Artwork is not present in the Aether catalog');
    try {
      const requestedUrl = new URL(url);
      if (requestedUrl.hostname.toLowerCase() !== expectedHost.toLowerCase()) {
        throw apiError(403, 'Artwork hostname mismatch');
      }
    } catch (e) {
      if (e.status) throw e;
      throw apiError(400, 'Invalid artwork URL');
    }
    const image = await load(url);
    res.type(image.type);
    res.set({
      'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400',
      ETag: image.etag, 'Cross-Origin-Resource-Policy': 'same-origin', 'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "sandbox; default-src 'none'; style-src 'unsafe-inline'",
    });
    if (req.fresh) return res.status(304).end();
    return res.send(image.body);
  }

  return { handle };
}

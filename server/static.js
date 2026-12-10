import express from 'express';
import { extname, resolve, sep } from 'node:path';
import { readFile, stat } from 'node:fs/promises';
import { gzip, brotliCompress, constants as zlibConstants } from 'node:zlib';
import { promisify } from 'node:util';

const gzipAsync = promisify(gzip);
const brotliAsync = promisify(brotliCompress);

// Compresses local text assets in memory. Proxy response streams bypass this.
export function staticFiles(root) {
  const absoluteRoot = resolve(root);
  const cache = new Map();
  const pending = new Map();
  let cacheBytes = 0;

  function cacheAsset(key, value) {
    if (cache.has(key)) cacheBytes -= cache.get(key).body.length;
    cache.delete(key);
    cache.set(key, value);
    cacheBytes += value.body.length;
    while (cache.size > 96 || cacheBytes > 16 * 1024 * 1024) {
      const oldest = cache.keys().next().value;
      cacheBytes -= cache.get(oldest).body.length;
      cache.delete(oldest);
    }
  }

  function policy(req, filename) {
    const path = req.path.toLowerCase();
    const worker = /(?:^|\/)(?:sw|.*[-.]sw|.*\.worker)\.js$/.test(path);
    if (extname(filename).toLowerCase() === '.html' || worker) return 'no-cache';
    // The ?v= value is the release version, which does not change between patch
    // deploys. Revalidate instead of caching immutably so a deploy cannot leave a
    // client on stale application code.
    if (req.query.v !== undefined) return 'no-cache';
    return 'public, max-age=3600, stale-while-revalidate=86400';
  }

  const fallback = express.static(absoluteRoot, {
    setHeaders(res, filename) {
      res.setHeader('Cache-Control', policy(res.req, filename));
      res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    },
  });

  return async (req, res, next) => {
    const encoding = req.acceptsEncodings('br', 'gzip', 'identity');
    if (!['GET', 'HEAD'].includes(req.method) || req.headers.range || !['br', 'gzip'].includes(encoding) ||
        !/\.(?:m?js|css|svg|json|wasm)$/i.test(req.path)) return fallback(req, res, next);
    try {
      const filename = resolve(absoluteRoot, `.${sep}${decodeURIComponent(req.path)}`);
      if (!filename.startsWith(absoluteRoot + sep)) return fallback(req, res, next);
      const info = await stat(filename);
      if (!info.isFile() || info.size < 512 || info.size > 8 * 1024 * 1024) return fallback(req, res, next);
      const key = `${filename}:${encoding}`;
      const signature = `${info.size}:${info.mtimeMs}`;
      let asset = cache.get(key);
      if (!asset || asset.signature !== signature) {
        const pendingKey = `${key}:${signature}`;
        if (!pending.has(pendingKey)) {
          const operation = (async () => {
            const source = await readFile(filename);
            const body = encoding === 'br'
              ? await brotliAsync(source, { params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 4 } })
              : await gzipAsync(source, { level: 6 });
            const item = { body, signature, etag: `W/"${info.size.toString(16)}-${Math.trunc(info.mtimeMs).toString(16)}-${encoding}"` };
            cacheAsset(key, item);
            return item;
          })();
          pending.set(pendingKey, operation);
          operation.finally(() => pending.delete(pendingKey)).catch(() => {});
        }
        asset = await pending.get(pendingKey);
      }
      res.vary('Accept-Encoding');
      res.type(extname(filename));
      res.set({
        'Content-Encoding': encoding,
        'Cache-Control': policy(req, filename),
        'ETag': asset.etag,
        'Last-Modified': info.mtime.toUTCString(),
        'Cross-Origin-Resource-Policy': 'same-origin',
        'Content-Length': String(asset.body.length),
      });
      if (req.fresh) { res.removeHeader('Content-Length'); return res.status(304).end(); }
      if (req.method === 'HEAD') return res.end();
      return res.end(asset.body);
    } catch {
      return fallback(req, res, next);
    }
  };
}

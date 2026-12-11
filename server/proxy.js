import express from 'express';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { dirname } from 'node:path';
import { gzipSync, brotliCompressSync, constants as zlibConstants } from 'node:zlib';

import { createBareServer } from '@tomphttp/bare-server-node';
import { uvPath } from '@titaniumnetwork-dev/ultraviolet';
import { baremuxPath } from '@mercuryworkshop/bare-mux/node';
import { epoxyPath } from '@mercuryworkshop/epoxy-transport-v2';
import { scramjetPath } from '@mercuryworkshop/scramjet/path';
import { server as wisp } from '@mercuryworkshop/wisp-js/server';
import { WebSocketServer } from 'ws';
import rammerhead from '@rubynetwork/rammerhead';
import rammerheadConfig from '@rubynetwork/rh/src/config.js';
import { PublicDestinations, TokenBuckets, installRammerheadGuard, rammerheadSessionPath } from '../security/public-guard.js';
import { authorizeBrowserUpgrade } from '../security/upgrade-guard.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = join(__dirname, '..');
const require = createRequire(import.meta.url);
const packageDir = name => dirname(require.resolve(name));

// Authenticated browser proxy. Every viewer, engine and upgrade request is gated
// by an account session; the admin browser flag can disable it at any time.

export function createProxy({ config, accounts, flags, security, version }) {
  const { clientIP, trustedPeer, requestOrigin } = security;
  const app = express.Router();
  const destinations = new PublicDestinations({
    excludedHosts: [config.appOrigin, config.proxyOrigin].filter(Boolean).map(origin => new URL(origin).hostname),
  });
  const requestLimits = new TokenBuckets({ capacity: 400, perSecond: 20 });
  const globalRequests = new TokenBuckets({ capacity: 2000, perSecond: 200, maxKeys: 1 });
  const sessionLimits = new TokenBuckets({ capacity: 6, perSecond: 10 / 60 });
  const globalSessions = new TokenBuckets({ capacity: 30, perSecond: 100 / 60, maxKeys: 1 });
  const upgradeLimits = new TokenBuckets({ capacity: 10, perSecond: 20 / 60 });
  const outboundBytes = new TokenBuckets({ capacity: 32 * 1024 * 1024, perSecond: 10 * 1024 * 1024 });
  const globalOutboundBytes = new TokenBuckets({ capacity: 128 * 1024 * 1024, perSecond: 50 * 1024 * 1024, maxKeys: 1 });
  const inboundBytes = new TokenBuckets({ capacity: 16 * 1024 * 1024, perSecond: 4 * 1024 * 1024 });
  const proxyConnections = new Map();
  let proxyConnectionCount = 0;

  function countOutbound(ip, chunk, encoding) {
    const bytes = typeof chunk === 'string' ? Buffer.byteLength(chunk, typeof encoding === 'string' ? encoding : undefined) : chunk?.byteLength || 0;
    return outboundBytes.take(ip, bytes) && globalOutboundBytes.take('all', bytes);
  }

  function boundProxyResponse(req, res) {
    const ip = clientIP(req);
    for (const method of ['write', 'end']) {
      const original = res[method];
      res[method] = function (chunk, encoding, ...args) {
        if (!countOutbound(ip, chunk, encoding)) { res.destroy(); return method === 'write' ? false : res; }
        return original.call(this, chunk, encoding, ...args);
      };
    }
  }

  // RH 1.2.76 hides its own listener methods in the cross-window storage proxy,
  // then calls addChangeEventListener during startup. Adapt the served client only.
  const rammerheadClientPath = join(packageDir('@rubynetwork/rh'), 'client', 'rammerhead.min.js');
  const rammerheadClientSource = readFileSync(rammerheadClientPath, 'utf-8');
  const marker = '["internal","clear","key","getItem","setItem","removeItem","length"]';
  if (rammerheadClientSource.split(marker).length !== 2) {
    throw new Error('Rammerhead storage compatibility marker changed. Review the client adapter before upgrading.');
  }
  const patchedMarker = rammerheadClientSource.replace(marker, '["internal","clear","key","getItem","setItem","removeItem","length","addChangeEventListener","removeChangeEventListener"]');
  // The storage proxy forwards those listener names to native Storage, which does not
  // implement them. Guard the subscription so a missing listener is a no-op instead of
  // a TypeError during Rammerhead startup.
  const listenerCall = 'a.addChangeEventListener(function(e){t||-1===u.indexOf(e.key)&&u.push(e.key)})';
  if (patchedMarker.split(listenerCall).length !== 2) {
    throw new Error('Rammerhead storage listener marker changed. Review the client adapter before upgrading.');
  }
  const patched = Buffer.from(patchedMarker.replace(listenerCall, 'a.addChangeEventListener&&a.addChangeEventListener(function(e){t||-1===u.indexOf(e.key)&&u.push(e.key)})'));
  const digest = createHash('sha256').update(patched).digest('hex').slice(0, 24);
  const clientBodies = {
    identity: patched,
    gzip: gzipSync(patched, { level: 6 }),
    br: brotliCompressSync(patched, { params: { [zlibConstants.BROTLI_PARAM_QUALITY]: 4 } }),
  };

  rammerheadConfig.getServerInfo = req => {
    const origin = requestOrigin(req);
    const port = Number(origin.port) || (origin.protocol === 'https:' ? 443 : 80);
    return { hostname: origin.hostname, port, crossDomainPort: port, protocol: origin.protocol };
  };
  rammerheadConfig.getIP = clientIP;
  rammerheadConfig.getIPProxy = clientIP;
  if (require('testcafe-hammerhead/package.json').version !== '31.7.8') throw new Error('Review the destination guard before upgrading Hammerhead');
  installRammerheadGuard(require('testcafe-hammerhead/lib/request-pipeline/destination-request'), destinations);
  // Do not force COEP on proxied documents. Rammerhead rewrites some asset URLs to
  // their origin hosts, and require-corp blocks every one of those responses
  // (ERR_BLOCKED_BY_RESPONSE.NotSameOriginAfterDefaultedToSameOriginByCoep), which
  // shows up as missing images and fonts across game portals.

  // Bounded in-memory rewrite cache instead of Rammerhead's synchronous disk cache.
  const rewriteCache = new Map();
  let rewriteCacheBytes = 0;
  const rewriteCacheLimit = 32 * 1024 * 1024;
  rammerheadConfig.jsCache = {
    get(key) {
      const entry = rewriteCache.get(key);
      if (!entry) return undefined;
      rewriteCache.delete(key); rewriteCache.set(key, entry);
      return entry.value;
    },
    set(key, value) {
      const previous = rewriteCache.get(key);
      if (previous) { rewriteCacheBytes -= previous.bytes; rewriteCache.delete(key); }
      const bytes = Buffer.byteLength(value);
      if (bytes > rewriteCacheLimit) return;
      rewriteCache.set(key, { value, bytes });
      rewriteCacheBytes += bytes;
      while (rewriteCacheBytes > rewriteCacheLimit || rewriteCache.size > 2000) {
        const oldest = rewriteCache.keys().next().value;
        rewriteCacheBytes -= rewriteCache.get(oldest).bytes;
        rewriteCache.delete(oldest);
      }
    },
  };

  const rammerheadServer = rammerhead.createRammerhead({ logLevel: process.env.RAMMERHEAD_LOG_LEVEL || 'warn', reverseProxy: true, disableHttp2: true });
  const bare = createBareServer('/bare/', {
    filterRemote: async url => { await destinations.validate(url); },
    lookup: destinations.nodeLookup,
    connectionLimiter: { maxConnectionsPerIP: 64, windowDuration: 60, blockDuration: 60 },
  });
  const wispWSS = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024, perMessageDeflate: false });
  Object.assign(wisp.options, {
    port_whitelist: [80, 443], allow_direct_ip: false, allow_private_ips: false, allow_loopback_ips: false,
    allow_udp_streams: false, stream_limit_per_host: 16, stream_limit_total: 64, dns_ttl: 0,
    dns_method: async host => (await destinations.addresses(host))[0].address, parse_real_ip: false,
  });

  const rammerheadPaths = new Set(['/rammerhead.js', '/hammerhead.js', '/transport-worker.js', '/task.js', '/iframe-task.js', '/worker-hammerhead.js', '/messaging', '/sessionexists', '/deletesession', '/newsession', '/editsession', '/needpassword', '/syncLocalStorage', '/api/shuffleDict', '/mainport']);
  const isEnginePath = pathname => rammerheadPaths.has(pathname) || rammerheadSessionPath(pathname) ||
    pathname === '/rammerhead.js' || pathname === '/scramjet-sw.js' || pathname === '/newsession' ||
    pathname === '/wisp' || pathname.startsWith('/wisp/') || pathname === '/bare' || pathname.startsWith('/bare/') ||
    pathname.startsWith('/uv/') || pathname.startsWith('/baremux/') || pathname.startsWith('/epoxy/') || pathname.startsWith('/epoxy-v3/') ||
    pathname.startsWith('/scramjet/') || pathname.startsWith('/controller/') || pathname.startsWith('/utils/') || pathname.startsWith('/libcurl/') ||
    pathname.startsWith('/service/') || pathname.startsWith('/service-sj/');
  const isViewerPath = pathname => pathname === '/proxy-viewer' || pathname === '/proxy-viewer.js' || pathname === '/proxy-viewer.css' || pathname === '/aether-proxy-config.js';

  const sessionToken = req => {
    for (const part of String(req.headers.cookie || '').split(';')) {
      const [key, ...rest] = part.trim().split('=');
      if (key === 'aether_session' || key === '__Host-aether_session') return rest.join('=');
    }
    return null;
  };

  app.use(async (req, res, next) => {
    const pathname = req.path;
    if (!isEnginePath(pathname) && !isViewerPath(pathname)) return next();
    const token = sessionToken(req);
    const session = token ? await accounts.validateSession(token) : null;
    if (!session) { res.statusCode = 401; res.setHeader('Cache-Control', 'no-store'); return res.end('Sign in to use the Aether Browser'); }
    if (flags && !flags.get().browser) { res.statusCode = 403; return res.end('The Aether Browser is disabled by the administrator'); }
    if (!requestLimits.take(clientIP(req)) || !globalRequests.take('all')) {
      res.statusCode = 429; res.setHeader('Retry-After', '10'); return res.end('Request limit reached. Try again shortly.');
    }
    if (pathname === '/newsession' && (!sessionLimits.take(clientIP(req)) || !globalSessions.take('all'))) {
      res.statusCode = 429; res.setHeader('Retry-After', '10'); return res.end('Browser session limit reached. Try again shortly.');
    }
    next();
  });

  app.get('/proxy-viewer', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    // No COEP here: requiring corp on this document blocks the nested Ultraviolet/
    // Scramjet frame in current Chromium (net::ERR_BLOCKED_BY_RESPONSE). The default
    // Libcurl/Wisp transports do not need SharedArrayBuffer isolation.
    res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
    // Keep viewer scripts local. Scramjet compiles its bundled WASM rewriter and
    // uses local data/blob URLs, so allow those operations without enabling eval
    // of JavaScript strings or letting the viewer execute third-party scripts.
    const origin = requestOrigin(req).origin;
    const wsOrigin = origin.replace(/^http/, 'ws');
    res.setHeader('Content-Security-Policy', [
      "default-src 'self'",
      "script-src 'self' 'wasm-unsafe-eval'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data:",
      `connect-src 'self' data: blob: ${wsOrigin}`,
      "frame-src 'self'",
      "worker-src 'self' blob:",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'none'",
      `frame-ancestors 'self'${config.appOrigin ? ` ${config.appOrigin}` : ''}`
    ].join('; '));
    res.sendFile(join(ROOT, 'public', 'proxy-viewer.html'));
  });

  app.get('/aether-proxy-config.js', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const origin = config.proxyOrigin || requestOrigin(req).origin;
    res.type('application/javascript').send(`window.AETHER_PROXY_CONFIG=${JSON.stringify({ appOrigin: config.appOrigin || origin, proxyOrigin: origin, version })};`);
  });

  app.use('/uv/', (req, res, next) => { if (req.path === '/sw.js') res.setHeader('Service-Worker-Allowed', '/'); next(); }, express.static(join(ROOT, 'public', 'uv')));
  app.use('/uv/', express.static(uvPath));
  app.use('/baremux/', express.static(baremuxPath));
  app.use('/epoxy/', express.static(epoxyPath));
  app.use('/epoxy-v3/', express.static(packageDir('@mercuryworkshop/epoxy-transport-v3')));
  app.use('/scramjet/', express.static(scramjetPath));
  app.use('/controller/', express.static(packageDir('@mercuryworkshop/scramjet-controller')));
  app.use('/utils/', express.static(packageDir('@mercuryworkshop/scramjet-utils')));
  app.use('/libcurl/', express.static(packageDir('@mercuryworkshop/libcurl-transport')));

  app.get('/rammerhead.js', (req, res) => {
    const accepted = req.acceptsEncodings('br', 'gzip', 'identity');
    const encoding = ['br', 'gzip'].includes(accepted) ? accepted : 'identity';
    const body = clientBodies[encoding];
    res.vary('Accept-Encoding');
    res.type('application/javascript');
    res.set({ 'Cache-Control': 'no-cache', ETag: `W/"rh-storage-v1-${digest}-${encoding}"`, 'Cross-Origin-Resource-Policy': 'same-origin', 'Content-Length': String(body.length) });
    if (encoding !== 'identity') res.setHeader('Content-Encoding', encoding);
    if (req.fresh) { res.removeHeader('Content-Length'); return res.status(304).end(); }
    if (req.method === 'HEAD') return res.end();
    return res.end(body);
  });

  app.get('/scramjet-sw.js', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Service-Worker-Allowed', '/');
    res.type('application/javascript').send(`
      importScripts('/controller/controller.sw.js?v=${version}');
      addEventListener('fetch', event => {
        if ($scramjetController.shouldRoute(event)) event.respondWith($scramjetController.route(event));
      });
    `);
  });

  async function authorizeUpgrade(req) {
    const token = sessionToken(req);
    const session = token ? await accounts.validateSession(token) : null;
    return authorizeBrowserUpgrade({
      session,
      browserEnabled: !flags || flags.get().browser,
      origin: req.headers.origin || '',
      expectedOrigin: config.proxyOrigin || config.appOrigin,
    });
  }

  async function handleUpgrade(req, socket, head) {
    const ip = clientIP(req);
    if (!upgradeLimits.take(ip) || (proxyConnections.get(ip) || 0) >= 16 || proxyConnectionCount >= 256) {
      socket.write('HTTP/1.1 429 Too Many Requests\r\nConnection: close\r\n\r\n');
      return socket.destroy();
    }
    const authorization = await authorizeUpgrade(req);
    if (!authorization.ok) {
      const reason = authorization.status === 401 ? 'Unauthorized' : 'Forbidden';
      socket.write(`HTTP/1.1 ${authorization.status} ${reason}\r\nConnection: close\r\n\r\n`);
      return socket.destroy();
    }
    proxyConnections.set(ip, (proxyConnections.get(ip) || 0) + 1);
    proxyConnectionCount++;
    socket.on('data', chunk => { if (!inboundBytes.take(ip, chunk.length)) socket.destroy(); });
    const write = socket.write;
    socket.write = function (chunk, encoding, ...args) {
      if (!countOutbound(ip, chunk, encoding)) { socket.destroy(); return false; }
      return write.call(this, chunk, encoding, ...args);
    };
    const lifetime = setTimeout(() => socket.destroy(), 60 * 60 * 1000); lifetime.unref();
    socket.setTimeout(5 * 60 * 1000, () => socket.destroy());
    socket.once('close', () => {
      clearTimeout(lifetime); proxyConnectionCount--;
      const count = (proxyConnections.get(ip) || 1) - 1;
      if (count) proxyConnections.set(ip, count); else proxyConnections.delete(ip);
    });
    let pathname;
    try { pathname = new URL(req.url, 'http://localhost').pathname; } catch { return socket.destroy(); }
    if (pathname === '/wisp/' || pathname.startsWith('/wisp/')) {
      if (pathname !== '/wisp/') return socket.destroy();
      return wispWSS.handleUpgrade(req, socket, head, async ws => {
        ws.binaryType = 'arraybuffer';
        try {
          const connection = new wisp.ServerConnection(ws, '/wisp/', { wisp_version: req.headers['sec-websocket-protocol'] ? 2 : 1 });
          await connection.setup(); await connection.run();
        } catch { ws.close(); }
      });
    }
    if (bare.shouldRoute(req)) return bare.routeUpgrade(req, socket, head);
    if (rammerhead.shouldRouteRh(req)) return rammerhead.routeRhUpgrade(rammerheadServer, req, socket, head);
    socket.end();
  }

  const owns = pathname => isEnginePath(pathname) || isViewerPath(pathname);

// Strip COEP from Rammerhead responses to prevent require-corp from breaking
// cross-origin assets (images, fonts) in the proxied iframe. Upstream sites like
// Poki send COEP: require-corp which blocks every cross-origin resource load.
function stripCoep(headers) {
  if (headers['cross-origin-embedder-policy']) delete headers['cross-origin-embedder-policy'];
  if (headers['Cross-Origin-Embedder-Policy']) delete headers['Cross-Origin-Embedder-Policy'];
  return headers;
}

  return {
    app,
    owns,
    isEnginePath,
    isViewerPath,
    boundProxyResponse,
    handleUpgrade,
    bareShouldRoute: req => bare.shouldRoute(req),
    rammerheadShouldRoute: req => rammerhead.shouldRouteRh(req),
    routeBare: (req, res) => bare.routeRequest(req, res),
    routeRammerhead: (req, res) => {
      const originalWriteHead = res.writeHead;
      res.writeHead = function(statusCode, statusMessage, headers) {
        if (typeof statusMessage === 'object') {
          headers = statusMessage;
          statusMessage = undefined;
        }
        if (headers) stripCoep(headers);
        return originalWriteHead.call(this, statusCode, statusMessage, headers);
      };
      return rammerhead.routeRhRequest(rammerheadServer, req, res);
    },
    sessionLimits,
    globalSessions,
    destinations,
  };
}

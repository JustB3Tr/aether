import { createServer } from 'node:http';
import { pathToFileURL } from 'node:url';
import { loadConfig, VERSION } from './server/config.js';
import { createAether } from './server/app.js';

export async function startAether({ config = loadConfig(), port, host = '0.0.0.0' } = {}) {
  // The proxy packages are optional so a slim image can omit them. When present,
  // the browser is mounted for local and hosted deployments alike; every viewer,
  // engine and upgrade request still requires an account session.
  let createProxy;
  try {
    ({ createProxy } = await import('./server/proxy.js'));
  } catch (error) {
    console.warn(`Browser proxy unavailable: ${error.message}`);
  }
  const aether = await createAether(config, { createProxy });
  const server = createServer((req, res) => {
    void (async () => {
      const pathname = (() => { try { return new URL(req.url, 'http://localhost').pathname; } catch { return '/'; } })();
      const proxy = aether.proxy;
      const proxyRequest = proxy && (proxy.owns(pathname) || proxy.bareShouldRoute(req) || proxy.rammerheadShouldRoute(req));
      // The local browser is an account feature and is gated the same way on a
      // hosted deployment.
      if (proxyRequest) {
        const cookies = aether.auth.parseCookies(req.headers.cookie);
        const token = cookies[aether.auth.sessionCookieName(req)];
        const session = token ? await aether.accounts.validateSession(token) : null;
        if (!session) {
          res.statusCode = 401;
          res.setHeader('Content-Type', 'text/plain; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.setHeader('X-Content-Type-Options', 'nosniff');
          res.setHeader('Referrer-Policy', 'same-origin');
          res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
          res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
          res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
          res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'");
          return res.end('Sign in to use the Aether Browser');
        }
      }
      if (proxy && proxy.isEnginePath(pathname)) proxy.boundProxyResponse(req, res);
      // The Express route serves the patched Rammerhead client; the RH server's own
      // copy must not answer first.
      if (proxy && ['GET', 'HEAD'].includes(req.method) && req.url.split('?')[0] === '/rammerhead.js') return aether.app(req, res);
      if (proxy && proxy.bareShouldRoute(req)) return proxy.routeBare(req, res);
      if (proxy && proxy.rammerheadShouldRoute(req)) {
        // No forced COEP here. Rammerhead proxies keep third-party asset URLs
        // absolute; require-corp on the proxied document blocks every one of those
        // responses (ERR_BLOCKED_BY_RESPONSE.NotSameOriginAfterDefaultedToSameOriginByCoep),
        // so game sites load with missing images and fonts.
        return proxy.routeRammerhead(req, res);
      }
      aether.app(req, res);
    })().catch(error => {
      console.error('[request]', error.message);
      if (!res.headersSent) res.statusCode = 503;
      res.end('Aether request could not be completed');
    });
  });

  server.on('upgrade', (req, socket, head) => {
    const proxy = aether.proxy;
    if (!proxy) {
      socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
      return socket.destroy();
    }
    proxy.handleUpgrade(req, socket, head).catch(error => {
      console.error('[upgrade]', error.message);
      if (!socket.destroyed) socket.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n');
    });
  });

  server.keepAliveTimeout = 65_000;
  server.headersTimeout = 70_000;
  const listenPort = port ?? config.port;
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(listenPort, host, resolve);
  });
  return {
    server, aether,
    close: () => new Promise(resolve => { server.closeAllConnections?.(); server.close(() => resolve()); }),
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const config = loadConfig();
  const started = await startAether({ config });
  console.log(`Aether v${VERSION} (${config.deployment}) on :${config.port}`);
  if (started.aether.proxy) console.log('Browser proxy stack: authenticated');
  console.log(`Users dir: ${config.usersDir}`);
  const shutdown = async signal => {
    console.log(`\n${signal}: shutting down`);
    await started.aether.accounts.persistSessions(true).catch(() => {});
    await started.aether.analytics.flush().catch(() => {});
    await started.aether.audit.flush().catch(() => {});
    await started.close();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

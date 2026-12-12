import express from 'express';
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { basename, join } from 'node:path';
import { isIP } from 'node:net';
import { ROOT, VERSION } from './config.js';
import { createAccounts } from './accounts.js';
import { createProfileService } from './profile.js';
import { createCatalog } from './catalog.js';
import { createAuth } from './auth.js';
import { createAdminService } from './admin.js';
import { createReportService } from './reports.js';
import { createAnalytics } from './analytics.js';
import { createAuditLog } from './audit.js';
import { createFlags } from './flags.js';
import { createArtworkService } from './artwork.js';
import { soundArtSVG, soundArtETag } from './sound-art.js';
import { staticFiles } from './static.js';
import { TokenBuckets } from '../security/public-guard.js';
import { verifyAccessAssertion } from '../security/cloudflare-access.js';

const normalizeIP = value => String(value || '').replace(/^::ffff:/, '');

export async function createAether(config, { createProxy } = {}) {
  const gamesData = JSON.parse(readFileSync(join(ROOT, 'data', 'games.json'), 'utf8'));
  const audit = createAuditLog({ usersDir: config.usersDir });
  const accounts = createAccounts({ usersDir: config.usersDir, sessionDays: config.sessionDays, audit: audit.record });
  await accounts.initialize();
  const profiles = createProfileService({ usersDir: config.usersDir });
  await profiles.initialize();
  const analytics = createAnalytics({ usersDir: config.usersDir });
  await analytics.initialize();
  const reports = createReportService({ usersDir: config.usersDir });
  await reports.initialize();
  const flags = createFlags({ usersDir: config.usersDir });
  await flags.initialize();

  const trustedProxyIPs = new Set(['127.0.0.1', '::1', ...config.trustedProxyIPs].map(normalizeIP));
  for (const address of trustedProxyIPs) if (!isIP(address)) throw new Error('AETHER_TRUSTED_PROXY_IPS must contain exact IP addresses');
  const trustedPeer = req => trustedProxyIPs.has(normalizeIP(req.socket.remoteAddress));
  const clientIP = req => trustedPeer(req) && isIP(String(req.headers['cf-connecting-ip'] || ''))
    ? normalizeIP(req.headers['cf-connecting-ip']) : normalizeIP(req.socket.remoteAddress) || 'unknown';
  const requestOrigin = req => {
    const host = req.headers.host;
    if (!host || /[\s\\/?#]/.test(host)) throw new Error('Invalid request host');
    const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim().toLowerCase();
    const protocol = (trustedPeer(req) && forwardedProto === 'https') || req.socket.encrypted ? 'https:' : 'http:';
    return new URL(`${protocol}//${host}`);
  };
  const localHealthRequest = req => {
    const address = req.socket.remoteAddress || '';
    return ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(address) &&
      ['localhost', '127.0.0.1', '[::1]'].includes(String(req.headers.host || '').split(':')[0].replace(/^\[|\]$/g, '').toLowerCase());
  };

  // The browser proxy is available whenever its packages are installed. It never
  // answers anonymously: proxy.js validates a session for every viewer, engine and
  // upgrade request, and the admin "browser" flag can disable it entirely.
  let proxy = null;
  if (createProxy) {
    proxy = createProxy({ config, accounts, flags, version: VERSION, security: { clientIP, trustedPeer, requestOrigin } });
  }

  const catalog = createCatalog({
    gamesData, usersDir: config.usersDir, deployment: config.deployment,
    proxyAvailable: Boolean(proxy),
  });
  await catalog.initialize();

  const auth = createAuth({ config, accounts, profiles, audit: audit.record, analytics, flags, clientIP, requestOrigin });
  const admin = createAdminService({
    config, accounts, profiles, catalog, reports, analytics, audit, flags,
    requireAdmin: auth.requireAdmin, requireCsrf: auth.requireCsrf, requireReauth: auth.requireReauth,
  });
  const artwork = createArtworkService({
    allowedURLs: new Set(catalog.allItems().flatMap(item => {
      if (typeof item.logo !== 'string' || !/^https?:\/\//i.test(item.logo)) return [];
      try { const url = new URL(item.logo); if (url.username || url.password) return []; url.hash = ''; return [url.href]; } catch { return []; }
    })),
    allowedHosts: new Map(catalog.allItems().flatMap(item => {
      if (typeof item.logo !== 'string' || !/^https?:\/\//i.test(item.logo)) return [];
      try { const url = new URL(item.logo); if (url.username || url.password) return []; url.hash = ''; return [[url.href, url.hostname]]; } catch { return []; }
    })),
  });

  const app = express();
  app.disable('x-powered-by');
  const apiLimits = new TokenBuckets({ capacity: 300, perSecond: 20 });
  const writeLimits = new TokenBuckets({ capacity: 60, perSecond: 2 });
  const reportLimits = new TokenBuckets({ capacity: 6, perSecond: 6 / 3600 });

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'same-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    if (!req.path.startsWith('/api/') && req.path !== '/health' &&
        req.method === 'GET' && req.accepts('html') && !req.path.includes('.')) {
      // Only HTML documents get the shell CSP. Worker scripts (for example
      // /baremux/worker.js) enforce their own response CSP and legitimately need eval,
      // so attaching this policy to every asset would break the local browser.
      // The proxy viewer route replaces this with its own frame-ancestors policy.
      res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' https: http: data: blob:; font-src 'self'; connect-src 'self'; frame-src 'self' https: http: blob:; media-src 'self' https: http:; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'");
    }
    // HSTS only makes sense on HTTPS responses; browsers ignore it over plain
    // HTTP. Gate on the actual transport (direct TLS or a TLS-terminating proxy)
    // rather than NODE_ENV, so an HTTPS deployment always sends it.
    if (req.socket.encrypted || String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https') {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    next();
  });

  // Origin enforcement. A local deployment may give the proxy its own origin; a
  // hosted deployment serves the app and the proxy from the same origin.
  app.use((req, res, next) => {
    if (localHealthRequest(req)) return next();
    let origin;
    try { origin = requestOrigin(req).origin; } catch { return res.status(400).send('Invalid request host'); }
    if (!proxy) {
      if (config.appOrigin && origin !== config.appOrigin) return res.status(421).send('Unknown Aether origin');
      return next();
    }
    const pathname = req.path;
    const proxyRequest = proxy.owns(pathname) || proxy.bareShouldRoute(req) || proxy.rammerheadShouldRoute(req);
    const proxyOrigin = config.proxyOrigin || config.appOrigin;
    if (proxyRequest && proxyOrigin && origin !== proxyOrigin) return res.status(421).send('Unknown Aether proxy origin');
    if (!proxyRequest && config.appOrigin && origin !== config.appOrigin) return res.status(421).send('Unknown Aether origin');
    next();
  });

  if (config.accessMode === 'access') {
    app.use(async (req, res, next) => {
      if (localHealthRequest(req)) return next();
      const assertion = req.headers['cf-access-jwt-assertion'];
      const audience = config.proxyOrigin && new URL(requestOrigin(req).origin).origin === config.proxyOrigin ? config.proxyAccessAudience : config.appAccessAudience;
      if (!await verifyAccessAssertion(assertion, { teamDomain: config.accessTeamDomain, audience })) {
        res.statusCode = 401;
        res.setHeader('Cache-Control', 'no-store');
        return res.end('Cloudflare Access authorization required');
      }
      next();
    });
  }

  app.use(auth.attachSession);

  // Maintenance mode blocks everyone except administrators and the endpoints needed
  // to sign in and read health.
  app.use((req, res, next) => {
    if (!flags.get().maintenance) return next();
    if (req.auth?.account?.roles?.includes('admin')) return next();
    if (req.path === '/health' || req.path.startsWith('/api/auth/') || req.path.startsWith('/api/admin/')) return next();
    if (req.path.startsWith('/styles/') || req.path.startsWith('/assets/') || req.path.startsWith('/fonts/')) return next();
    if (req.path.startsWith('/api/')) return res.status(503).json({ error: 'Aether is in maintenance mode', maintenance: true });
    if (req.method === 'GET' && !req.path.startsWith('/api/')) {
      res.status(503).type('html').send('<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Aether maintenance</title><style>html{color-scheme:dark}body{background:#0b0b0c;color:#e8e8ea;font:16px/1.6 system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0}main{max-width:34rem;padding:2rem}h1{font-weight:500;letter-spacing:-.02em}p{color:#9a9aa0}</style><main><h1>Aether is undergoing maintenance</h1><p>The library and player will return shortly. Administrators can sign in to manage the instance.</p><p><a href="/#auth" style="color:inherit">Sign in</a></p></main></html>');
      return;
    }
    next();
  });

  app.get('/health', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const local = localHealthRequest(req);
    const body = { ok: true, version: VERSION, deployment: config.deployment, uptime: Math.round(process.uptime()) };
    if (local) {
      const storage = await profiles.storageStats().catch(() => null);
      body.accounts = await accounts.countAccounts().catch(() => null);
      body.profiles = storage?.profiles ?? null;
      body.maintenance = flags.get().maintenance;
    }
    res.json(body);
  });

  app.get('/aether-config.js', (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const payload = {
      version: VERSION,
      deployment: config.deployment,
      hosted: config.hosted,
      proxyEnabled: Boolean(proxy),
      googleEnabled: Boolean(config.googleClientId && config.googleClientSecret),
      emailDelivery: Boolean(config.smtpUrl),
      maintenance: flags.get().maintenance,
      browserEnabled: flags.get().browser,
      registrationsEnabled: flags.get().registrations,
    };
    res.type('application/javascript').send(`window.AETHER_CONFIG=${JSON.stringify(payload)};`);
  });

  // ---- API gate ----
  // Top-level GET navigations that carry their own token/state validation (email
  // verification, OIDC callback) are allowed to arrive cross-site from webmail or Google.
  // Inside app.use('/api', ...) Express strips the mount prefix from req.path,
  // so compare the full original URL instead.
  const crossSiteExempt = req => ['GET', 'HEAD'].includes(req.method) &&
    ['/api/auth/verify-email', '/api/auth/oidc/google/callback'].includes(String(req.originalUrl).split('?')[0]);
  app.use('/api', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    if (!auth.sameOrigin(req) && !crossSiteExempt(req)) return res.status(403).json({ error: 'API requests must come from this Aether origin' });
    if (req.headers['sec-fetch-site'] === 'cross-site' && !crossSiteExempt(req)) return res.status(403).json({ error: 'Cross-site API requests are blocked' });
    const ip = clientIP(req);
    if (!apiLimits.take(ip)) return res.status(429).json({ error: 'Request limit reached. Try again shortly' });
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
      if (req.headers['x-aether-request'] !== '1') return res.status(403).json({ error: 'Aether request header is required' });
      if (!writeLimits.take(ip)) return res.status(429).json({ error: 'Write limit reached. Try again shortly' });
    }
    if (req.method === 'OPTIONS') { res.setHeader('Allow', 'GET,HEAD,POST,PATCH,DELETE,OPTIONS'); return res.sendStatus(204); }
    next();
  }, express.json({ limit: '9mb' }));

  app.use('/api/auth', auth.router);
  app.use('/api/admin', admin.router);

  app.get('/api/games', (req, res) => {
    const kind = req.query.kind === 'app' ? 'app' : req.query.kind === 'game' ? 'game' : undefined;
    res.setHeader('Cache-Control', 'public, max-age=60, stale-while-revalidate=600');
    res.json({ version: VERSION, deployment: config.deployment, summary: catalog.summary(), games: catalog.publicItems({ kind }) });
  });

  app.get('/api/games/:id', (req, res) => {
    const item = catalog.get(req.params.id);
    if (!item || item.availability === 'quarantined') return res.status(404).json({ error: 'Game not found' });
    res.json({ game: item });
  });

  app.get('/api/artwork', (req, res, next) => artwork.handle(req, res).catch(next));

  // Licensed meme-pack audio from media/meme. These files are never static assets:
  // only a signed-in (invited) user can fetch them, by exact filename.
  const memeDirectory = join(ROOT, 'media', 'meme');
  const memeFiles = new Set(await readdir(memeDirectory).catch(() => []));
  app.get('/api/sounds/:file', auth.requireAuth, (req, res) => {
    const file = req.params.file;
    if (!memeFiles.has(file) || !/\.mp3$/i.test(file)) return res.status(404).json({ error: 'Sound not found' });
    res.setHeader('Cache-Control', 'private, max-age=86400');
    res.type('audio/mpeg');
    return res.sendFile(join(memeDirectory, file));
  });

  // Cover art for a sound pad. It is deterministic from the id and stateless, so any
  // number of pads renders without storing files. It deliberately lives outside /api:
  // a page can request hundreds of tiles, and the API limiter/cache policy is tuned for
  // JSON calls, not images. Ids are public in the bundled manifests, so this needs no
  // auth and can be cached at the edge for a week.
  app.get('/sound-art/:id', (req, res) => {
    const id = String(req.params.id || '');
    if (!/^[A-Za-z0-9._-]{1,80}$/.test(id)) return res.status(404).json({ error: 'Sound not found' });
    const etag = soundArtETag(id);
    res.setHeader('ETag', etag);
    res.setHeader('Cache-Control', 'public, max-age=604800, immutable');
    if (req.headers['if-none-match'] === etag) return res.status(304).end();
    res.type('image/svg+xml');
    return res.send(soundArtSVG(id));
  });

  // Owner-only private sound manifest. In a hosted artifact (or without local private
  // files) this is an empty module, so the client stays quiet and ships no private audio.
  app.get('/sounds/private/manifest.js', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.type('application/javascript');
    const file = join(ROOT, 'public', 'sounds', 'private', 'manifest.js');
    if (config.hosted || !existsSync(file)) return res.send('export default [];\n');
    return res.send(readFileSync(file, 'utf8'));
  });

  // ---- Locally mirrored games ----
  // aether/local/games/<id>/ holds a copy pulled by tools/mirror-games.mjs, so a
  // mirrored title runs same-origin with no proxy in the path. Mirrors are
  // third-party code: they need inline script/style, eval (Unity) and outbound
  // calls to their own CDN and telemetry, so those are allowed explicitly.
  const localGamesDirectory = join(ROOT, 'aether', 'local', 'games');
  const localGameCsp = [
    "default-src 'self' data: blob:",
    "script-src 'self' 'unsafe-inline' 'unsafe-eval' data: blob: https:",
    "style-src 'self' 'unsafe-inline' data: https:",
    "img-src 'self' data: blob: https: http:",
    "media-src 'self' data: blob: https:",
    "font-src 'self' data: https:",
    "connect-src 'self' data: blob: https: wss:",
    "worker-src 'self' blob:",
    "frame-src 'self'",
    "object-src 'self' data: blob:",
    "base-uri 'self'",
    "form-action 'self'"
  ].join('; ');
  app.get('/local-games/:id', (req, res, next) => {
    if (req.path.endsWith('/')) return next();
    res.redirect(301, `/local-games/${req.params.id}/`);
  });
  app.use('/local-games', (req, res, next) => {
    res.setHeader('Content-Security-Policy', localGameCsp);
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  }, (req, res, next) => {
    if (config.hosted) return auth.requireAuth(req, res, next);
    next();
  }, express.static(localGamesDirectory, {
    index: 'index.html',
    extensions: ['html'],
    maxAge: '1h',
    fallthrough: true,
    redirect: false,
    setHeaders: (res, filePath) => {
      // Brotli payloads are decompressed by the game's own loader; a .js.br is
      // executed as script, so label it as such rather than by its outer suffix.
      if (/\.js\.br$/i.test(filePath)) res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
      else if (/\.br$/i.test(filePath)) res.setHeader('Content-Type', 'application/octet-stream');
    }
  }),
  // Unity builds derive paths by concatenating fragments ("Build" + "_root/x"),
  // and a copy repaired twice can end up as "Build_root_root/x". Rather than chase
  // every combination with rewrites, fall back to the file's basename inside the
  // game directory and its known sub-directories.
  (req, res, next) => {
    const segments = req.path.split('/').filter(Boolean);
    const gameId = segments[0];
    const base = basename(req.path);
    if (!gameId || !base || !/^[a-zA-Z0-9._-]+$/.test(base)) return next();

    const gameDir = join(localGamesDirectory, gameId);
    if (!existsSync(gameDir)) return next();

    // Some mirror rewrites repeated "_root" in a directory name. Try the
    // original relative path with that segment corrected before basename
    // fallback, which cannot find files nested several directories deep.
    if (/^[a-zA-Z0-9_-]+$/.test(gameId) && segments.slice(1).every(part => /^[a-zA-Z0-9._-]+$/.test(part) && part !== '.' && part !== '..')) {
      const corrected = segments.slice(1).map(part => part.replace(/^(?:_root){2,}$/, '_root'));
      if (corrected.some((part, index) => part !== segments[index + 1])) {
        const candidate = join(gameDir, ...corrected);
        if (existsSync(candidate) && statSync(candidate).isFile()) return res.sendFile(candidate);
      }
    }

    const direct = [join(gameDir, base), join(gameDir, 'Build', base), join(gameDir, 'build', base), join(gameDir, '_root', base)];
    for (const candidate of direct) {
      if (existsSync(candidate) && statSync(candidate).isFile()) return res.sendFile(candidate);
    }
    try {
      for (const child of readdirSync(gameDir, { withFileTypes: true })) {
        if (!child.isDirectory()) continue;
        const nested = join(gameDir, child.name, base);
        if (existsSync(nested) && statSync(nested).isFile()) return res.sendFile(nested);
      }
    } catch { /* fall through to 404 */ }

    // A missing asset must 404, not fall through to the SPA shell.
    return res.status(404).type('text/plain').send('Not found in this local copy');
  });

  // ---- Profile and sync ----
  app.get('/api/profile', auth.requireAuth, async (req, res, next) => {
    try {
      const profile = await profiles.ensureProfile(req.auth.account);
      res.json({ profile: { ...profile, saves: profile.saves }, account: accounts.publicAccount(req.auth.account) });
    } catch (error) { next(error); }
  });

  app.post('/api/profile/sync', auth.requireAuth, auth.requireCsrf, async (req, res, next) => {
    try {
      const { changes, clientId } = req.body || {};
      const result = await profiles.applyChanges(req.auth.account.profileId, changes, clientId);
      res.json({
        ok: true,
        applied: result.applied,
        rejected: result.rejected,
        saves: result.profile.saves,
        saveMeta: result.profile.saveMeta,
        updated: result.profile.updated,
        conflictRule: 'newest per-key updatedAt wins; equal timestamps keep the server value',
      });
    } catch (error) { next(error); }
  });

  app.post('/api/profile/import', auth.requireAuth, auth.requireCsrf, async (req, res, next) => {
    try {
      const summary = await profiles.claimLegacy(req.auth.account, req.body?.recoveryKey, { dryRun: Boolean(req.body?.dryRun) });
      if (!req.body?.dryRun) audit.record({ action: 'profile.legacy_imported', actor: req.auth.account.id, target: req.auth.account.profileId, detail: { imported: summary.imported, skipped: summary.skipped } });
      res.json(summary);
    } catch (error) { next(error); }
  });

  app.get('/api/profile/export', auth.requireAuth, async (req, res, next) => {
    try {
      const profile = await profiles.ensureProfile(req.auth.account);
      res.setHeader('Content-Disposition', `attachment; filename="aether-profile-${profile.uuid}.json"`);
      res.setHeader('Cache-Control', 'no-store');
      res.json({ exportedAt: new Date().toISOString(), schemaVersion: profile.schemaVersion || 3, profile });
    } catch (error) { next(error); }
  });

  app.delete('/api/profile', auth.requireAuth, auth.requireCsrf, auth.requireReauth, async (req, res, next) => {
    try {
      if (req.body?.confirm !== 'CLEAR') throw Object.assign(new Error('Type CLEAR to confirm'), { status: 400, expose: true });
      await profiles.clearProfile(req.auth.account.profileId);
      audit.record({ action: 'profile.cleared', actor: req.auth.account.id, target: req.auth.account.profileId });
      res.json({ ok: true });
    } catch (error) { next(error); }
  });

  // ---- Reports and aggregate events ----
  app.post('/api/reports', auth.requireAuth, auth.requireCsrf, async (req, res, next) => {
    try {
      if (!reportLimits.take(clientIP(req))) return res.status(429).json({ error: 'Report limit reached. Try again later' });
      const report = await reports.add({ gameId: req.body?.gameId, reason: req.body?.reason, details: req.body?.details, accountId: req.auth.account.id });
      audit.record({ action: 'report.created', actor: req.auth.account.id, target: report.gameId, detail: { reportId: report.id, reason: report.reason } });
      res.status(201).json({ ok: true, report: { id: report.id, status: report.status } });
    } catch (error) { next(error); }
  });

  app.post('/api/events/launch', auth.requireAuth, auth.requireCsrf, (req, res) => {
    analytics.gameLaunch(String(req.body?.gameId || '').slice(0, 120));
    res.json({ ok: true });
  });

  if (proxy) app.use(proxy.app);

  app.use((req, res, next) => {
    // A build without the proxy packages must not serve the viewer or engine files
    // that still exist in the repository for local deployment.
    if (proxy) return next();
    if (/^\/(?:uv|bare|baremux|epoxy|epoxy-v3|scramjet|controller|utils|libcurl|service|service-sj|wisp)(?:\/|$)/.test(req.path) ||
        ['/proxy-viewer', '/proxy-viewer.html', '/proxy-viewer.js', '/proxy-viewer.css', '/aether-proxy-config.js', '/rammerhead.js', '/scramjet-sw.js'].includes(req.path)) {
      return res.status(404).type('text').send('Not found');
    }
    next();
  });

  app.use(staticFiles(join(ROOT, 'public')));

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Unknown API route' }));

  // The client uses hash routing, so only the root document needs the shell.
  // Returning index.html for arbitrary paths made scanners see 200 responses
  // for probes like /server or /about and generated needless traffic.
  const shellPaths = new Set(['/', '/index.html']);
  app.use((req, res, next) => {
    if (req.method !== 'GET' || !req.accepts('html') || !shellPaths.has(req.path)) return next();
    res.sendFile(join(ROOT, 'public', 'index.html'));
  });

  app.use((req, res) => {
    if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'Unknown API route' });
    res.status(404).type('html').send('<!doctype html><html lang="en"><meta charset="utf-8"><title>Not found</title><body style="font:16px system-ui;padding:2rem"><h1>Not found</h1><p>This address does not exist in Aether.</p><p><a href="/">Return to Aether</a></p></body></html>');
  });

  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const status = Number(error.status) || 500;
    let message = error.expose ? error.message : 'The request could not be completed';
    if (error.type === 'entity.too.large') message = 'Request body exceeds the 9 MiB limit';
    if (error.type === 'entity.parse.failed') message = 'Request body must contain valid JSON';
    if (status >= 500 && !error.expose) console.error('[request]', error.code || error.message);
    if (req.path.startsWith('/api/')) return res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
    if (proxy && proxy.owns(req.path)) return res.status(status).type('text').send(message);
    res.status(status >= 400 && status < 600 ? status : 500).type('html').send(`<!doctype html><html lang="en"><meta charset="utf-8"><title>Aether error</title><body style="font:16px system-ui;padding:2rem"><h1>${status === 404 ? 'Not found' : 'Something went wrong'}</h1><p>${message.replace(/[<>&]/g, '')}</p><p><a href="/">Return to Aether</a></p></body></html>`);
  });

  return {
    app, accounts, profiles, catalog, analytics, reports, flags, audit, proxy, auth,
    security: { clientIP, trustedPeer, requestOrigin, localHealthRequest },
  };
}

#!/usr/bin/env node
// Audits HTTP security headers, CSP, cookie flags, CORS and error bodies on a
// running Aether instance. Read-only except for one sign-in (and a best-effort
// sign-out) so the session cookie can be inspected.
//
// Usage:
//   node tools/headers-audit.mjs [--base=http://127.0.0.1:15101] [--json]
//
//   --base   Base URL of the instance (default: AETHER_AUDIT_BASE or http://127.0.0.1:15101)
//   --json   Print machine-readable results instead of the report
//
// Credentials (only used for the authenticated checks):
//   AETHER_AUDIT_EMAIL     default: verify@example.test
//   AETHER_AUDIT_PASSWORD  default: Aether-verify-123!
//   AETHER_AUDIT_COOKIE    optional existing Cookie header; skips sign-in when set
//
// Exit code is 1 when a FAIL check fires, 0 otherwise. WARN findings (documented
// drift such as the unauthenticated proxy 401) do not fail the run.

const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) {
  console.log('Usage: node tools/headers-audit.mjs [--base=http://127.0.0.1:15101] [--json]');
  console.log('Credentials: AETHER_AUDIT_EMAIL, AETHER_AUDIT_PASSWORD, AETHER_AUDIT_COOKIE');
  process.exit(0);
}

const baseArg = args.find(arg => arg.startsWith('--base='));
const base = (baseArg ? baseArg.slice('--base='.length) : process.env.AETHER_AUDIT_BASE || 'http://127.0.0.1:15101').replace(/\/+$/, '');
const asJson = args.includes('--json');
const email = process.env.AETHER_AUDIT_EMAIL || 'verify@example.test';
const password = process.env.AETHER_AUDIT_PASSWORD || 'Aether-verify-123!';
const https = base.startsWith('https://');

const probes = [];
const checks = [];
const timeout = 15_000;

async function request(path, { method = 'GET', headers = {}, body, label } = {}) {
  const response = await fetch(base + path, {
    method, headers, body, redirect: 'manual', signal: AbortSignal.timeout(timeout),
  });
  const text = await response.text();
  const responseHeaders = {};
  for (const [name, value] of response.headers) responseHeaders[name.toLowerCase()] = value;
  const setCookie = typeof response.headers.getSetCookie === 'function' ? response.headers.getSetCookie() : [];
  const probe = { path, label: label || path, method, status: response.status, headers: responseHeaders, setCookie, body: text.slice(0, 400) };
  probes.push(probe);
  return probe;
}

function check(name, status, detail) {
  checks.push({ name, status, detail });
}

function header(probe, name) {
  return probe.headers[name.toLowerCase()] || '';
}

function hasNoSniff(probe) {
  return header(probe, 'x-content-type-options').toLowerCase() === 'nosniff';
}

function cspKind(probe) {
  const csp = header(probe, 'content-security-policy');
  if (!csp) return 'none';
  if (csp.includes("default-src 'self'")) return 'shell';
  if (csp.includes('frame-ancestors')) return 'frame-ancestors';
  return 'other';
}

function parseSetCookie(value) {
  const [pair, ...attributes] = value.split(';').map(part => part.trim());
  const index = pair.indexOf('=');
  const flags = {};
  for (const attribute of attributes) {
    const split = attribute.indexOf('=');
    const key = (split < 0 ? attribute : attribute.slice(0, split)).toLowerCase();
    flags[key] = split < 0 ? true : attribute.slice(split + 1);
  }
  return { name: pair.slice(0, index), value: pair.slice(index + 1), flags };
}

function looksLikeLeak(body) {
  return [
    /\n\s+at\s+\S+\s+\(/, /node_modules/, /[A-Za-z]:\\Users\\/, /\/home\/[^\s/]+\//,
    /process\.env/, /passwordHash/i, /BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY/,
  ].some(pattern => pattern.test(body));
}

function pad(value, width) {
  const text = String(value);
  return text.length >= width ? `${text.slice(0, width - 1)}…` : text.padEnd(width);
}

// ---- Probes ----
await request('/');
await request('/app.js');
await request('/api/games');
await request('/api/auth/status');
await request('/health');
const proxyAnonymous = await request('/proxy-viewer');
await request('/api/profile');
await request('/api/nope');
await request('/api/artwork');
await request('/api/auth/login', {
  method: 'POST',
  headers: { 'content-type': 'application/json', 'x-aether-request': '1' },
  body: '{bad',
});
const preflight = await request('/api/games', {
  method: 'OPTIONS',
  headers: { origin: 'https://evil.example', 'access-control-request-method': 'POST' },
});
const hstsProbe = await request('/', { headers: { 'x-forwarded-proto': 'https' }, label: '/ + X-Forwarded-Proto: https' });

// ---- Sign in ----
let cookieHeader = process.env.AETHER_AUDIT_COOKIE || '';
let login = null;
let csrf = null;
if (!cookieHeader) {
  login = await request('/api/auth/login', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-aether-request': '1' },
    body: JSON.stringify({ email, password }),
  });
  cookieHeader = login.setCookie.map(cookie => cookie.split(';')[0]).join('; ');
  try { csrf = JSON.parse(login.body).csrf || null; } catch { /* not JSON */ }
}

const authHeaders = cookieHeader ? { cookie: cookieHeader } : {};
const authenticated = [];
if (cookieHeader) {
  authenticated.push(await request('/api/profile', { headers: authHeaders }));
  authenticated.push(await request('/proxy-viewer', { headers: authHeaders }));
  authenticated.push(await request('/proxy-viewer.js', { headers: authHeaders }));
  authenticated.push(await request('/aether-proxy-config.js', { headers: authHeaders }));
}
const proxyViewer = authenticated.find(probe => probe.path === '/proxy-viewer') || null;

// Best-effort cleanup of the session this run created.
if (login?.status === 200 && csrf) {
  try {
    await request('/api/auth/logout', {
      method: 'POST',
      headers: { ...authHeaders, 'content-type': 'application/json', 'x-aether-request': '1', 'x-aether-csrf': csrf },
      body: '{}',
    });
  } catch { /* keep auditing */ }
}

// ---- Checks ----
const appProbes = probes.filter(probe => probe !== proxyAnonymous);
for (const probe of appProbes) {
  if (!hasNoSniff(probe)) check(`nosniff ${probe.path}`, 'FAIL', 'X-Content-Type-Options is missing');
  if (!header(probe, 'referrer-policy')) check(`referrer-policy ${probe.path}`, 'FAIL', 'Referrer-Policy is missing');
}
if (!hasNoSniff(proxyAnonymous)) {
  check('nosniff unauthenticated /proxy-viewer', 'WARN',
    'raw 401 from server.js bypasses the Express header middleware (also lacks Referrer-Policy, CSP, COOP/CORP)');
}

const htmlProbe = probes.find(probe => probe.path === '/' && probe.method === 'GET');
if (cspKind(htmlProbe) !== 'shell') check('CSP shell document', 'FAIL', 'GET / did not receive the shell CSP');
else if (!header(htmlProbe, 'content-security-policy').includes("frame-ancestors 'none'")) {
  check('CSP frame-ancestors', 'FAIL', 'shell CSP does not set frame-ancestors');
} else check('CSP shell document', 'PASS', 'shell CSP with frame-ancestors \'none\'');

if (proxyAnonymous.status === 401 && cspKind(proxyAnonymous) === 'none') {
  check('CSP proxy 401', 'WARN', 'unauthenticated proxy 401 is plain text with no CSP (CSP not required for text/plain)');
}
if (proxyViewer) {
  const csp = header(proxyViewer, 'content-security-policy');
  if (!csp.includes('frame-ancestors')) check('CSP proxy viewer', 'FAIL', 'authenticated /proxy-viewer has no frame-ancestors');
  else if (!csp.includes('default-src')) {
    check('CSP proxy viewer', 'WARN', 'viewer CSP only restricts framing (no default-src/script-src/object-src)');
  } else check('CSP proxy viewer', 'PASS', csp);
  if (header(proxyViewer, 'cross-origin-resource-policy') !== 'same-origin') {
    check('CORP proxy viewer', 'WARN', `CORP is ${header(proxyViewer, 'cross-origin-resource-policy') || 'missing'} on a document that embeds third-party content`);
  }
}

const hsts = hstsProbe.headers['strict-transport-security'] || '';
if (https && !hsts) check('HSTS', 'FAIL', 'HTTPS base but no Strict-Transport-Security');
else if (!https && hsts) check('HSTS', 'WARN', `HSTS sent over plain HTTP (${hsts}); browsers ignore it, but it reveals production mode`);
else if (!https) check('HSTS', 'PASS', 'absent on http:// (correct; only set when production && TLS)');
else check('HSTS', 'PASS', hsts);

const root = probes.find(probe => probe.path === '/');
const appJs = probes.find(probe => probe.path === '/app.js');
if (!/no-cache/.test(header(root, 'cache-control'))) check('Cache-Control HTML', 'FAIL', `expected no-cache, got ${header(root, 'cache-control') || 'none'}`);
else check('Cache-Control HTML', 'PASS', header(root, 'cache-control'));
if (!/max-age/.test(header(appJs, 'cache-control'))) check('Cache-Control static', 'WARN', `expected a max-age policy, got ${header(appJs, 'cache-control') || 'none'}`);
else check('Cache-Control static', 'PASS', header(appJs, 'cache-control'));

const statusProbe = probes.find(probe => probe.path === '/api/auth/status');
if (header(statusProbe, 'cache-control') !== 'no-store') check('Cache-Control auth status', 'FAIL', 'expected no-store');
else check('Cache-Control auth status', 'PASS', 'no-store');

// Cookies
let cookieReport = null;
if (login?.setCookie.length) {
  cookieReport = parseSetCookie(login.setCookie[0]);
  const flags = cookieReport.flags;
  if (!flags.httponly) check('Cookie HttpOnly', 'FAIL', 'session cookie is not HttpOnly');
  else check('Cookie HttpOnly', 'PASS', cookieReport.name);
  if (String(flags.samesite).toLowerCase() !== 'lax') check('Cookie SameSite', 'FAIL', `expected Lax, got ${flags.samesite}`);
  else check('Cookie SameSite', 'PASS', 'Lax');
  if (flags.path !== '/') check('Cookie Path', 'FAIL', `expected /, got ${flags.path}`);
  else check('Cookie Path', 'PASS', '/');
  if (https && !flags.secure) check('Cookie Secure', 'FAIL', 'HTTPS base but cookie has no Secure');
  else if (!https && flags.secure) check('Cookie Secure', 'WARN', 'Secure over plain HTTP (only expected behind a trusted TLS proxy header)');
  else check('Cookie Secure', 'PASS', https ? 'Secure' : 'absent on http (Secure + __Host- prefix used on https)');
  if (!https && cookieReport.name.startsWith('__Host-')) check('Cookie prefix', 'WARN', '__Host- cookie over plain http');
  else if (https && !cookieReport.name.startsWith('__Host-')) check('Cookie prefix', 'WARN', 'HTTPS session cookie is not __Host- prefixed');
  else if (https) check('Cookie prefix', 'PASS', cookieReport.name);
  else check('Cookie prefix', 'PASS', 'plain aether_session on http (expected)');
} else if (!cookieHeader) {
  check('Cookie Set-Cookie', 'FAIL', `sign-in returned no Set-Cookie (status ${login?.status})`);
} else {
  check('Cookie Set-Cookie', 'PASS', 'AETHER_AUDIT_COOKIE supplied; sign-in skipped');
}

// CORS
const corsHeaders = probes.filter(probe => header(probe, 'access-control-allow-origin'));
if (corsHeaders.length) {
  check('CORS', 'FAIL', `Access-Control-Allow-Origin present on ${corsHeaders.map(probe => probe.path).join(', ')}`);
} else check('CORS', 'PASS', 'no Access-Control-Allow-Origin on any probed response');
if (![403, 400, 421].includes(preflight.status)) {
  check('CORS preflight (foreign origin)', 'WARN', `expected rejection, got ${preflight.status}`);
} else check('CORS preflight (foreign origin)', 'PASS', `${preflight.status}, no ACAO headers`);

// Error bodies
const errorProbes = probes.filter(probe => probe.status >= 400);
const leaks = errorProbes.filter(probe => looksLikeLeak(probe.body));
if (leaks.length) check('Error bodies', 'FAIL', `possible leak in ${leaks.map(probe => `${probe.path} (${probe.status})`).join(', ')}`);
else check('Error bodies', 'PASS', 'no stack traces, filesystem paths or secrets in probed error bodies');

// ---- Report ----
const failures = checks.filter(item => item.status === 'FAIL');
const warnings = checks.filter(item => item.status === 'WARN');

if (asJson) {
  console.log(JSON.stringify({ base, checks, probes }, null, 2));
} else {
  console.log(`Aether header audit -> ${base}`);
  const health = probes.find(probe => probe.path === '/health');
  if (health) console.log(`health: ${health.status} ${health.body.slice(0, 160)}`);
  console.log('');
  console.log('ENDPOINTS');
  console.log(`${pad('path', 26)} ${pad('status', 6)} ${pad('CSP', 15)} ${pad('XCTO', 5)} ${pad('Ref', 4)} ${pad('Perm', 5)} ${pad('HSTS', 5)} ${pad('COOP', 5)} ${pad('CORP', 12)} Cache-Control`);
  for (const probe of probes) {
    console.log([
      pad(`${probe.method === 'GET' ? '' : `${probe.method} `}${probe.label}`, 26),
      pad(probe.status, 6),
      pad(cspKind(probe), 15),
      pad(hasNoSniff(probe) ? 'yes' : 'no', 5),
      pad(header(probe, 'referrer-policy') ? 'yes' : 'no', 4),
      pad(header(probe, 'permissions-policy') ? 'yes' : 'no', 5),
      pad(header(probe, 'strict-transport-security') ? 'yes' : 'no', 5),
      pad(header(probe, 'cross-origin-opener-policy') ? 'yes' : 'no', 5),
      pad(header(probe, 'cross-origin-resource-policy') || '-', 12),
      header(probe, 'cache-control') || '-',
    ].join(' '));
  }

  const shellProbe = probes.find(probe => cspKind(probe) === 'shell');
  if (shellProbe) {
    console.log('');
    console.log('SHELL CSP');
    console.log(`  ${header(shellProbe, 'content-security-policy')}`);
  }
  if (proxyViewer) {
    console.log('PROXY VIEWER CSP');
    console.log(`  ${header(proxyViewer, 'content-security-policy')}`);
  }

  console.log('');
  console.log('SESSION COOKIE');
  if (cookieReport) {
    const flags = cookieReport.flags;
    console.log(`  ${cookieReport.name}  HttpOnly=${Boolean(flags.httponly)}  SameSite=${flags.samesite}  Secure=${Boolean(flags.secure)}  Path=${flags.path}  Max-Age=${flags['max-age'] || 'session'}`);
    console.log(`  observed over ${https ? 'https' : 'http'}${https ? '' : '; code switches to __Host-aether_session + Secure when the request is https (server/auth.js:58-75)'}`);
  } else {
    console.log('  (sign-in skipped or failed)');
  }

  console.log('');
  console.log('ERROR BODIES');
  for (const probe of probes.filter(item => item.status >= 400)) {
    console.log(`  ${pad(probe.status, 4)} ${pad(probe.path, 26)} ${probe.body.replace(/\s+/g, ' ').slice(0, 100)}`);
  }

  console.log('');
  console.log('CHECKS');
  for (const item of checks) console.log(`  ${pad(item.status, 5)} ${pad(item.name, 34)} ${item.detail}`);
  console.log('');
  console.log(`${checks.length - failures.length - warnings.length} pass, ${warnings.length} warn, ${failures.length} fail`);
}

process.exitCode = failures.length ? 1 : 0;

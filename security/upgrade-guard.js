// Authorization for browser-proxy WebSocket upgrades.
//
// The HTTP proxy routes already enforce the account session, the admin browser
// flag and the application/proxy origin. Upgrades bypass Express middleware, so
// they need the same checks here. Keeping this pure makes it testable without
// loading the optional proxy packages.

export function authorizeBrowserUpgrade({ session, browserEnabled = true, origin = '', expectedOrigin = '' }) {
  if (!session) {
    return { ok: false, status: 401, message: 'Sign in to use the Aether Browser' };
  }
  if (!browserEnabled) {
    return { ok: false, status: 403, message: 'The Aether Browser is disabled by the administrator' };
  }
  if (expectedOrigin && String(origin) !== String(expectedOrigin)) {
    return { ok: false, status: 403, message: 'Browser upgrade refused: unexpected origin' };
  }
  return { ok: true, status: 101, message: 'Switching Protocols' };
}

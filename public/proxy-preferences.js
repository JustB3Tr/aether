// An alternate server is another Cove installation. Each one owns its login
// and proxy session. The shell only passes the user's selection in the fragment.
export const engines = [
  ['uv', 'Ultraviolet'],
  ['scramjet', 'Scramjet'],
  ['rammer', 'Rammerhead'],
  ['fern', 'Fern (Scramjet)'],
  // The bundled server supplies Wisp transport, but no standalone Wisp worker.
  ['wisp', 'Standalone Wisp (unavailable)', false],
  ['bare', 'Bare (experimental)'],
];

export const transports = [
  ['libcurl', 'Libcurl over Wisp'],
  ['epoxy', 'Epoxy v3 over Wisp'],
];

export function serverOrigin(value) {
  if (typeof value !== 'string' || !/^https?:\/\/[^\s\\/?#@]+\/?$/i.test(value.trim())) return null;
  try {
    const url = new URL(value.trim());
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.protocol !== 'https:' && !loopback) return null;
    return url.origin;
  } catch {
    return null;
  }
}

export function proxyPreferences(saved, currentOrigin) {
  const origins = Array.isArray(saved?.servers) ? saved.servers.map(serverOrigin) : [];
  const servers = [...new Set(origins.filter(origin => origin && origin !== currentOrigin))];
  const selected = serverOrigin(saved?.server);
  return {
    servers,
    server: servers.includes(selected) ? selected : '',
    engine: engines.some(([id, , enabled = true]) => enabled && id === saved?.engine) ? saved.engine : '',
    transport: transports.some(([id]) => id === saved?.transport) ? saved.transport : 'libcurl',
  };
}

export function otherServerLink(options, gameId, address) {
  const origin = serverOrigin(options.server);
  if (!origin) throw new Error('Choose a valid Cove server');
  const route = gameId ? `play/${encodeURIComponent(gameId)}` : 'browser';
  const query = new URLSearchParams({ engine: options.engine, transport: options.transport });
  if (address) query.set('address', address);
  return `${origin}/#${route}?${query}`;
}

import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { loadConfig } from '../server/config.js';
import { createAether } from '../server/app.js';
import { createProxy } from '../server/proxy.js';

export async function bootAether(env = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'aether-test-'));
  const config = loadConfig({
    NODE_ENV: 'development',
    USERS_DIR: dir,
    PORT: '0',
    ...env,
  });
  const aether = await createAether(config, { createProxy });
  const server = createServer(aether.app);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}`;
  return {
    dir, config, aether, server, base,
    async close() {
      await aether.audit.flush();
      await aether.accounts.persistSessions(true).catch(() => {});
      await aether.analytics.flush().catch(() => {});
      server.closeAllConnections?.();
      await new Promise(resolve => server.close(resolve));
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

export function client(base, initialCookie = '') {
  let cookie = initialCookie;
  async function call(path, { method = 'GET', body, headers = {} } = {}) {
    const merged = { origin: new URL(base).origin, 'x-aether-request': '1', ...headers };
    if (cookie) merged.cookie = cookie;
    if (body !== undefined) merged['content-type'] = 'application/json';
    const response = await fetch(base + path, {
      method, headers: merged, redirect: 'manual',
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const setCookie = response.headers.getSetCookie?.() || [];
    if (setCookie.length) cookie = setCookie.map(value => value.split(';')[0]).join('; ');
    let json = null;
    let text = '';
    try { text = await response.text(); json = JSON.parse(text); } catch {}
    return { status: response.status, json, text, headers: response.headers };
  }
  call.cookie = () => cookie;
  return call;
}

export const PASSWORD = 'correct horse battery staple';

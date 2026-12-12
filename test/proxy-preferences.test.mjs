import test from 'node:test';
import assert from 'node:assert/strict';
import { otherServerLink, proxyPreferences, serverOrigin } from '../public/proxy-preferences.js';

test('server preferences accept HTTPS origins and local development servers', () => {
  assert.equal(serverOrigin(' https://Aether.Example:443/ '), 'https://aether.example');
  for (const origin of ['https://games.example:8040', 'http://127.0.0.1:3000', 'http://localhost:4000', 'http://[::1]:8080']) {
    assert.equal(serverOrigin(origin), origin);
  }
  for (const invalid of [null, {}, 'not a url', 'http://games.example', 'https://user:secret@host', 'https://host\\@other', 'https://host/path', 'https://host?key=test', 'https://host#home', 'wss://host', 'javascript:alert(1)']) {
    assert.equal(serverOrigin(invalid), null);
  }
});

test('loaded preferences never select a removed, invalid or unlisted installation', () => {
  const current = 'https://here.example';
  const saved = {
    servers: [current, 'file:///tmp', 'https://OTHER.example/', 'https://other.example'],
    server: 'https://removed.example', engine: 'unknown', transport: 'unknown',
  };
  assert.deepEqual(proxyPreferences(saved, current), {
    servers: ['https://other.example'], server: '', engine: '', transport: 'libcurl',
  });
  assert.deepEqual(proxyPreferences(null, current), {
    servers: [], server: '', engine: '', transport: 'libcurl',
  });
});

test('server handoff keeps the address and its fragment out of the HTTP request', () => {
  const options = { server: 'https://other.example', engine: 'scramjet', transport: 'epoxy', csrf: 'do-not-copy' };
  const address = 'https://example.test/page?x=1&y=two%20words#details';
  const link = new URL(otherServerLink(options, null, address));
  assert.equal(link.origin, options.server);
  assert.equal(link.pathname, '/');
  assert.equal(link.search, '');
  const [route, params] = link.hash.split('?');
  assert.equal(route, '#browser');
  assert.deepEqual(Object.fromEntries(new URLSearchParams(params)), { engine: 'scramjet', transport: 'epoxy', address });
  assert.equal(otherServerLink(options, 'a/b c'), 'https://other.example/#play/a%2Fb%20c?engine=scramjet&transport=epoxy');
  assert.throws(() => otherServerLink({ server: 'https://bad.example/?token=1' }, 'abc'));
});

test('stored choices normalize origins and fall back from unavailable standalone Wisp', () => {
  const saved = {
    servers: ['https://other.example/'], server: 'https://OTHER.example:443',
    engine: 'wisp', transport: 'wisp',
  };
  assert.deepEqual(proxyPreferences(saved, 'https://here.example'), {
    servers: ['https://other.example'], server: 'https://other.example', engine: '', transport: 'libcurl',
  });
});

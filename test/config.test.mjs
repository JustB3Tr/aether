import test from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig, parseOrigin } from '../server/config.js';

test('hosted production accepts only an app origin and no proxy origin', () => {
  const config = loadConfig({
    NODE_ENV: 'production', AETHER_DEPLOYMENT: 'hosted',
    AETHER_APP_ORIGIN: 'https://aether.example.com',
  });
  assert.equal(config.hosted, true);
  assert.equal(config.appOrigin, 'https://aether.example.com');
  assert.equal(config.proxyOrigin, '');
  assert.throws(() => loadConfig({
    NODE_ENV: 'production', AETHER_DEPLOYMENT: 'hosted',
    AETHER_APP_ORIGIN: 'https://aether.example.com', AETHER_PROXY_ORIGIN: 'https://proxy.example.com',
  }), /must not be configured with a proxy origin/);
  assert.throws(() => loadConfig({ NODE_ENV: 'production', AETHER_DEPLOYMENT: 'hosted' }), /Production requires AETHER_APP_ORIGIN/);
});

test('hosted development allows no origin but still rejects a proxy origin', () => {
  const config = loadConfig({ NODE_ENV: 'development', AETHER_DEPLOYMENT: 'hosted' });
  assert.equal(config.appOrigin, '');
  assert.throws(() => loadConfig({ NODE_ENV: 'development', AETHER_DEPLOYMENT: 'hosted', AETHER_PROXY_ORIGIN: 'http://127.0.0.1:3000' }), /proxy origin/);
});

test('local deployment keeps the two-origin rule', () => {
  const config = loadConfig({ NODE_ENV: 'development', AETHER_DEPLOYMENT: 'local' });
  assert.equal(config.hosted, false);
  assert.equal(loadConfig({ AETHER_DEPLOYMENT: 'local', AETHER_APP_ORIGIN: 'http://localhost:3000', AETHER_PROXY_ORIGIN: 'http://localhost:4000' }).proxyOrigin, 'http://localhost:4000');
  assert.throws(() => loadConfig({ AETHER_DEPLOYMENT: 'local', AETHER_APP_ORIGIN: 'http://localhost:3000' }), /both/);
  assert.throws(() => loadConfig({ AETHER_DEPLOYMENT: 'local', AETHER_APP_ORIGIN: 'http://localhost:3000', AETHER_PROXY_ORIGIN: 'http://localhost:3000' }), /distinct/);
});

test('origin parsing rejects paths, credentials and non-https production origins', () => {
  assert.equal(parseOrigin('https://aether.example.com/', 'X'), 'https://aether.example.com');
  assert.throws(() => parseOrigin('https://aether.example.com/app', 'X'), /origin only/);
  assert.throws(() => parseOrigin('https://user:pass@aether.example.com', 'X'), /origin only|credentials/);
  assert.throws(() => parseOrigin('http://aether.example.com', 'X', { production: true }), /HTTPS/);
});

test('invite lists are parsed and administrators must be allowed', () => {
  const config = loadConfig({ AETHER_DEPLOYMENT: 'hosted', AETHER_ALLOWED_EMAILS: 'A@Example.com, b@example.com', AETHER_ADMIN_EMAILS: 'a@example.com' });
  assert.deepEqual(config.allowedEmails, ['a@example.com', 'b@example.com']);
  assert.deepEqual(config.adminEmails, ['a@example.com']);
  assert.throws(() => loadConfig({ AETHER_DEPLOYMENT: 'hosted', AETHER_ALLOWED_EMAILS: 'a@example.com', AETHER_ADMIN_EMAILS: 'x@example.com' }), /subset/);
  assert.deepEqual(loadConfig({ AETHER_DEPLOYMENT: 'hosted' }).allowedEmails, []);
});

test('port zero and an explicit empty value are handled', () => {
  assert.equal(loadConfig({ AETHER_DEPLOYMENT: 'hosted', PORT: '0' }).port, 0);
  assert.equal(loadConfig({ AETHER_DEPLOYMENT: 'hosted' }).port, 3000);
});

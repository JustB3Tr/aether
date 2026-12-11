import test from 'node:test';
import assert from 'node:assert/strict';
import { loadConfig } from '../server/config.js';

test('session lifetime is clamped to one day through one year', () => {
  assert.equal(loadConfig({ AETHER_DEPLOYMENT: 'hosted', AETHER_SESSION_DAYS: '0' }).sessionDays, 30, 'zero falls back to the default');
  assert.equal(loadConfig({ AETHER_DEPLOYMENT: 'hosted', AETHER_SESSION_DAYS: '-5' }).sessionDays, 1);
  assert.equal(loadConfig({ AETHER_DEPLOYMENT: 'hosted', AETHER_SESSION_DAYS: '400' }).sessionDays, 365);
  assert.equal(loadConfig({ AETHER_DEPLOYMENT: 'hosted', AETHER_SESSION_DAYS: 'not-a-number' }).sessionDays, 30);
  assert.equal(loadConfig({ AETHER_DEPLOYMENT: 'hosted', AETHER_SESSION_DAYS: '7' }).sessionDays, 7);
  assert.equal(loadConfig({ AETHER_DEPLOYMENT: 'hosted' }).sessionDays, 30);
});

test('unknown deployment names are rejected', () => {
  assert.throws(() => loadConfig({ AETHER_DEPLOYMENT: 'cloud' }), /local or hosted/);
  assert.throws(() => loadConfig({ AETHER_DEPLOYMENT: 'LOCAL' }), /local or hosted/, 'names are case sensitive');
});

test('access mode requires a bare team hostname and an audience', () => {
  assert.throws(() => loadConfig({ AETHER_DEPLOYMENT: 'hosted', AETHER_ACCESS_MODE: 'on' }), /off or access/);
  assert.throws(() => loadConfig({ AETHER_DEPLOYMENT: 'hosted', AETHER_ACCESS_MODE: 'access' }), /Access mode requires/);
  assert.throws(() => loadConfig({
    AETHER_DEPLOYMENT: 'hosted', AETHER_ACCESS_MODE: 'access', AETHER_ACCESS_TEAM_DOMAIN: 'team.cloudflareaccess.com',
  }), /Access mode requires/);
  assert.throws(() => loadConfig({
    AETHER_DEPLOYMENT: 'hosted', AETHER_ACCESS_MODE: 'access',
    AETHER_ACCESS_TEAM_DOMAIN: 'team.example.com/path', AETHER_APP_ACCESS_AUDIENCE: 'aud',
  }), /hostname only/);
  const config = loadConfig({
    AETHER_DEPLOYMENT: 'hosted', AETHER_ACCESS_MODE: 'access',
    AETHER_ACCESS_TEAM_DOMAIN: 'https://team.cloudflareaccess.com/', AETHER_APP_ACCESS_AUDIENCE: 'aud',
  });
  assert.equal(config.accessTeamDomain, 'team.cloudflareaccess.com');
  assert.equal(config.appAccessAudience, 'aud');
  assert.equal(config.accessMode, 'access');
});

test('trusted proxy IPs are trimmed and the bootstrap admin email is normalized', () => {
  const config = loadConfig({
    AETHER_DEPLOYMENT: 'hosted',
    AETHER_TRUSTED_PROXY_IPS: ' 127.0.0.1 , , 10.0.0.2 ',
    AETHER_ADMIN_EMAIL: '  Owner@Example.COM ',
  });
  assert.deepEqual(config.trustedProxyIPs, ['127.0.0.1', '10.0.0.2']);
  assert.equal(config.adminEmail, 'owner@example.com');
  assert.deepEqual(loadConfig({ AETHER_DEPLOYMENT: 'hosted' }).trustedProxyIPs, []);
});

test('production local deployments still need both distinct origins', () => {
  assert.throws(() => loadConfig({
    NODE_ENV: 'production', AETHER_DEPLOYMENT: 'local', AETHER_APP_ORIGIN: 'https://app.example.com',
  }), /both/);
  const config = loadConfig({
    NODE_ENV: 'production', AETHER_DEPLOYMENT: 'local',
    AETHER_APP_ORIGIN: 'https://app.example.com', AETHER_PROXY_ORIGIN: 'https://proxy.example.com',
  });
  assert.equal(config.production, true);
  assert.equal(config.hosted, false);
  assert.equal(config.port, 3000);
  assert.equal(loadConfig({ AETHER_DEPLOYMENT: 'hosted', PORT: '' }).port, 3000);
});

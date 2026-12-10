import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const VERSION = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;

const ORIGIN_ONLY = /^[a-z][a-z0-9+.-]*:\/\/[^/?#]+$/i;

export function parseOrigin(value, name, { production = false } = {}) {
  if (!value) return '';
  if (!ORIGIN_ONLY.test(value.replace(/\/$/, ''))) {
    throw new Error(`${name} must be an origin only, for example https://aether.example`);
  }
  const url = new URL(value);
  if (url.username || url.password) throw new Error(`${name} must not contain credentials`);
  if (production && url.protocol !== 'https:') throw new Error(`${name} must use HTTPS in production`);
  return url.origin;
}

export function loadConfig(env = process.env) {
  const production = env.NODE_ENV === 'production';
  const deployment = env.AETHER_DEPLOYMENT || (production ? 'hosted' : 'local');
  if (!['local', 'hosted'].includes(deployment)) {
    throw new Error('AETHER_DEPLOYMENT must be local or hosted');
  }
  const appOrigin = parseOrigin(env.AETHER_APP_ORIGIN, 'AETHER_APP_ORIGIN', { production });
  const proxyOrigin = parseOrigin(env.AETHER_PROXY_ORIGIN, 'AETHER_PROXY_ORIGIN', { production });
  if (deployment === 'hosted') {
    if (proxyOrigin) throw new Error('Hosted deployment must not be configured with a proxy origin');
    if (production && !appOrigin) throw new Error('Production requires AETHER_APP_ORIGIN');
  } else {
    if (Boolean(appOrigin) !== Boolean(proxyOrigin)) {
      throw new Error('Configure both AETHER_APP_ORIGIN and AETHER_PROXY_ORIGIN as distinct origins');
    }
    if (appOrigin && appOrigin === proxyOrigin) {
      throw new Error('AETHER_APP_ORIGIN and AETHER_PROXY_ORIGIN must be distinct');
    }
  }
  const accessMode = env.AETHER_ACCESS_MODE || 'off';
  if (!['off', 'access'].includes(accessMode)) throw new Error('AETHER_ACCESS_MODE must be off or access');
  const accessTeamDomain = String(env.AETHER_ACCESS_TEAM_DOMAIN || '').replace(/^https?:\/\//i, '').replace(/\/$/, '');
  if (accessTeamDomain && !/^[a-z0-9.-]+$/i.test(accessTeamDomain)) throw new Error('AETHER_ACCESS_TEAM_DOMAIN must be a hostname only');
  if (accessMode === 'access' && (!accessTeamDomain || !env.AETHER_APP_ACCESS_AUDIENCE)) {
    throw new Error('Access mode requires AETHER_ACCESS_TEAM_DOMAIN and AETHER_APP_ACCESS_AUDIENCE');
  }
  const adminEmail = String(env.AETHER_ADMIN_EMAIL || '').trim().toLowerCase();
  const parseEmails = value => [...new Set(String(value || '').split(',').map(item => item.trim().toLowerCase()).filter(Boolean))];
  const allowedEmails = parseEmails(env.AETHER_ALLOWED_EMAILS);
  const adminEmails = parseEmails(env.AETHER_ADMIN_EMAILS);
  for (const email of adminEmails) {
    if (allowedEmails.length && !allowedEmails.includes(email)) {
      throw new Error('AETHER_ADMIN_EMAILS must be a subset of AETHER_ALLOWED_EMAILS');
    }
  }
  return {
    production,
    deployment,
    hosted: deployment === 'hosted',
    port: env.PORT === undefined || env.PORT === '' ? 3000 : Number(env.PORT),
    usersDir: env.USERS_DIR ? resolve(env.USERS_DIR) : join(ROOT, 'userdata'),
    appOrigin,
    proxyOrigin,
    accessMode,
    accessTeamDomain,
    appAccessAudience: env.AETHER_APP_ACCESS_AUDIENCE || '',
    proxyAccessAudience: env.AETHER_PROXY_ACCESS_AUDIENCE || '',
    trustedProxyIPs: String(env.AETHER_TRUSTED_PROXY_IPS || '').split(',').map(v => v.trim()).filter(Boolean),
    adminEmail,
    allowedEmails,
    adminEmails,
    googleClientId: env.AETHER_GOOGLE_CLIENT_ID || '',
    googleClientSecret: env.AETHER_GOOGLE_CLIENT_SECRET || '',
    smtpUrl: env.AETHER_SMTP_URL || '',
    mailFrom: env.AETHER_MAIL_FROM || 'Aether <no-reply@localhost>',
    rpName: env.AETHER_RP_NAME || 'Aether',
    sessionDays: Math.min(365, Math.max(1, Number(env.AETHER_SESSION_DAYS) || 30)),
    version: VERSION,
  };
}

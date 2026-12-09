#!/usr/bin/env node
// Offline administrator bootstrap for Aether 6.0. Stop Aether before running this,
// then start it again. This is the recommended path instead of trusting an email
// environment variable on a public instance.
//
//   node tools/bootstrap-admin.mjs owner@example.com
import { join, resolve } from 'node:path';
import { createJsonStore } from '../server/store.js';

const usersDir = process.env.USERS_DIR ? resolve(process.env.USERS_DIR) : join(resolve(import.meta.dirname, '..'), 'userdata');
const email = String(process.argv[2] || '').trim().toLowerCase();
if (!email) {
  console.error('Usage: node tools/bootstrap-admin.mjs <email>');
  process.exit(2);
}
const store = createJsonStore({ root: join(usersDir, 'accounts') });
const ids = await store.listIds();
let found = null;
for (const id of ids) {
  const account = await store.read(id, null);
  if (account?.email === email) found = { id, account };
}
if (!found) {
  console.error(`No account with email ${email}. Create the account in the Aether UI first, stop Aether, then rerun.`);
  process.exit(1);
}
if (found.account.roles.includes('admin')) {
  console.log(`${email} is already an administrator.`);
  process.exit(0);
}
found.account.roles = [...new Set([...found.account.roles, 'admin'])];
found.account.updatedAt = new Date().toISOString();
await store.write(found.id, found.account);
console.log(`Granted admin to ${email} (${found.id}). Start Aether and sign in.`);

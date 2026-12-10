import test from 'node:test';
import assert from 'node:assert/strict';
import { authorizeBrowserUpgrade } from './upgrade-guard.js';

const expectedOrigin = 'https://proxy.example.test';
const session = { id: 'session-1' };

test('browser upgrades require a session, an enabled browser and the expected origin', () => {
  const base = { session, browserEnabled: true, origin: expectedOrigin, expectedOrigin };

  const anonymous = authorizeBrowserUpgrade({ ...base, session: null });
  assert.deepEqual([anonymous.ok, anonymous.status], [false, 401]);

  const disabled = authorizeBrowserUpgrade({ ...base, browserEnabled: false });
  assert.deepEqual([disabled.ok, disabled.status], [false, 403]);

  for (const origin of ['', 'null', 'https://evil.example.test', 'http://proxy.example.test']) {
    const wrongOrigin = authorizeBrowserUpgrade({ ...base, origin });
    assert.deepEqual([wrongOrigin.ok, wrongOrigin.status], [false, 403], origin);
  }

  const allowed = authorizeBrowserUpgrade(base);
  assert.deepEqual([allowed.ok, allowed.status], [true, 101]);
});

test('origin is not required when the deployment has no configured origin', () => {
  const result = authorizeBrowserUpgrade({ session, browserEnabled: true, origin: '', expectedOrigin: '' });
  assert.equal(result.ok, true);
});

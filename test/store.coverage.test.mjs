import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createJsonStore } from '../server/store.js';

function setup() {
  const dir = mkdtempSync(join(tmpdir(), 'aether-store-'));
  return { dir, cleanup: () => rmSync(dir, { recursive: true, force: true }) };
}

test('json store rejects document ids that could escape its root', async () => {
  const { dir, cleanup } = setup();
  try {
    const store = createJsonStore({ root: dir });
    for (const id of ['../escape', 'a/b', 'a\\b', 'a b', '']) {
      await assert.rejects(store.read(id), /Invalid document id/, id);
    }
    await assert.rejects(store.write('../escape', { nope: true }), /Invalid document id/);
    await assert.rejects(store.remove('a/b'), /Invalid document id/);
  } finally { cleanup(); }
});

test('json store falls back for missing documents and lists only json ids', async () => {
  const { dir, cleanup } = setup();
  try {
    const store = createJsonStore({ root: dir });
    assert.equal(await store.read('missing'), null);
    assert.deepEqual(await store.read('missing', { seed: true }), { seed: true });
    await store.write('alpha', 1);
    await store.write('beta', 2);
    writeFileSync(join(dir, 'notes.txt'), 'not a document');
    writeFileSync(join(dir, 'beta.json.corrupt-1'), 'ignored');
    assert.deepEqual((await store.listIds()).sort(), ['alpha', 'beta']);
    assert.equal(await store.remove('alpha'), true);
    assert.equal(await store.remove('alpha'), false);
    assert.equal(await store.read('alpha'), null);
  } finally { cleanup(); }
});

test('json store preserves a corrupt document instead of deleting it', async () => {
  const { dir, cleanup } = setup();
  try {
    writeFileSync(join(dir, 'broken.json'), '{not valid json');
    const store = createJsonStore({ root: dir });
    await assert.rejects(store.read('broken'), error =>
      error.code === 'CORRUPT_DOCUMENT' && /preserved/.test(error.message));
    const preserved = readdirSync(dir).find(name => name.startsWith('broken.json.corrupt-'));
    assert.ok(preserved, 'the corrupt bytes are kept under a new name');
    assert.equal(readFileSync(join(dir, preserved), 'utf8'), '{not valid json');
    // Once quarantined, the id reads as absent so callers can recover with a fallback.
    assert.equal(await store.read('broken', 'fallback'), 'fallback');
  } finally { cleanup(); }
});

test('json store serializes concurrent updates without losing writes', async () => {
  const { dir, cleanup } = setup();
  try {
    const store = createJsonStore({ root: dir });
    await Promise.all(Array.from({ length: 25 }, () => store.update('counter', { n: 0 }, document => {
      document.n += 1;
      return document;
    })));
    assert.equal((await store.read('counter')).n, 25);
  } finally { cleanup(); }
});

test('json store writes atomically and keeps the previous document on a failed update', async () => {
  const { dir, cleanup } = setup();
  try {
    const store = createJsonStore({ root: dir });
    await store.write('doc', { hello: 'world' });
    assert.deepEqual(readdirSync(dir), ['doc.json']);
    assert.deepEqual(JSON.parse(readFileSync(join(dir, 'doc.json'), 'utf8')), { hello: 'world' });

    await assert.rejects(store.update('doc', {}, () => { throw new Error('boom'); }), /boom/);
    assert.deepEqual(await store.read('doc'), { hello: 'world' });
    assert.deepEqual(readdirSync(dir), ['doc.json'], 'no temporary file is left behind');
  } finally { cleanup(); }
});

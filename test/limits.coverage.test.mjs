import test from 'node:test';
import assert from 'node:assert/strict';
import { TokenBuckets } from '../security/public-guard.js';

test('token buckets refill fractionally, honor multi-token costs and cap at capacity', () => {
  let clock = 0;
  const bucket = new TokenBuckets({ capacity: 4, perSecond: 2, now: () => clock });
  assert.equal(bucket.take('key', 3), true);
  assert.equal(bucket.take('key', 2), false, 'only one token is left');
  clock = 500;
  assert.equal(bucket.take('key', 2), true, 'half a second refills one token');
  clock = 10_000;
  assert.equal(bucket.take('key', 5), false, 'refill never exceeds capacity');
  assert.equal(bucket.take('key', 4), true);
});

test('token buckets never refill when the clock moves backwards', () => {
  let clock = 1000;
  const bucket = new TokenBuckets({ capacity: 2, perSecond: 1, now: () => clock });
  assert.equal(bucket.take('key'), true);
  assert.equal(bucket.take('key'), true);
  clock = 0;
  assert.equal(bucket.take('key'), false);
});

test('token buckets evict idle keys before failing closed at maxKeys', () => {
  let clock = 0;
  const bucket = new TokenBuckets({ capacity: 1, perSecond: 1, maxKeys: 2, now: () => clock });
  assert.equal(bucket.take('a'), true);
  assert.equal(bucket.take('b'), true);
  assert.equal(bucket.take('c'), false, 'every tracked key is still fresh');
  clock = 5000;
  assert.equal(bucket.take('c'), true, 'idle keys were evicted to make room');
  assert.equal(bucket.take('a'), true, 'an evicted key starts with a full bucket again');
});

test('token buckets track independent keys and amounts default to one', () => {
  const bucket = new TokenBuckets({ capacity: 1, perSecond: 0, now: () => 0 });
  assert.equal(bucket.take('a'), true);
  assert.equal(bucket.take('b'), true);
  assert.equal(bucket.take('a'), false);
  assert.equal(bucket.take('b'), false);
});

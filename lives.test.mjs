import test from 'node:test';
import assert from 'node:assert/strict';
import { createLives, createTimer } from './lives.js';

const MIN = 60 * 1000;
const REGEN = 20 * MIN;
const KEY = 'voxel-rush.lives.v1';

function mockStorage() {
  const map = new Map();
  return {
    getItem: k => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    raw: () => map.get(KEY)
  };
}

test('starts full, loses hearts without resetting active regen timer, floors at 0', () => {
  const store = mockStorage();
  let t = 1000;
  const lives = createLives(store, () => t);

  assert.deepEqual(lives.read(), { count: 5, nextMs: 0, saved: true });
  assert.deepEqual(lives.lose('a1'), { count: 4, nextMs: REGEN, saved: true });

  t += 5 * MIN;
  assert.deepEqual(lives.lose('a2'), { count: 3, nextMs: 15 * MIN, saved: true });

  t += 2 * MIN;
  assert.deepEqual(lives.lose('a3'), { count: 2, nextMs: 13 * MIN, saved: true });
  assert.deepEqual(lives.lose('a4'), { count: 1, nextMs: 13 * MIN, saved: true });
  assert.deepEqual(lives.lose('a5'), { count: 0, nextMs: 13 * MIN, saved: true });
  assert.deepEqual(lives.lose('a6'), { count: 0, nextMs: 13 * MIN, saved: true });
});

test('sequential 20-minute regeneration and offline return', () => {
  const store = mockStorage();
  let t = 0;
  const tab1 = createLives(store, () => t);

  tab1.lose('r1');
  tab1.lose('r2');
  tab1.lose('r3');
  assert.deepEqual(tab1.read(), { count: 2, nextMs: REGEN, saved: true });

  t = 19 * MIN + 59_999;
  assert.deepEqual(tab1.read(), { count: 2, nextMs: 1, saved: true });

  t = 20 * MIN;
  assert.deepEqual(tab1.read(), { count: 3, nextMs: REGEN, saved: true });

  // Offline for 27 minutes -> +1 heart, 7 minutes already elapsed toward 5th
  t += 27 * MIN;
  const reloaded = createLives(store, () => t);
  assert.deepEqual(reloaded.read(), { count: 4, nextMs: 13 * MIN, saved: true });

  // Offline for 5 hours -> capped at 5, nextMs 0
  t += 300 * MIN;
  const later = createLives(store, () => t);
  assert.deepEqual(later.read(), { count: 5, nextMs: 0, saved: true });
});

test('deduplicates same attemptId within tab and across tabs', () => {
  const store = mockStorage();
  let t = 10_000;
  const tabA = createLives(store, () => t);
  const tabB = createLives(store, () => t);

  assert.deepEqual(tabA.lose('run-1'), { count: 4, nextMs: REGEN, saved: true });
  t += 3 * MIN;
  // Same tab duplicate
  assert.deepEqual(tabA.lose('run-1'), { count: 4, nextMs: 17 * MIN, saved: true });
  // Cross-tab duplicate and sync
  assert.deepEqual(tabB.lose('run-1'), { count: 4, nextMs: 17 * MIN, saved: true });
  assert.deepEqual(tabB.read(), { count: 4, nextMs: 17 * MIN, saved: true });

  // New attempt on tabB is visible on tabA without resetting timer
  t += 2 * MIN;
  assert.deepEqual(tabB.lose('run-2'), { count: 3, nextMs: 15 * MIN, saved: true });
  assert.deepEqual(tabA.read(), { count: 3, nextMs: 15 * MIN, saved: true });

  // Attempt recorded at 0 hearts cannot consume a later regenerated heart
  tabA.lose('run-3');
  tabA.lose('run-4');
  tabA.lose('run-5');
  assert.deepEqual(tabA.lose('stale-at-zero'), { count: 0, nextMs: 15 * MIN, saved: true });
  t += 15 * MIN;
  assert.deepEqual(tabB.lose('stale-at-zero'), { count: 1, nextMs: REGEN, saved: true });
});

test('handles clock rollback without granting free hearts or >20m wait', () => {
  const store = mockStorage();
  let t = 100 * MIN;
  const lives = createLives(store, () => t);

  lives.lose('a1');
  t += 5 * MIN;
  assert.deepEqual(lives.read(), { count: 4, nextMs: 15 * MIN, saved: true });

  // Clock jumps back 2 hours
  t -= 120 * MIN;
  assert.deepEqual(lives.read(), { count: 4, nextMs: REGEN, saved: true });

  // Clamped anchor is persisted across reloads and regenerates normally in 20m
  t += 8 * MIN;
  const reloaded = createLives(store, () => t);
  assert.deepEqual(reloaded.read(), { count: 4, nextMs: 12 * MIN, saved: true });

  t += 12 * MIN;
  assert.deepEqual(reloaded.read(), { count: 5, nextMs: 0, saved: true });
});

test('recovers safely from corrupted storage data', () => {
  let t = 50_000;
  const store = mockStorage();

  store.setItem(KEY, '{broken json');
  const lives = createLives(store, () => t);
  assert.deepEqual(lives.read(), { count: 5, nextMs: 0, saved: true });
  assert.equal(JSON.parse(store.raw()).count, 5);

  store.setItem(KEY, 'null');
  assert.deepEqual(lives.read(), { count: 5, nextMs: 0, saved: true });

  store.setItem(KEY, JSON.stringify({ count: -3, since: 'nope', seen: 'bad' }));
  assert.deepEqual(lives.read(), { count: 0, nextMs: REGEN, saved: true });

  store.setItem(KEY, JSON.stringify({ count: 99, since: 123, seen: [1, '', 'ok', 'ok'] }));
  assert.deepEqual(lives.read(), { count: 5, nextMs: 0, saved: true });

  store.setItem(KEY, JSON.stringify({ count: 2.9, since: null, seen: ['x'] }));
  assert.deepEqual(lives.read(), { count: 2, nextMs: REGEN, saved: true });
});

test('falls back to memory when storage is blocked or quota fails', () => {
  let t = 0;
  const fail = () => { throw new Error('blocked'); };
  const blocked = createLives({ getItem: fail, setItem: fail }, () => t);

  assert.deepEqual(blocked.read(), { count: 5, nextMs: 0, saved: false });
  assert.deepEqual(blocked.lose('m1'), { count: 4, nextMs: REGEN, saved: false });
  assert.deepEqual(blocked.lose('m1'), { count: 4, nextMs: REGEN, saved: false });
  t += REGEN;
  assert.deepEqual(blocked.read(), { count: 5, nextMs: 0, saved: false });

  // getItem works, setItem throws (quota exceeded), then recovers
  const backing = mockStorage();
  let quotaFail = true;
  const flaky = {
    getItem: k => backing.getItem(k),
    setItem: (k, v) => {
      if (quotaFail) throw new Error('QuotaExceededError');
      backing.setItem(k, v);
    }
  };
  const q = createLives(flaky, () => t);
  assert.deepEqual(q.lose('q1'), { count: 4, nextMs: REGEN, saved: false });
  t += 4 * MIN;
  assert.deepEqual(q.read(), { count: 4, nextMs: 16 * MIN, saved: false });
  assert.deepEqual(q.lose('q1'), { count: 4, nextMs: 16 * MIN, saved: false });

  quotaFail = false;
  assert.deepEqual(q.read(), { count: 4, nextMs: 16 * MIN, saved: true });
  assert.equal(JSON.parse(backing.raw()).count, 4);
});

test('default storage safely catches SecurityError on globalThis.localStorage', () => {
  const prev = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    get() { throw new Error('SecurityError'); }
  });
  try {
    let t = 0;
    const lives = createLives(undefined, () => t);
    assert.deepEqual(lives.read(), { count: 5, nextMs: 0, saved: false });
    assert.deepEqual(lives.lose('sec1'), { count: 4, nextMs: REGEN, saved: false });
  } finally {
    if (prev) Object.defineProperty(globalThis, 'localStorage', prev);
    else delete globalThis.localStorage;
  }
});

test('createTimer counts down, finishes at 0, and supports add', () => {
  const timer = createTimer(10);
  assert.equal(timer.remaining, 10);
  assert.equal(timer.tick(3.5), false);
  assert.equal(timer.remaining, 6.5);

  // Non-positive or invalid dt does not alter remaining
  assert.equal(timer.tick(0), false);
  assert.equal(timer.tick(-2), false);
  assert.equal(timer.tick(NaN), false);
  assert.equal(timer.remaining, 6.5);

  timer.add(5);
  assert.equal(timer.remaining, 11.5);
  timer.add(-3);
  timer.add(NaN);
  assert.equal(timer.remaining, 11.5);

  assert.equal(timer.tick(11.5), true);
  assert.equal(timer.remaining, 0);
  assert.equal(timer.tick(1), true);
  assert.equal(timer.remaining, 0);

  // Rescue after hitting 0
  timer.add(15);
  assert.equal(timer.remaining, 15);
  assert.equal(timer.tick(5), false);
  assert.equal(timer.remaining, 10);

  // Clamps initial negative/NaN seconds to 0
  const zero = createTimer(-5);
  assert.equal(zero.remaining, 0);
  assert.equal(zero.tick(0.1), true);
});

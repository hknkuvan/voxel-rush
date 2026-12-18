import test from 'node:test';
import assert from 'node:assert/strict';
import { createTutorial } from './tutorial.js';

function mockStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
  };
}

test('level 1 tutorial progresses through first tap -> alternating combo -> newly opened inner color', () => {
  const store = mockStorage();
  const tut = createTutorial(store);
  const reserve = [
    { id: 1, color: 0, ammo: 20 },
    { id: 2, color: 1, ammo: 20 },
    { id: 3, color: 4, ammo: 20 },
  ];

  // Step 1/3 before start
  const g1 = tut.activeGuide({
    level: 0, status: 'playing', started: false,
    exposed: new Set([0, 1]), initialOuter: new Set([0, 1]), reserve,
  });
  assert.equal(g1.id, 'l1_first');
  assert.equal(g1.highlightTurretIndex, 0);

  // After first tap -> Step 2/3 highlights DIFFERENT exposed color (index 1, color 1)
  tut.complete('l1_first');
  const g2 = tut.activeGuide({
    level: 0, status: 'playing', started: true, lastColor: 0,
    exposed: new Set([0, 1]), initialOuter: new Set([0, 1]), reserve,
  });
  assert.equal(g2.id, 'l1_combo');
  assert.equal(g2.highlightTurretIndex, 1);

  // After combo learned, nothing shown until an inner color opens -> then Step 3/3 highlights inner color (index 2, color 4)
  tut.complete('l1_combo');
  assert.equal(
    tut.activeGuide({
      level: 0, status: 'playing', started: true, lastColor: 1,
      exposed: new Set([0, 1]), initialOuter: new Set([0, 1]), reserve,
    }),
    null
  );
  const g3 = tut.activeGuide({
    level: 0, status: 'playing', started: true, lastColor: 1,
    exposed: new Set([0, 1, 4]), initialOuter: new Set([0, 1]), reserve,
  });
  assert.equal(g3.id, 'l1_inner');
  assert.equal(g3.highlightTurretIndex, 2);

  // Completing persists across reload
  tut.complete('l1_inner');
  const reloaded = createTutorial(store);
  assert.equal(reloaded.isDone('l1_inner'), true);
});

test('milestone levels teach 3D rotation, speed, tighter belts, and interactive powers', () => {
  const tut = createTutorial(mockStorage());
  const reserve = [{ id: 1, color: 0, ammo: 20 }];

  // Level 2 -> drag cue
  const l2 = tut.activeGuide({ level: 1, status: 'playing', started: false, exposed: new Set([0]), reserve });
  assert.equal(l2.id, 'l2_rotate');
  assert.equal(l2.showDragCue, true);

  // Level 3 -> speed highlight
  const l3 = tut.activeGuide({ level: 2, status: 'playing', started: false, exposed: new Set([0]), reserve });
  assert.equal(l3.id, 'l3_speed');
  assert.equal(l3.highlightSelector, '#speed');

  // Level 4 & 8 -> tighter belt strategy
  assert.equal(tut.activeGuide({ level: 3, status: 'playing', started: false, exposed: new Set([0]), reserve }).id, 'l4_belt4');
  assert.equal(tut.activeGuide({ level: 7, status: 'playing', started: false, exposed: new Set([0]), reserve }).id, 'l8_belt3');

  // Level 12 Hammer -> pulses button first, then switches to target cue in aim mode
  const h1 = tut.activeGuide({ level: 11, status: 'playing', unlockedLevel: 12, aim: '', usedPowers: new Set() });
  assert.equal(h1.id, 'l12_hammer');
  assert.equal(h1.highlightSelector, '#hammer');
  const h2 = tut.activeGuide({ level: 11, status: 'playing', unlockedLevel: 12, aim: 'hammer', usedPowers: new Set() });
  assert.equal(h2.showTargetCue, true);
  assert.equal(h2.highlightSelector, '');

  // Level 20 Rocket & Level 25 Clock
  assert.equal(tut.activeGuide({ level: 19, status: 'playing', unlockedLevel: 20, aim: '', usedPowers: new Set() }).highlightSelector, '#rocket');
  assert.equal(tut.activeGuide({ level: 24, status: 'playing', unlockedLevel: 25, aim: '', usedPowers: new Set() }).highlightSelector, '#clock');

  // Practice and Daily suppress tutorials
  assert.equal(tut.activeGuide({ level: 1, status: 'playing', practice: true }), null);
  assert.equal(tut.activeGuide({ level: 1, status: 'playing', seed: 20261218 }), null);
});

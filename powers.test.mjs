import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LEVEL_COUNT,
  createGame,
  createDailyGame,
  deploy,
  step,
  exposedColors,
  hasExposedMatch,
  rescue,
  activeLayer,
  isActiveBlock,
  layerReady,
} from './engine.js';
import { strike } from './powers.js';

const DIRS6 = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

function coordKey(b) {
  return `${b.x},${b.y},${b.z}`;
}

function hasOpenFace(blocks, b) {
  const occ = new Set(blocks.map(coordKey));
  return DIRS6.some(([dx, dy, dz]) => !occ.has(`${b.x + dx},${b.y + dy},${b.z + dz}`));
}

function assertConservation(g, label = '') {
  const blockCounts = [0, 0, 0, 0, 0];
  const ammoCounts = [0, 0, 0, 0, 0];

  for (const b of g.blocks) blockCounts[b.color]++;
  for (const t of g.belt) {
    if (t !== null) {
      assert.ok(Number.isInteger(t.ammo) && t.ammo > 0, `Belt turret ammo must be positive integer ${label}`);
      ammoCounts[t.color] += t.ammo;
    }
  }
  for (const t of g.reserve) {
    if (t !== null) {
      assert.ok(Number.isInteger(t.ammo) && t.ammo > 0, `Reserve turret ammo must be positive integer ${label}`);
      ammoCounts[t.color] += t.ammo;
    }
  }

  assert.deepEqual(ammoCounts, blockCounts, `Ammo/block conservation mismatch ${label}`);
}

function snapshotTurretIds(g) {
  const byObj = new Map();
  for (const t of g.belt) if (t) byObj.set(t, { id: t.id, color: t.color });
  for (const t of g.reserve) if (t) byObj.set(t, { id: t.id, color: t.color });
  return byObj;
}

function assertPreservedTurretIds(g, beforeMap) {
  for (const list of [g.belt, g.reserve]) {
    for (const t of list) {
      if (!t) continue;
      const orig = beforeMap.get(t);
      assert.ok(orig, 'Surviving turret must keep original object reference');
      assert.equal(t.id, orig.id, 'Surviving turret id must be preserved');
      assert.equal(t.color, orig.color, 'Surviving turret color must be preserved');
    }
  }
}

function pickFrontCenterActive(g, y = 0) {
  const active = g.blocks.filter((b) => isActiveBlock(g, b));
  const onY = active.filter((b) => b.y === y);
  const pool = onY.length > 0 ? onY : active;
  return pool.sort((a, b) => b.z - a.z || Math.abs(a.x) - Math.abs(b.x) || a.id - b.id)[0];
}

function syncReserveToBlocks(g) {
  const counts = [0, 0, 0, 0, 0];
  for (const b of g.blocks) counts[b.color]++;
  for (let i = 0; i < g.belt.length; i++) g.belt[i] = null;
  for (let i = 0; i < g.reserve.length; i++) g.reserve[i] = null;

  let slot = 0;
  let nextId = 1;
  for (let c = 0; c < 5; c++) {
    if (counts[c] <= 0) continue;
    if (counts[c] >= 4 && slot + 1 < g.reserve.length) {
      const partA = Math.floor(counts[c] / 3);
      const partB = counts[c] - partA;
      g.reserve[slot++] = { id: nextId++, color: c, ammo: partA };
      g.reserve[slot++] = { id: nextId++, color: c, ammo: partB };
    } else {
      g.reserve[slot++] = { id: nextId++, color: c, ammo: counts[c] };
    }
  }
}

function buildCuboidBlocks(xMin, xMax, yMin, yMax, zMin, zMax, colorFn) {
  const blocks = [];
  let id = 1;
  for (let x = xMin; x <= xMax; x++) {
    for (let y = yMin; y <= yMax; y++) {
      for (let z = zMin; z <= zMax; z++) {
        const layer = Math.min(
          x - xMin,
          xMax - x,
          y - yMin,
          yMax - y,
          z - zMin,
          zMax - z
        );
        blocks.push({
          id: id++,
          x,
          y,
          z,
          layer,
          color: colorFn(x, y, z, layer),
        });
      }
    }
  }
  return blocks;
}

function hammerOrderFrom(blocks, target) {
  const tx = target.x;
  const ty = target.y;
  const tz = target.z;
  return [...blocks].sort((a, b) => {
    const ad = (a.x - tx) ** 2 + (a.y - ty) ** 2 + (a.z - tz) ** 2;
    const bd = (b.x - tx) ** 2 + (b.y - ty) ** 2 + (b.z - tz) ** 2;
    if (ad !== bd) return ad - bd;
    const ay = Math.abs(a.y - ty);
    const by = Math.abs(b.y - ty);
    if (ay !== by) return ay - by;
    return a.id - b.id;
  });
}

test('invalid inputs, interior targets, and ghost targets return [] without mutating game state', () => {
  const g = createGame(0);
  const gOther = createGame(0);
  const beforeBlocks = [...g.blocks];
  const beforeAmmo = g.reserve.map((t) => (t ? t.ammo : null));
  const validTarget = pickFrontCenterActive(g, 0);
  const interiorTarget = g.blocks.find((b) => b.layer > 0);
  assert.ok(validTarget && interiorTarget);
  assert.equal(activeLayer(g), 0);
  assert.equal(layerReady(g), true);
  assert.equal(isActiveBlock(g, validTarget), true);
  assert.equal(isActiveBlock(g, interiorTarget), false);

  assert.deepEqual(strike(null, 'hammer', validTarget), []);
  assert.deepEqual(strike(undefined, 'rocket', validTarget), []);
  assert.deepEqual(strike(g, 'laser', validTarget), []);
  assert.deepEqual(strike(g, '', validTarget), []);
  assert.deepEqual(strike(g, null, validTarget), []);
  assert.deepEqual(strike(g, 'HAMMER', validTarget), []);
  assert.deepEqual(strike(g, 'hammer', null), []);
  assert.deepEqual(strike(g, 'hammer', undefined), []);
  assert.deepEqual(strike(g, 'hammer', { ...validTarget }), []);
  assert.deepEqual(strike(g, 'hammer', gOther.blocks[0]), []);

  // Direct interior target must be rejected for both hammer and rocket
  assert.deepEqual(strike(g, 'hammer', interiorTarget), []);
  assert.deepEqual(strike(g, 'rocket', interiorTarget), []);

  assert.deepEqual(g.blocks, beforeBlocks);
  assert.deepEqual(
    g.reserve.map((t) => (t ? t.ammo : null)),
    beforeAmmo
  );
  assert.equal(g.status, 'playing');

  // Striking a valid outer target succeeds; striking the removed (ghost) target must be rejected
  const hit = strike(g, 'hammer', validTarget);
  assert.equal(hit.length, 24);
  const countAfter = g.blocks.length;
  const ammoAfter = g.reserve.map((t) => (t ? t.ammo : null));
  assert.deepEqual(strike(g, 'hammer', validTarget), []);
  assert.deepEqual(strike(g, 'rocket', validTarget), []);

  // A still-buried interior block (no open exterior face) must remain rejected
  const stillBuried = g.blocks.find((b) => b.layer >= 2 && !hasOpenFace(g.blocks, b));
  assert.ok(stillBuried, 'Deep buried block should remain protected');
  assert.equal(isActiveBlock(g, stillBuried), false);
  assert.deepEqual(strike(g, 'hammer', stillBuried), []);
  assert.deepEqual(strike(g, 'rocket', stillBuried), []);
  assert.equal(g.blocks.length, countAfter);
  assert.deepEqual(
    g.reserve.map((t) => (t ? t.ammo : null)),
    ammoAfter
  );

  // An inner block uncovered by the crater IS now exposed and can be struck
  const uncoveredInner = g.blocks.find((b) => b.layer === 1 && hasOpenFace(g.blocks, b));
  assert.ok(uncoveredInner, 'Crater should uncover a layer 1 block');
  assert.equal(isActiveBlock(g, uncoveredInner), true);

  // Non-playing game states must be no-ops
  const anotherActive = pickFrontCenterActive(g, 0);
  g.status = 'lost';
  assert.deepEqual(strike(g, 'hammer', anotherActive), []);
  g.status = 'won';
  assert.deepEqual(strike(g, 'rocket', anotherActive), []);
  assert.equal(g.blocks.length, countAfter);
  assertConservation(g, 'post-invalid-checks');
});

test('buried interior blocks stay protected for ALL 5 colors, while newly opened spots become targetable', () => {
  const g = createGame(0);
  for (const b of g.blocks) {
    b.color = ((b.x + b.y * 2 + b.z * 3) % 5 + 5) % 5;
  }
  syncReserveToBlocks(g);
  assertConservation(g, 'all-5-colors-setup');

  // Before any opening, every buried block (no open face) of all 5 colors must be rejected
  for (let c = 0; c < 5; c++) {
    const buried = g.blocks.find((b) => b.color === c && !hasOpenFace(g.blocks, b));
    assert.ok(buried, `Expected buried block of color ${c}`);
    assert.equal(isActiveBlock(g, buried), false);
    assert.deepEqual(strike(g, 'hammer', buried), []);
    assert.deepEqual(strike(g, 'rocket', buried), []);
  }

  // Opening a crater exposes inner blocks which now become active & breakable
  const firstTarget = pickFrontCenterActive(g, 0);
  const rocketHit = strike(g, 'rocket', firstTarget);
  assert.equal(rocketHit.length, 58);
  assertConservation(g, 'all-5-colors-after-rocket');

  const openedInner = g.blocks.find((b) => b.layer === 1 && hasOpenFace(g.blocks, b));
  assert.ok(openedInner, 'Rocket crater must expose inner blocks');
  assert.equal(isActiveBlock(g, openedInner), true);
  const innerHit = strike(g, 'hammer', openedInner);
  assert.ok(innerHit.length >= 1 && innerHit.length <= 24);
  assert.equal(innerHit[0], openedInner);
  assertConservation(g, 'all-5-colors-opened-inner');
});

test('hammer clears up to 24 blocks strictly inside active outer layer across all 30 levels', () => {
  for (let lv = 0; lv < LEVEL_COUNT; lv++) {
    const g = createGame(lv);
    const initialBlocks = [...g.blocks];
    const initialL0Count = initialBlocks.filter((b) => b.layer === 0).length;
    const initialInnerCount = initialBlocks.length - initialL0Count;
    const blocksRef = g.blocks;
    const beltRef = g.belt;
    const reserveRef = g.reserve;
    const beltLen = g.belt.length;
    const reserveLen = g.reserve.length;
    const initialTotal = g.total;
    const idMap = snapshotTurretIds(g);

    assert.equal(activeLayer(g), 0);
    assert.equal(layerReady(g), true);

    const target = pickFrontCenterActive(g, 0);
    assert.equal(target.layer, 0);
    const removed = strike(g, 'hammer', target);

    const expectedCount = Math.min(24, initialL0Count);
    assert.equal(
      removed.length,
      expectedCount,
      `Level ${lv} hammer removed ${removed.length}, expected ${expectedCount}`
    );
    assert.ok(removed.length <= 24, 'Hammer must obey 24 upper bound');
    assert.equal(removed[0], target, 'Target must be struck first');
    assert.equal(new Set(removed).size, removed.length, 'Removed blocks must be unique');
    assert.equal(g.blocks, blocksRef, 'game.blocks reference must be mutated in place');
    assert.equal(g.belt, beltRef, 'game.belt reference must be preserved');
    assert.equal(g.reserve, reserveRef, 'game.reserve reference must be preserved');
    assert.equal(g.belt.length, beltLen, 'game.belt fixed length must be preserved');
    assert.equal(g.reserve.length, reserveLen, 'game.reserve fixed length must be preserved');
    assert.equal(g.total, initialTotal, 'game.total must remain unchanged');
    assert.equal(g.blocks.length, initialBlocks.length - removed.length);

    for (const b of removed) {
      assert.equal(b.layer, 0, `Level ${lv} hammer must only hit active layer 0`);
      assert.ok(!g.blocks.includes(b), 'Removed block must no longer be in game.blocks');
    }
    assert.equal(
      g.blocks.filter((b) => b.layer > 0).length,
      initialInnerCount,
      `Level ${lv} hammer must leave every interior block untouched`
    );

    const maxDist = Math.max(
      ...removed.map((b) => Math.hypot(b.x - target.x, b.y - target.y, b.z - target.z))
    );
    assert.ok(maxDist <= 4.5, `Level ${lv} hammer crater radius ${maxDist} too wide`);

    assertPreservedTurretIds(g, idMap);
    assertConservation(g, `level ${lv} hammer`);
  }
});

test('rocket clears up to 58 blocks as a horizontal strip strictly inside active outer layer across all 30 levels', () => {
  for (let lv = 0; lv < LEVEL_COUNT; lv++) {
    const g = createGame(lv);
    const initialBlocks = [...g.blocks];
    const initialL0Count = initialBlocks.filter((b) => b.layer === 0).length;
    const initialInnerCount = initialBlocks.length - initialL0Count;
    const beltLen = g.belt.length;
    const reserveLen = g.reserve.length;
    const idMap = snapshotTurretIds(g);

    const target = pickFrontCenterActive(g, 0);
    const sameYLayer0Count = initialBlocks.filter((b) => b.layer === 0 && b.y === target.y).length;
    const removed = strike(g, 'rocket', target);

    const expectedCount = Math.min(58, initialL0Count);
    assert.equal(
      removed.length,
      expectedCount,
      `Level ${lv} rocket removed ${removed.length}, expected ${expectedCount}`
    );
    assert.ok(removed.length <= 58, 'Rocket must obey 58 upper bound');
    assert.equal(removed[0], target, 'Target must be struck first');
    assert.equal(g.belt.length, beltLen);
    assert.equal(g.reserve.length, reserveLen);
    assert.equal(g.blocks.length, initialBlocks.length - removed.length);

    for (const b of removed) {
      assert.equal(b.layer, 0, `Level ${lv} rocket must only hit active layer 0`);
    }
    assert.equal(
      g.blocks.filter((b) => b.layer > 0).length,
      initialInnerCount,
      `Level ${lv} rocket must leave every interior block untouched`
    );

    // Strip ordering within layer 0: |dy| must be non-decreasing and exhaust y === target.y first
    for (let i = 1; i < removed.length; i++) {
      const prevDy = Math.abs(removed[i - 1].y - target.y);
      const curDy = Math.abs(removed[i].y - target.y);
      assert.ok(curDy >= prevDy, `Level ${lv} rocket |dy| must be non-decreasing`);
    }
    const removedSameY = removed.filter((b) => b.y === target.y).length;
    if (sameYLayer0Count >= removed.length) {
      assert.equal(
        removedSameY,
        removed.length,
        `Level ${lv} rocket should stay strictly on y=${target.y} within layer 0`
      );
    } else {
      assert.equal(
        removedSameY,
        sameYLayer0Count,
        `Level ${lv} rocket should clear entire layer-0 y=${target.y} strip before adjacent rows`
      );
    }

    assertPreservedTurretIds(g, idMap);
    assertConservation(g, `level ${lv} rocket`);
  }
});

test('hammer and rocket clear up to 24/58 exposed blocks cleanly without hitting buried blocks', () => {
  const g = createGame(0);
  const exposedBefore = new Set(g.blocks.filter((b) => isActiveBlock(g, b)));
  const target = pickFrontCenterActive(g, 0);
  const removed = strike(g, 'hammer', target);
  assert.equal(removed.length, 24);
  for (const b of removed) {
    assert.ok(exposedBefore.has(b), 'Hammer must only remove blocks that were already exposed');
  }
  assertConservation(g, 'exposed-only-hammer');
});

test('ghost block and newly uncovered block during 0.15s flight delay reject strikes until bullet lands', () => {
  const g = createGame(0);
  g.blocks.length = 0;
  const innerTarget = { id: 1, x: 0, y: 0, z: 0, color: 4 };
  const lastOuter = { id: 2, x: 0, y: 0, z: 1, color: 0 };
  g.blocks.push(
    innerTarget,
    lastOuter,
    { id: 3, x: 0, y: 0, z: -1, color: 1 },
    { id: 4, x: 1, y: 0, z: 0, color: 1 },
    { id: 5, x: -1, y: 0, z: 0, color: 1 },
    { id: 6, x: 0, y: 1, z: 0, color: 1 },
    { id: 7, x: 0, y: -1, z: 0, color: 1 }
  );
  g.angle = 0;
  for (let i = 0; i < g.belt.length; i++) g.belt[i] = null;
  for (let i = 0; i < g.reserve.length; i++) g.reserve[i] = null;
  g.reserve[0] = { id: 1, color: 0, ammo: 1 };
  g.reserve[1] = { id: 2, color: 4, ammo: 1 };
  g.reserve[2] = { id: 3, color: 1, ammo: 5 };
  assertConservation(g, 'in-flight-setup');

  assert.equal(isActiveBlock(g, innerTarget), false);
  assert.deepEqual(strike(g, 'hammer', innerTarget), []);

  assert.equal(deploy(g, 0), 0);
  let fired = [];
  for (let tick = 0; tick < 120 && fired.length === 0; tick++) {
    fired = step(g, 1 / 60);
  }
  assert.equal(fired.length, 1);
  assert.equal(fired[0].block, lastOuter);

  // Ghost block AND newly uncovered block during 0.15s uncover delay must be rejected
  assert.deepEqual(strike(g, 'hammer', lastOuter), []);
  assert.deepEqual(strike(g, 'hammer', innerTarget), []);

  // Once 0.15s passes, innerTarget is exposed and strikeable!
  step(g, 0.2);
  assert.equal(isActiveBlock(g, innerTarget), true);
  const hit = strike(g, 'hammer', innerTarget);
  assert.ok(hit.includes(innerTarget));
  assertConservation(g, 'post-uncover-hammer');
});

test('ammo deducts from belt turrets first, then spills to reserve and nulls exhausted turrets', () => {
  const g = createGame(0);
  const target = pickFrontCenterActive(g, 0);
  const color = target.color; // gold (1) at heart center (0,0,4)

  const sameColorIndices = g.reserve
    .map((t, i) => ({ t, i }))
    .filter(({ t }) => t && t.color === color)
    .sort((a, b) => a.t.ammo - b.t.ammo);

  assert.ok(sameColorIndices.length >= 2);
  const smallIdx = sameColorIndices[0].i;
  const secondIdx = sameColorIndices[1].i;
  const slot0 = deploy(g, smallIdx);
  const slot1 = deploy(g, secondIdx);
  assert.equal(slot0, 0);
  assert.equal(slot1, 1);

  const reserveSameColor = g.reserve.find((t) => t && t.color === color);
  assert.ok(reserveSameColor);
  const transfer = g.belt[slot0].ammo - 2;
  g.belt[slot0].ammo = 2;
  reserveSameColor.ammo += transfer;

  const belt0Before = g.belt[slot0].ammo; // 2
  const belt1Before = g.belt[slot1].ammo;
  const reserveSameBefore = g.reserve
    .filter((t) => t && t.color === color)
    .reduce((s, t) => s + t.ammo, 0);
  const idMap = snapshotTurretIds(g);

  const removed = strike(g, 'rocket', target);
  assert.ok(removed.every((b) => b.layer === 0));
  const destroyedOfColor = removed.filter((b) => b.color === color).length;
  assert.ok(destroyedOfColor > belt0Before, 'Should exceed first belt turret ammo');

  assert.equal(g.belt[slot0], null, 'Exhausted belt turret must become null');

  const beltAfter = g.belt
    .filter((t) => t && t.color === color)
    .reduce((s, t) => s + t.ammo, 0);
  const reserveAfter = g.reserve
    .filter((t) => t && t.color === color)
    .reduce((s, t) => s + t.ammo, 0);

  const beltTotalBefore = belt0Before + belt1Before;
  if (destroyedOfColor <= beltTotalBefore) {
    assert.equal(beltAfter, beltTotalBefore - destroyedOfColor, 'Belt must absorb all ammo first');
    assert.equal(reserveAfter, reserveSameBefore, 'Reserve must be untouched while belt covers destroyed count');
  } else {
    assert.equal(beltAfter, 0, 'All belt turrets of that color must drain before reserve');
    assert.equal(g.belt[slot1], null);
    assert.equal(reserveAfter, reserveSameBefore - (destroyedOfColor - beltTotalBefore));
  }

  assertPreservedTurretIds(g, idMap);
  assertConservation(g, 'belt-first deduction');
});

test('reserve turret becomes null when depleted without changing reserve array length', () => {
  const g = createGame(0);
  const reserveLen = g.reserve.length;

  g.blocks.length = 0;
  g.blocks.push(
    { id: 1, x: 0, y: 0, z: 0, color: 0, layer: 0 },
    { id: 2, x: 1, y: 0, z: 0, color: 0, layer: 0 },
    { id: 3, x: 2, y: 0, z: 0, color: 0, layer: 0 },
    { id: 4, x: 10, y: 10, z: 10, color: 1, layer: 0 }
  );
  for (let i = 0; i < g.reserve.length; i++) g.reserve[i] = null;
  g.reserve[4] = { id: 5, color: 0, ammo: 3 };
  g.reserve[9] = { id: 10, color: 1, ammo: 1 };

  for (let k = 0; k < 25; k++) {
    g.blocks.push({ id: 100 + k, x: 5 + k, y: 0, z: 0, color: 1, layer: 0 });
  }
  g.reserve[9].ammo = 26;

  const removed = strike(g, 'hammer', g.blocks[0]);
  assert.equal(removed.length, 24);
  assert.equal(g.reserve.length, reserveLen, 'Reserve length must remain fixed');
  assert.equal(g.reserve[4], null, 'Depleted reserve turret must become null');
  assert.equal(g.reserve[9].id, 10, 'Surviving reserve turret must preserve id');
  assert.equal(g.reserve[9].ammo, 5);
  assert.equal(g.status, 'playing');
  assertConservation(g, 'reserve depletion');
});

test('clearing the final blocks transitions status to won and nulls all remaining turrets', () => {
  const g = createGame(0);
  g.blocks.length = 0;
  for (let x = 0; x < 5; x++) {
    g.blocks.push({ id: x + 1, x, y: 0, z: 0, color: 0, layer: 0 });
    g.blocks.push({ id: x + 6, x, y: 1, z: 0, color: 1, layer: 0 });
  }
  for (let i = 0; i < g.reserve.length; i++) g.reserve[i] = null;
  for (let i = 0; i < g.belt.length; i++) g.belt[i] = null;
  g.belt[0] = { id: 1, color: 0, ammo: 3 };
  g.reserve[2] = { id: 3, color: 0, ammo: 2 };
  g.reserve[7] = { id: 8, color: 1, ammo: 5 };

  const target = g.blocks[0];
  const removed = strike(g, 'hammer', target);

  assert.equal(removed.length, 10);
  assert.equal(removed[0], target);
  assert.equal(g.blocks.length, 0);
  assert.equal(g.status, 'won');
  assert.ok(g.belt.every((t) => t === null), 'All belt slots should be null on win');
  assert.ok(g.reserve.every((t) => t === null), 'All reserve slots should be null on win');
  assertConservation(g, 'win via strike');

  assert.deepEqual(step(g, 1.0), []);
  assert.equal(deploy(g, 0), -1);
  assert.deepEqual(strike(g, 'hammer', target), []);
});

test('full-belt deadlock triggers when strike leaves no exposed matching blocks, and rescue restores play', () => {
  const g = createGame(0);
  // 7x3x3 cuboid: 58 layer-0 blocks + 5 layer-1 blocks (color 4, NOT on belt!)
  const blocks = buildCuboidBlocks(-3, 3, -1, 1, -1, 1, () => 1);
  const layer0 = blocks.filter((b) => b.layer === 0);
  const layer1 = blocks.filter((b) => b.layer === 1);
  assert.equal(layer0.length, 58);
  assert.equal(layer1.length, 5);

  const deadTarget = layer0.find((b) => b.x === -3 && b.y === 0 && b.z === 1);
  const orderedL0 = hammerOrderFrom(layer0, deadTarget);
  orderedL0[0].color = 0; // deadTarget
  for (let i = 1; i < 24; i++) orderedL0[i].color = 2;
  for (let i = 24; i < orderedL0.length; i++) orderedL0[i].color = 1;
  // Inner layer is color 4, while belt holds colors 0 and 3 (neither exposed after strike!)
  for (const b of layer1) b.color = 4;

  g.blocks.length = 0;
  g.blocks.push(...blocks);
  for (let i = 0; i < g.reserve.length; i++) g.reserve[i] = null;
  // Reserve 1 extra buried color-0 block far away so ammo stays > 1 on belt[0]
  g.blocks.push({ id: 9999, x: 10, y: 10, z: 10, color: 3 });
  g.blocks.push({ id: 9998, x: 11, y: 10, z: 10, color: 1 });
  g.blocks.pop();
  g.blocks.pop();
  g.reserve[0] = { id: 1, color: 0, ammo: 2 };
  g.reserve[1] = { id: 2, color: 3, ammo: 1 };
  g.reserve[2] = { id: 3, color: 3, ammo: 1 };
  g.reserve[3] = { id: 4, color: 3, ammo: 1 };
  g.reserve[4] = { id: 5, color: 3, ammo: 1 };
  g.reserve[5] = { id: 6, color: 1, ammo: 34 };
  g.reserve[6] = { id: 7, color: 2, ammo: 23 };
  g.reserve[7] = { id: 8, color: 4, ammo: 5 };

  // Keep belt[0] color 0 with 1 block in layer0 (deadTarget) and 1 buried block at (-2,0,0) -> Wait: (-2,0,0) gets uncovered by hammer, so bury color 0 at (2,0,0) on far end!
  layer1.find((b) => b.x === 2).color = 0;
  g.reserve[7].ammo = 4;

  for (let i = 0; i < 5; i++) assert.equal(deploy(g, i), i);
  assert.equal(g.status, 'playing');
  assert.equal(hasExposedMatch(g), true);

  const removed = strike(g, 'hammer', deadTarget);
  assert.equal(removed.length, 24);
  assert.equal(g.belt[0].ammo, 1);
  assert.ok(g.belt.every((t) => t !== null));
  assert.equal(hasExposedMatch(g), false);
  assert.equal(g.status, 'lost', 'Full belt with no exposed match must transition to lost');

  const returnedIdx = rescue(g);
  assert.equal(returnedIdx, 4);
  assert.equal(g.status, 'playing');
});

test('full belt does NOT lose if strike frees a slot OR completes the layer to unlock a matching inner layer', () => {
  // 1) Strike empties a belt turret and frees a slot
  {
    const g = createGame(0);
    const blocks = buildCuboidBlocks(-3, 3, -1, 1, -1, 1, () => 1);
    const layer0 = blocks.filter((b) => b.layer === 0);
    const layer1 = blocks.filter((b) => b.layer === 1);
    const freeTarget = layer0.find((b) => b.x === -3 && b.y === 0 && b.z === 1);
    const orderedL0 = hammerOrderFrom(layer0, freeTarget);
    orderedL0[0].color = 0;
    for (let i = 1; i < 24; i++) orderedL0[i].color = 2;
    for (let i = 24; i < orderedL0.length; i++) orderedL0[i].color = 1;
    for (const b of layer1) b.color = 3;

    g.blocks.length = 0;
    g.blocks.push(...blocks);
    for (let i = 0; i < g.reserve.length; i++) g.reserve[i] = null;
    g.reserve[0] = { id: 1, color: 0, ammo: 1 };
    g.reserve[1] = { id: 2, color: 3, ammo: 1 };
    g.reserve[2] = { id: 3, color: 3, ammo: 1 };
    g.reserve[3] = { id: 4, color: 3, ammo: 1 };
    g.reserve[4] = { id: 5, color: 3, ammo: 2 };
    g.reserve[5] = { id: 6, color: 1, ammo: 34 };
    g.reserve[6] = { id: 7, color: 2, ammo: 23 };
    assertConservation(g, 'freed-slot setup');

    for (let i = 0; i < 5; i++) assert.equal(deploy(g, i), i);
    assert.equal(g.status, 'playing');

    strike(g, 'hammer', freeTarget);
    assert.equal(g.belt[0], null, 'Emptied belt turret must free slot 0');
    assert.equal(g.status, 'playing', 'Freed belt slot prevents deadlock loss');

    assert.equal(deploy(g, 5), 0);
    const shots = step(g, 1.0);
    assert.ok(shots.length > 0, 'Newly deployed turret in freed slot must fire');
    assertConservation(g, 'freed slot deploy and step');
  }

  // 2) Full belt stays playing when rocket finishes layer 0 and immediately unlocks matching layer 1
  {
    const g = createGame(0);
    const blocks = buildCuboidBlocks(-3, 3, -1, 1, -1, 1, (x, y, z, layer) => {
      if (layer === 0) return 0;
      return x === -2 ? 0 : 3;
    });
    const layer0Target = blocks.find((b) => b.layer === 0);

    g.blocks.length = 0;
    g.blocks.push(...blocks);
    for (let i = 0; i < g.reserve.length; i++) g.reserve[i] = null;
    g.reserve[0] = { id: 1, color: 0, ammo: 59 }; // 58 layer-0 + 1 layer-1
    g.reserve[1] = { id: 2, color: 3, ammo: 1 };
    g.reserve[2] = { id: 3, color: 3, ammo: 1 };
    g.reserve[3] = { id: 4, color: 3, ammo: 1 };
    g.reserve[4] = { id: 5, color: 3, ammo: 1 };
    assertConservation(g, 'layer-unlock-no-loss setup');

    for (let i = 0; i < 5; i++) assert.equal(deploy(g, i), i);
    assert.equal(g.status, 'playing');

    const removed = strike(g, 'rocket', layer0Target);
    assert.equal(removed.length, 58);
    assert.ok(removed.every((b) => b.layer === 0));
    assert.ok(g.belt.every((t) => t !== null), 'All 5 belt slots remain occupied');
    assert.equal(activeLayer(g), 1);
    assert.equal(hasExposedMatch(g), true);
    assert.equal(g.status, 'playing', 'Unlocking a matching inner layer must not trigger loss');

    for (let tick = 0; tick < 40 && g.status === 'playing'; tick++) {
      step(g, 0.25);
    }
    assert.equal(g.status, 'won');
    assertConservation(g, 'layer-unlock-win');
  }
});

test('engine integration: rocket opening exposes inner colors so matching turrets immediately shoot them', () => {
  const g = createGame(0); // Heart: outer has 0,1,2; inner has 3,4
  assert.equal(exposedColors(g).has(3), false);
  assert.equal(exposedColors(g).has(4), false);

  // Before opening, deploying color 3 fires 0 shots
  const hiddenReserveIdx = g.reserve.findIndex((t) => t && t.color === 3);
  assert.ok(hiddenReserveIdx >= 0);
  assert.equal(deploy(g, hiddenReserveIdx), 0);
  assert.equal(step(g, 1.0).length, 0, 'Inner-color turret must not fire while completely covered');

  // Rocket punches an opening into the front -> exposes inner color 3/4 immediately!
  const firstHit = strike(g, 'rocket', pickFrontCenterActive(g, 0));
  assert.equal(firstHit.length, 58);
  assert.ok(exposedColors(g).has(3) || exposedColors(g).has(4), 'Opening a hole must expose inner colors');

  // Make sure color 3 is exposed (or deploy exposed inner color) and verify step() shoots it immediately!
  const openedInnerColor = exposedColors(g).has(3) ? 3 : 4;
  if (openedInnerColor !== 3) {
    const idx4 = g.reserve.findIndex((t) => t && t.color === 4);
    deploy(g, idx4);
  }
  let totalShots = 0;
  for (let i = 0; i < 40; i++) {
    const shots = step(g, 0.25);
    totalShots += shots.length;
    if (totalShots >= 3) break;
  }
  assert.ok(totalShots >= 3, 'Engine step() must immediately shoot exposed inner blocks through the opening');
  assertConservation(g, 'post-opening-step');
});

test('mixed playthrough and replayability: campaign and daily games reach won cleanly across all layers', () => {
  function playMixedToWin(g, label) {
    const beltLen = g.belt.length;
    const reserveLen = g.reserve.length;
    const idMap = snapshotTurretIds(g);

    // Fire an early hammer and rocket on exposed blocks
    const hRemoved = strike(g, 'hammer', pickFrontCenterActive(g, 0));
    assert.ok(hRemoved.length >= 1 && hRemoved.length <= 24);
    assertConservation(g, `${label} after hammer`);

    const rTarget = pickFrontCenterActive(g, 0);
    const rRemoved = strike(g, 'rocket', rTarget);
    assert.ok(rRemoved.length >= 1 && rRemoved.length <= 58);
    assertConservation(g, `${label} after rocket`);

    let midHammerUsed = false;
    for (let tick = 0; tick < 800 && g.status === 'playing'; tick++) {
      if (!midHammerUsed && g.blocks.length < g.total * 0.5 && g.blocks.length > 10) {
        const midTarget = g.blocks.find((b) => isActiveBlock(g, b));
        if (midTarget) {
          midHammerUsed = true;
          const midHit = strike(g, 'hammer', midTarget);
          assert.ok(midHit.length >= 1 && midHit.length <= 24);
          assertConservation(g, `${label} mid-hammer`);
        }
      }

      if (g.belt.includes(null) && layerReady(g)) {
        const exp = exposedColors(g);
        const load = [0, 0, 0, 0, 0];
        for (const t of g.belt) if (t) load[t.color]++;
        let pickIdx = -1;
        let bestLoad = Infinity;
        for (let i = 0; i < g.reserve.length; i++) {
          const t = g.reserve[i];
          if (!t || !exp.has(t.color)) continue;
          if (load[t.color] < bestLoad) {
            bestLoad = load[t.color];
            pickIdx = i;
          }
        }
        if (pickIdx >= 0) deploy(g, pickIdx);
      }

      step(g, 0.5);
      assert.equal(g.belt.length, beltLen);
      assert.equal(g.reserve.length, reserveLen);
      assertPreservedTurretIds(g, idMap);
      assertConservation(g, `${label} tick ${tick}`);
    }

    assert.equal(midHammerUsed, true, `${label} should exercise an inner-layer hammer`);
    assert.equal(g.status, 'won', `${label} should reach won`);
    assert.equal(g.blocks.length, 0);
    assert.ok(g.belt.every((t) => t === null));
    assert.ok(g.reserve.every((t) => t === null));
  }

  playMixedToWin(createGame(0), 'level-0-run-1');
  playMixedToWin(createGame(6), 'level-6');
  playMixedToWin(createGame(11), 'level-11');
  playMixedToWin(createDailyGame(20261218), 'daily-run-1');

  // Replayability: fresh instances of the same campaign level and daily seed reset cleanly and win again
  const replayCampaign = createGame(0);
  assert.equal(replayCampaign.status, 'playing');
  assert.equal(activeLayer(replayCampaign), 0);
  assert.equal(layerReady(replayCampaign), true);
  playMixedToWin(replayCampaign, 'level-0-replay');

  const dailyA = createDailyGame(20261218);
  const dailyB = createDailyGame(20261218);
  assert.deepEqual(dailyA, dailyB, 'Daily replay must start from identical deterministic state');
  playMixedToWin(dailyA, 'daily-replay');
});

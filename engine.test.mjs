import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LEVEL_COUNT,
  LEVEL_NAMES,
  CAPACITY,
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

const DIRS6 = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

function buildOccupancySet(blocks) {
  const set = new Set();
  for (const b of blocks) set.add(`${b.x},${b.y},${b.z}`);
  return set;
}

function isExposedInSet(set, b) {
  return DIRS6.some(([dx, dy, dz]) => !set.has(`${b.x + dx},${b.y + dy},${b.z + dz}`));
}

function getExposedColors(blocks) {
  const set = buildOccupancySet(blocks);
  const colors = new Set();
  for (const b of blocks) {
    if (isExposedInSet(set, b)) colors.add(b.color);
  }
  return colors;
}

function getActiveLayer(blocks) {
  if (!blocks || blocks.length === 0) return -1;
  let min = Infinity;
  for (const b of blocks) {
    if (b.layer < min) min = b.layer;
  }
  return Number.isFinite(min) ? min : -1;
}

function getActiveExposedColors(blocks) {
  const active = getActiveLayer(blocks);
  const colors = new Set();
  if (active < 0) return colors;
  const set = buildOccupancySet(blocks);
  for (const b of blocks) {
    if (b.layer === active && isExposedInSet(set, b)) {
      colors.add(b.color);
    }
  }
  return colors;
}

function computeExpectedLayers(blocks) {
  if (blocks.length === 0) return new Map();
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  for (const b of blocks) {
    minX = Math.min(minX, b.x); maxX = Math.max(maxX, b.x);
    minY = Math.min(minY, b.y); maxY = Math.max(maxY, b.y);
    minZ = Math.min(minZ, b.z); maxZ = Math.max(maxZ, b.z);
  }
  const ox = minX - 1, oy = minY - 1, oz = minZ - 1;
  const sx = maxX - minX + 3, sy = maxY - minY + 3, sz = maxZ - minZ + 3;
  const inBounds = (x, y, z) => x >= ox && x < ox + sx && y >= oy && y < oy + sy && z >= oz && z < oz + sz;
  const key = (x, y, z) => `${x},${y},${z}`;
  const occ = new Set(blocks.map((b) => key(b.x, b.y, b.z)));
  const extAir = new Set();
  const q = [[ox, oy, oz]];
  extAir.add(key(ox, oy, oz));
  for (let i = 0; i < q.length; i++) {
    const [x, y, z] = q[i];
    for (const [dx, dy, dz] of DIRS6) {
      const nx = x + dx, ny = y + dy, nz = z + dz;
      const nk = key(nx, ny, nz);
      if (inBounds(nx, ny, nz) && !occ.has(nk) && !extAir.has(nk)) {
        extAir.add(nk);
        q.push([nx, ny, nz]);
      }
    }
  }
  const layers = new Map();
  let wave = [];
  for (const b of blocks) {
    const k = key(b.x, b.y, b.z);
    if (layers.has(k)) continue;
    if (DIRS6.some(([dx, dy, dz]) => extAir.has(key(b.x + dx, b.y + dy, b.z + dz)))) {
      layers.set(k, 0);
      wave.push([b.x, b.y, b.z]);
    }
  }
  let layerNum = 0;
  while (wave.length > 0) {
    const airQ = [];
    for (const [x, y, z] of wave) {
      const k = key(x, y, z);
      occ.delete(k);
      extAir.add(k);
      airQ.push([x, y, z]);
    }
    for (let i = 0; i < airQ.length; i++) {
      const [x, y, z] = airQ[i];
      for (const [dx, dy, dz] of DIRS6) {
        const nx = x + dx, ny = y + dy, nz = z + dz;
        const nk = key(nx, ny, nz);
        if (inBounds(nx, ny, nz) && !occ.has(nk) && !extAir.has(nk)) {
          extAir.add(nk);
          airQ.push([nx, ny, nz]);
        }
      }
    }
    layerNum++;
    const nextWave = [];
    for (const [x, y, z] of airQ) {
      for (const [dx, dy, dz] of DIRS6) {
        const nx = x + dx, ny = y + dy, nz = z + dz;
        const nk = key(nx, ny, nz);
        if (occ.has(nk) && !layers.has(nk)) {
          layers.set(nk, layerNum);
          nextWave.push([nx, ny, nz]);
        }
      }
    }
    wave = nextWave;
  }
  return layers;
}

function getHiddenColors(blocks) {
  const exposed = getExposedColors(blocks);
  const all = new Set(blocks.map((b) => b.color));
  const hidden = new Set();
  for (const c of all) {
    if (!exposed.has(c)) hidden.add(c);
  }
  return hidden;
}

function assertConservationInvariant(g) {
  const blockCounts = [0, 0, 0, 0, 0];
  const ammoCounts = [0, 0, 0, 0, 0];

  for (const b of g.blocks) blockCounts[b.color]++;
  for (const t of g.reserve) if (t) ammoCounts[t.color] += t.ammo;
  for (const t of g.belt) if (t) ammoCounts[t.color] += t.ammo;

  assert.deepEqual(
    ammoCounts,
    blockCounts,
    `Ammo conservation mismatch on level ${g.level}: ammo=${ammoCounts} blocks=${blockCounts}`
  );
}

test('public contract and initial state defaults', () => {
  assert.equal(LEVEL_COUNT, 30, 'LEVEL_COUNT should be 30');
  assert.equal(CAPACITY, 5, 'CAPACITY must be 5');
  assert.ok(Array.isArray(LEVEL_NAMES) && LEVEL_NAMES.length === LEVEL_COUNT);
  assert.deepEqual(LEVEL_NAMES.slice(0, 9), [
    'Kalp',
    'Yıldız',
    'Roket',
    'Taç',
    'Elmas',
    'Mantar',
    'UFO',
    'Kale',
    'Gezegen',
  ]);
  assert.equal(new Set(LEVEL_NAMES).size, LEVEL_COUNT);
  for (const name of LEVEL_NAMES) {
    assert.ok(typeof name === 'string' && name.trim().length > 0);
  }

  const g = createGame();
  assert.equal(g.level, 0);
  assert.equal(g.angle, -0.38);
  assert.equal(g.phase, 0);
  assert.equal(g.status, 'playing');
  assert.equal(g.total, g.blocks.length);
  assert.ok(g.total > 200);
  assert.equal(g.reserve.length, 18);
  assert.equal(g.belt.length, CAPACITY);
  assert.ok(g.belt.every((slot) => slot === null));

  assert.equal(activeLayer(g), 0);
  assert.equal(layerReady(g), true);
  assert.equal(activeLayer(null), -1);
  assert.equal(layerReady(null), false);
  assert.equal(isActiveBlock(null, null), false);

  const blockIds = new Set();
  for (const b of g.blocks) {
    assert.ok(Number.isInteger(b.id) && !blockIds.has(b.id));
    blockIds.add(b.id);
    assert.ok(Number.isFinite(b.x) && Number.isFinite(b.y) && Number.isFinite(b.z));
    assert.ok(Number.isInteger(b.color) && b.color >= 0 && b.color <= 4);
    assert.ok(Number.isInteger(b.layer) && b.layer >= 0, 'Every block must have a 0-based integer layer');
    assert.equal(isActiveBlock(g, b), b.layer === 0);
  }

  const turretIds = new Set();
  for (const t of g.reserve) {
    assert.ok(t !== null);
    assert.ok(Number.isInteger(t.id) && !turretIds.has(t.id));
    turretIds.add(t.id);
    assert.ok(Number.isInteger(t.color) && t.color >= 0 && t.color <= 4);
    assert.ok(Number.isInteger(t.ammo) && t.ammo > 0);
  }

  // Level normalization
  assert.equal(createGame(LEVEL_COUNT).level, 0);
  assert.equal(createGame(-1).level, LEVEL_COUNT - 1);
});

test('level 0 heart geometry, stepped bulge, diagonal stripes, and hidden core', () => {
  const g = createGame(0);
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;

  for (const b of g.blocks) {
    minX = Math.min(minX, b.x); maxX = Math.max(maxX, b.x);
    minY = Math.min(minY, b.y); maxY = Math.max(maxY, b.y);
    minZ = Math.min(minZ, b.z); maxZ = Math.max(maxZ, b.z);
  }

  const width = maxX - minX + 1;
  const height = maxY - minY + 1;
  const depth = maxZ - minZ + 1;

  assert.ok(width >= 13 && width <= 15, `Heart width ${width} must be 13-15`);
  assert.ok(height >= 11 && height <= 13, `Heart height ${height} must be ~12`);
  assert.ok(depth >= 7 && depth <= 9, `Heart depth ${depth} must be 7-9`);
  assert.ok(maxZ > Math.abs(minZ), 'Heart front (+Z) should bulge slightly more than back');

  // Verify stepped front terrace heights
  const frontZLevels = new Set();
  const frontByXY = new Map();
  for (const b of g.blocks) {
    const key = `${b.x},${b.y}`;
    const prev = frontByXY.get(key);
    if (!prev || b.z > prev.z) frontByXY.set(key, b);
  }
  for (const b of frontByXY.values()) frontZLevels.add(b.z);
  assert.ok(frontZLevels.size >= 3, 'Heart front should be stepped/terraced');

  // Verify top cleft exists (heart silhouette check: empty at x=0, y=maxY while lobes exist on both sides)
  const set = buildOccupancySet(g.blocks);
  assert.ok(!set.has(`0,${maxY},0`), 'Heart should have a top cleft at x=0');
  assert.ok(set.has(`-3,${maxY},0`) && set.has(`3,${maxY},0`), 'Heart should have symmetric top lobes');
  assert.ok(set.has(`0,${minY},0`), 'Heart should taper to a bottom point at x=0');

  // Outer colors must be exactly 0 (pink), 1 (gold), 2 (turquoise); hidden must be 3 (purple), 4 (green)
  const exposedColors = getExposedColors(g.blocks);
  const hiddenColors = getHiddenColors(g.blocks);
  assert.deepEqual([...exposedColors].sort(), [0, 1, 2]);
  assert.deepEqual([...hiddenColors].sort(), [3, 4]);

  // Verify left-to-right diagonal stripe ordering on front face: pink (0) -> gold (1) -> turquoise (2)
  const sumX = [0, 0, 0];
  const cnt = [0, 0, 0];
  for (const b of frontByXY.values()) {
    assert.ok(b.color <= 2, 'Front face should only show outer colors');
    sumX[b.color] += b.x;
    cnt[b.color]++;
  }
  assert.ok(cnt[0] >= 25 && cnt[1] >= 25 && cnt[2] >= 25, 'All three outer stripes should be wide and prominent');
  const meanX0 = sumX[0] / cnt[0];
  const meanX1 = sumX[1] / cnt[1];
  const meanX2 = sumX[2] / cnt[2];
  assert.ok(meanX0 < meanX1 && meanX1 < meanX2, `Expected left->right pink<gold<turquoise, got ${meanX0}, ${meanX1}, ${meanX2}`);
});

test('all levels satisfy distinct shapes, hidden core protection, and balanced reserve invariants', () => {
  const signatures = new Set();

  for (let lv = 0; lv < LEVEL_COUNT; lv++) {
    const g = createGame(lv);
    const sig = g.blocks.map((b) => `${b.x},${b.y},${b.z}`).sort().join('|');
    assert.ok(!signatures.has(sig), `Level ${lv} must have a distinct shape`);
    signatures.add(sig);

    assert.ok(
      g.belt.length >= 3 && g.belt.length <= CAPACITY,
      `Level ${lv} belt length ${g.belt.length} must be in 3..${CAPACITY}`
    );

    if (lv >= 9) {
      assert.ok(
        g.total >= 400 && g.total <= 740,
        `Level ${lv + 1} (${LEVEL_NAMES[lv]}) block count ${g.total} should stay in 400..740`
      );
      // Verify 6-connectivity and safe coordinate bounds for all new 3D sculptures
      const setConn = buildOccupancySet(g.blocks);
      const visited = new Set([`${g.blocks[0].x},${g.blocks[0].y},${g.blocks[0].z}`]);
      const queue = [g.blocks[0]];
      for (let qi = 0; qi < queue.length; qi++) {
        const cur = queue[qi];
        assert.ok(
          Math.abs(cur.x) <= 10 && Math.abs(cur.y) <= 10 && Math.abs(cur.z) <= 10,
          `Level ${lv + 1} coordinate out of safe visual bounds`
        );
        for (const [dx, dy, dz] of DIRS6) {
          const nk = `${cur.x + dx},${cur.y + dy},${cur.z + dz}`;
          if (setConn.has(nk) && !visited.has(nk)) {
            visited.add(nk);
            queue.push({ x: cur.x + dx, y: cur.y + dy, z: cur.z + dz });
          }
        }
      }
      assert.equal(
        visited.size,
        g.blocks.length,
        `Level ${lv + 1} (${LEVEL_NAMES[lv]}) must be a single 6-connected 3D shape`
      );
    }

    const exposed = getExposedColors(g.blocks);
    const hidden = getHiddenColors(g.blocks);
    if (lv < 3) {
      assert.equal(exposed.size, 3, `Level ${lv} should have 3 outer exposed colors`);
      assert.equal(hidden.size, 2, `Level ${lv} should have 2 completely hidden interior colors`);
    } else {
      assert.ok(exposed.size >= 2 && exposed.size <= 3, `Level ${lv} should have 2-3 outer exposed colors`);
      assert.equal(exposed.size + hidden.size, 5, `Level ${lv} must use all 5 colors`);
      assert.ok(hidden.size >= 2, `Level ${lv} should have at least 2 completely hidden interior colors`);
    }

    // Every hidden-color block must have ALL 6 orthogonal neighbors occupied
    const set = buildOccupancySet(g.blocks);
    for (const b of g.blocks) {
      if (hidden.has(b.color)) {
        assert.equal(isExposedInSet(set, b), false, `Hidden block on level ${lv} must not be exposed`);
      }
    }

    // Reserve invariants
    assert.equal(g.reserve.length, 18);
    assertConservationInvariant(g);

    const hiddenTurrets = g.reserve.filter((t) => hidden.has(t.color));
    assert.ok(
      hiddenTurrets.length >= CAPACITY,
      `Level ${lv} must have >= ${CAPACITY} selectable hidden-color turrets, got ${hiddenTurrets.length}`
    );

    // Varied ammo numbers within each color
    for (let c = 0; c < 5; c++) {
      const ammos = g.reserve.filter((t) => t.color === c).map((t) => t.ammo);
      assert.ok(ammos.length >= 2, `Level ${lv} color ${c} should have multiple turrets`);
      assert.ok(new Set(ammos).size >= 2, `Level ${lv} color ${c} should have varied ammo values: ${ammos}`);
    }

    // Balanced across all 3 rows of 6
    for (let row = 0; row < 3; row++) {
      const rowColors = new Set(g.reserve.slice(row * 6, (row + 1) * 6).map((t) => t.color));
      assert.ok(rowColors.size >= 4, `Level ${lv} row ${row} should have diverse colors`);
    }
  }
});

test('deploy validation, warm-up delay (~0.3s), fire cadence (~0.17-0.23s), rotation, and belt phase', () => {
  const g = createGame(0);

  // Reject invalid deploy indices
  assert.equal(deploy(g, -1), -1);
  assert.equal(deploy(g, 18), -1);
  assert.equal(deploy(g, 1.5), -1);

  // Deploy one outer-color turret (pink = 0)
  const pinkIdx = g.reserve.findIndex((t) => t && t.color === 0);
  const turretRef = g.reserve[pinkIdx];
  const initialAmmo = turretRef.ammo;
  const slot = deploy(g, pinkIdx);

  assert.equal(slot, 0);
  assert.equal(g.reserve[pinkIdx], null);
  assert.equal(g.belt[slot], turretRef);
  assert.equal(deploy(g, pinkIdx), -1, 'Cannot deploy empty reserve slot');

  // Check rotation speed (~26s per 2*PI) and belt phase period (6-8s)
  const startAngle = g.angle;
  const startPhase = g.phase;

  // Before ~0.3s deploy delay: must not shoot yet
  const earlyShots = step(g, 0.25);
  assert.equal(earlyShots.length, 0, 'Should wait ~0.3s after deploy before firing first shot');

  const expectedRot = (2 * Math.PI / 26) * 0.25;
  assert.ok(Math.abs((g.angle - startAngle) - expectedRot) < 1e-4, 'Angle should advance at ~26s/rev');
  assert.ok(g.phase > startPhase && g.phase < 1, 'Phase should advance rightward');
  const impliedBeltPeriod = 0.25 / (g.phase - startPhase);
  assert.ok(impliedBeltPeriod >= 6 && impliedBeltPeriod <= 8, `Belt period ${impliedBeltPeriod}s should be 6-8s`);

  // Step fine-grained and record exact shot timestamps
  const shotTimes = [];
  let t = 0.25;
  const dt = 0.01;
  for (let i = 0; i < 120 && shotTimes.length < 5; i++) {
    const shots = step(g, dt);
    t += dt;
    for (const s of shots) {
      assert.equal(s.slot, slot);
      assert.equal(s.turret, turretRef);
      assert.equal(s.block.color, 0);
      assert.ok(!g.blocks.includes(s.block), 'Shot block must be removed immediately');
      shotTimes.push(t);
    }
  }

  assert.ok(shotTimes.length >= 4, 'Should fire multiple shots');
  assert.ok(shotTimes[0] >= 0.29 && shotTimes[0] <= 0.34, `First shot at ${shotTimes[0]}s should be ~0.3s`);

  for (let i = 1; i < shotTimes.length; i++) {
    const interval = shotTimes[i] - shotTimes[i - 1];
    assert.ok(interval >= 0.17 && interval <= 0.23, `Shot interval ${interval.toFixed(3)}s should be in 0.17-0.23s`);
  }

  assert.equal(turretRef.ammo, initialAmmo - shotTimes.length);
  assertConservationInvariant(g);

  // Run until turret exhausts all ammo and leaves the belt
  let totalFired = shotTimes.length;
  let lastShot = null;
  for (let i = 0; i < 400 && g.belt[slot] !== null; i++) {
    const shots = step(g, 0.05);
    totalFired += shots.length;
    if (shots.length > 0) lastShot = shots[shots.length - 1];
  }

  assert.equal(totalFired, initialAmmo);
  assert.equal(turretRef.ammo, 0);
  assert.equal(g.belt[slot], null, 'Turret must clear its belt slot when ammo hits 0');
  assert.equal(lastShot.turret, turretRef, 'Final shot must still return turret reference');
  assertConservationInvariant(g);
});

test('geometric visibility respects rotation and avoids vertical-extreme lockups', () => {
  // 1) Back-facing block waits for rotation to face camera
  const gBack = createGame(0);
  // Replace blocks with a 2-block occlusion setup:
  // Front shield block (color 1) at (0, 0, +1) and rear target block (color 0) at (0, 0, -1),
  // plus side/top/bottom shields around rear block EXCEPT -Z face so it only faces -Z!
  gBack.blocks.length = 0;
  gBack.blocks.push(
    { id: 1, x: 0, y: 0, z: 0, color: 0 },   // target: only -Z face is open!
    { id: 2, x: 0, y: 0, z: 1, color: 1 },   // blocks +Z
    { id: 3, x: 1, y: 0, z: 0, color: 1 },   // blocks +X
    { id: 4, x: -1, y: 0, z: 0, color: 1 },  // blocks -X
    { id: 5, x: 0, y: 1, z: 0, color: 1 },   // blocks +Y
    { id: 6, x: 0, y: -1, z: 0, color: 1 },  // blocks -Y
  );
  gBack.angle = 0; // Camera looks from +Z -> rear (-Z) face is turned away

  const pinkIdx = gBack.reserve.findIndex((t) => t && t.color === 0);
  deploy(gBack, pinkIdx);

  // For the first ~5 seconds (angle 0 -> ~1.2 rad), -Z face still points away from camera
  const earlyHits = step(gBack, 4.0);
  assert.equal(earlyHits.length, 0, 'Back-only exposed block must not be shot while facing away from camera');

  // Continue rotating past half-turn (~13s): -Z face rotates toward +Z camera and gets shot!
  let rotatedHits = 0;
  for (let i = 0; i < 150; i++) {
    rotatedHits += step(gBack, 0.1).length;
    if (rotatedHits > 0) break;
  }
  assert.equal(rotatedHits, 1, 'Back-only exposed block must be shot once rotation reveals it');

  // 2) Vertical-extreme block (ONLY -Y face open, occluded from +18deg elevation at all angles)
  const gUnder = createGame(0);
  gUnder.blocks.length = 0;
  gUnder.blocks.push(
    { id: 1, x: 0, y: 0, z: 0, color: 0 },   // target: ONLY -Y face is open!
    { id: 2, x: 0, y: 1, z: 0, color: 1 },   // cap above (+Y)
    { id: 3, x: 1, y: 0, z: 0, color: 1 },   // +X wall
    { id: 4, x: -1, y: 0, z: 0, color: 1 },  // -X wall
    { id: 5, x: 0, y: 0, z: 1, color: 1 },   // +Z wall
    { id: 6, x: 0, y: 0, z: -1, color: 1 },  // -Z wall
  );

  const pinkIdx2 = gUnder.reserve.findIndex((t) => t && t.color === 0);
  deploy(gUnder, pinkIdx2);

  let underHits = 0;
  for (let i = 0; i < 100; i++) {
    underHits += step(gUnder, 0.1).length;
    if (underHits > 0) break;
  }
  assert.equal(underHits, 1, 'Bottom-only (-Y) exposed block must not lock permanently under +18deg camera');
});

test('loss condition triggers when belt is full with no shootable exposed colors (every level)', () => {
  for (let lv = 0; lv < LEVEL_COUNT; lv++) {
    const g = createGame(lv);
    const hidden = getHiddenColors(g.blocks);
    const hiddenIndices = [];
    for (let i = 0; i < g.reserve.length; i++) {
      if (g.reserve[i] && hidden.has(g.reserve[i].color)) {
        hiddenIndices.push(i);
      }
    }

    assert.ok(hiddenIndices.length >= CAPACITY);

    const slots = g.belt.length;
    assert.ok(slots >= 3 && slots <= CAPACITY, `Level ${lv} belt slots ${slots} must be in 3..${CAPACITY}`);
    for (let k = 0; k < slots - 1; k++) {
      const slot = deploy(g, hiddenIndices[k]);
      assert.equal(slot, k);
      assert.equal(g.status, 'playing');
    }

    // Step briefly: no shots should happen because all 4 are hidden colors
    assert.equal(step(g, 1.0).length, 0);
    assert.equal(g.status, 'playing');

    const lastSlot = deploy(g, hiddenIndices[slots - 1]);
    assert.equal(lastSlot, slots - 1);
    assert.equal(g.status, 'lost', `Level ${lv} must transition to lost when ${slots} hidden turrets fill the belt`);

    // Further deploys and steps must be no-ops
    const otherIdx = g.reserve.findIndex((t) => t !== null);
    assert.equal(deploy(g, otherIdx), -1);
    assert.deepEqual(step(g, 1.0), []);
  }
});

test('mid-game deadlock transitions to lost inside step when last exposed matching block is destroyed', () => {
  const g = createGame(0);
  // Construct a tiny 2-block sculpture:
  // Outer block (color 0) covering nothing useful to the other 4 turrets (colors 3, 4),
  // and inner/remaining block (color 1) not matched by any belt turret.
  g.blocks.length = 0;
  g.blocks.push(
    { id: 1, x: 0, y: 0, z: 1, color: 0 },
    { id: 2, x: 0, y: 0, z: 0, color: 1 },
  );

  // Deploy 4 hidden turrets (color 3/4) + 1 pink turret (color 0, ammo > 1)
  const hiddenIdx = [];
  for (let i = 0; i < g.reserve.length && hiddenIdx.length < 4; i++) {
    if (g.reserve[i] && (g.reserve[i].color === 3 || g.reserve[i].color === 4)) {
      hiddenIdx.push(i);
    }
  }
  const pinkIdx = g.reserve.findIndex((t) => t && t.color === 0);
  for (const idx of hiddenIdx) deploy(g, idx);
  deploy(g, pinkIdx);

  // Belt is full (5/5), NOT lost yet because color 0 has 1 exposed block!
  assert.equal(g.status, 'playing');

  // Step past deploy delay: pink shoots block 1 (ammo still > 0), only color 1 block remains -> lost!
  const shots = step(g, 0.5);
  assert.equal(shots.length, 1);
  assert.equal(shots[0].block.id, 1);
  assert.equal(g.blocks.length, 1);
  assert.equal(g.status, 'lost');
});

test('full playthrough reaches won status on every level without cheating or invariant violations', () => {
  for (let lv = 0; lv < LEVEL_COUNT; lv++) {
    const g = createGame(lv);
    let totalShots = 0;
    let simTime = 0;
    let lastShotTime = 0;
    let maxShotGap = 0;
    const dt = 1 / 60;
    const maxSimSeconds = 200;
    let prevActiveLayer = activeLayer(g);
    assert.equal(prevActiveLayer, 0);

    while (g.status === 'playing' && simTime < maxSimSeconds) {
      // Deploy a reserve turret whose color is currently exposed whenever a belt slot is free
      const emptySlot = g.belt.indexOf(null);
      if (emptySlot !== -1) {
        const activeColors = exposedColors(g);
        // Prefer colors that have exposed blocks and aren't over-stacked on the belt
        const beltColorLoad = [0, 0, 0, 0, 0];
        for (const t of g.belt) if (t) beltColorLoad[t.color]++;

        let pickIdx = -1;
        let bestLoad = Infinity;
        for (let i = 0; i < g.reserve.length; i++) {
          const t = g.reserve[i];
          if (!t || !activeColors.has(t.color)) continue;
          if (beltColorLoad[t.color] < bestLoad) {
            bestLoad = beltColorLoad[t.color];
            pickIdx = i;
          }
        }

        if (pickIdx !== -1) {
          const assigned = deploy(g, pickIdx);
          assert.ok(assigned >= 0 && assigned < g.belt.length);
        }
      }

      // Snapshot occupancy BEFORE step to prove every shot hits an exposed block
      const preSet = buildOccupancySet(g.blocks);
      const shots = step(g, dt);
      simTime += dt;

      if (shots.length > 0) {
        for (const s of shots) {
          assert.ok(isExposedInSet(preSet, s.block), `Level ${lv}: shot hit a non-exposed interior block!`);
          preSet.delete(`${s.block.x},${s.block.y},${s.block.z}`);
          totalShots++;
        }
        if (totalShots > shots.length) {
          const gap = simTime - lastShotTime;
          if (gap > maxShotGap) maxShotGap = gap;
        }
        lastShotTime = simTime;
        assertConservationInvariant(g);
      }

      const nextLayer = activeLayer(g);
      if (nextLayer >= 0) {
        assert.ok(
          nextLayer >= prevActiveLayer,
          `Level ${lv}: activeLayer must progress monotonically (${prevActiveLayer} -> ${nextLayer})`
        );
        prevActiveLayer = nextLayer;
      }
    }

    assert.equal(g.status, 'won', `Level ${lv} should be won (status=${g.status}, remaining=${g.blocks.length}, time=${simTime.toFixed(1)}s)`);
    assert.ok(maxShotGap < 27, `Level ${lv} should not stall indefinitely between shots (maxGap=${maxShotGap.toFixed(2)}s)`);
    assert.equal(activeLayer(g), -1);
    assert.equal(layerReady(g), false);
    assert.equal(g.blocks.length, 0);
    assert.equal(totalShots, g.total);
    assert.ok(g.reserve.every((t) => t === null), `Level ${lv}: all reserve turrets should be used`);
    assert.ok(g.belt.every((t) => t === null), `Level ${lv}: all belt turrets should be depleted`);
    assert.deepEqual(step(g, 0.5), [], 'No shots after winning');
  }
});

test('sequential outer-then-inner clearing wins cleanly without long stalls on rare last blocks', () => {
  for (let lv = 0; lv < LEVEL_COUNT; lv++) {
    const g = createGame(lv);
    const outer = getActiveExposedColors(g.blocks);
    let simTime = 0;
    const dt = 0.05;

    while (g.status === 'playing' && simTime < 260) {
      // Keep up to 3 turrets active, prioritizing all active-layer colors in order
      const activeCount = g.belt.filter((t) => t !== null).length;
      if (activeCount < 3) {
        const exposedNow = getActiveExposedColors(g.blocks);
        let pickIdx = g.reserve.findIndex((t) => t && outer.has(t.color) && exposedNow.has(t.color));
        if (pickIdx === -1) {
          pickIdx = g.reserve.findIndex((t) => t && exposedNow.has(t.color));
        }
        if (pickIdx !== -1) deploy(g, pickIdx);
      }

      const preSet = buildOccupancySet(g.blocks);
      const shots = step(g, dt);
      for (const s of shots) {
        assert.ok(isExposedInSet(preSet, s.block), `Level ${lv}: sequential strategy shot buried interior block`);
        preSet.delete(`${s.block.x},${s.block.y},${s.block.z}`);
      }
      simTime += dt;
    }

    assert.equal(g.status, 'won', `Level ${lv} sequential strategy must win (remaining=${g.blocks.length})`);
    assert.equal(g.blocks.length, 0);
    assertConservationInvariant(g);
  }
});

function computeColorShellDepths(blocks) {
  const set = buildOccupancySet(blocks);
  const depth = new Map();
  const queue = [];
  for (const b of blocks) {
    const key = `${b.x},${b.y},${b.z}`;
    if (isExposedInSet(set, b)) {
      depth.set(key, 0);
      queue.push(b);
    }
  }
  for (let i = 0; i < queue.length; i++) {
    const b = queue[i];
    const nextD = depth.get(`${b.x},${b.y},${b.z}`) + 1;
    for (const [dx, dy, dz] of DIRS6) {
      const nk = `${b.x + dx},${b.y + dy},${b.z + dz}`;
      if (set.has(nk) && !depth.has(nk)) {
        depth.set(nk, nextD);
        queue.push({ x: b.x + dx, y: b.y + dy, z: b.z + dz });
      }
    }
  }
  const minDepthByColor = [Infinity, Infinity, Infinity, Infinity, Infinity];
  for (const b of blocks) {
    const d = depth.get(`${b.x},${b.y},${b.z}`);
    if (d < minDepthByColor[b.color]) minDepthByColor[b.color] = d;
  }
  return minDepthByColor;
}

test('campaign pacing, preserved levels 1-9, milestones, and nested color layers across 30 levels', () => {
  const preservedTotals = [644, 506, 518, 550, 539, 657, 699, 751, 663];
  const relaxedMilestones = new Set([11, 19, 24]); // 1-based levels 12, 20, 25
  const hardMilestones = new Set([9, 14, 18, 23, 29]); // 1-based levels 10, 15, 19, 24, 30
  const firstNineOuterSets = new Set();
  let prevOuterKey = '';

  for (let lv = 0; lv < LEVEL_COUNT; lv++) {
    const g = createGame(lv);
    const exposed = getExposedColors(g.blocks);
    const outerKey = [...exposed].sort().join(',');

    if (lv < 9) {
      assert.equal(g.total, preservedTotals[lv], `Level ${lv + 1} should preserve original geometry`);
      assert.ok(!firstNineOuterSets.has(outerKey), `Level ${lv + 1} (${LEVEL_NAMES[lv]}) must have a distinct outer color set`);
      firstNineOuterSets.add(outerKey);
    }
    assert.notEqual(
      outerKey,
      prevOuterKey,
      `Level ${lv + 1} (${LEVEL_NAMES[lv]}) should vary outer colors from previous level`
    );
    prevOuterKey = outerKey;

    if (lv >= 3) {
      const minDepths = computeColorShellDepths(g.blocks);
      const distinctLayerDepths = new Set(minDepths);
      const expectedLayers = exposed.size === 2 ? 4 : 3;
      assert.ok(
        distinctLayerDepths.size >= expectedLayers,
        `Level ${lv + 1} (${LEVEL_NAMES[lv]}) expected >= ${expectedLayers} nested color layers, got depths ${minDepths}`
      );
      assert.ok(
        Math.max(...minDepths) >= expectedLayers - 1,
        `Level ${lv + 1} (${LEVEL_NAMES[lv]}) deepest layer should start at depth >= ${expectedLayers - 1}, got ${minDepths}`
      );
    }

    if (relaxedMilestones.has(lv)) {
      assert.equal(g.belt.length, 5, `Power-intro level ${lv + 1} should be relaxed (5 belt slots)`);
      assert.equal(exposed.size, 3, `Power-intro level ${lv + 1} should expose 3 outer colors`);
      assert.ok(g.total <= 580, `Power-intro level ${lv + 1} should stay light/moderate, got ${g.total}`);
    }

    if (hardMilestones.has(lv)) {
      assert.equal(g.belt.length, 3, `Hard milestone level ${lv + 1} should have 3 belt slots`);
      assert.equal(exposed.size, 2, `Hard milestone level ${lv + 1} should expose only 2 outer colors`);
      const minDepths = computeColorShellDepths(g.blocks);
      assert.ok(new Set(minDepths).size >= 4, `Hard milestone level ${lv + 1} must have 4 nested layers`);
    }
  }

  // Levels 6-9 include breathing room before level 10's hard milestone
  assert.equal(createGame(6).belt.length, 4);
  assert.equal(createGame(7).belt.length, 3);
  assert.equal(createGame(8).belt.length, 4);
});

test('exposedColors returns live Set<number> matching exterior-exposed blocks across gameplay', () => {
  assert.deepEqual([...exposedColors(null)], []);

  for (let lv = 0; lv < LEVEL_COUNT; lv++) {
    const g = createGame(lv);
    const apiExposed = exposedColors(g);
    assert.ok(apiExposed instanceof Set);
    assert.deepEqual([...apiExposed].sort(), [...getActiveExposedColors(g.blocks)].sort());
  }

  // Verify exposedColors starts strictly on outer colors, then reveals inner colors as openings breach them
  const g = createGame(6); // UFO (2 outer colors -> reveals hidden colors as outer blocks peel away)
  const initialExposed = exposedColors(g);
  assert.equal(initialExposed.size, 2);

  let unlockedInner = false;
  let simTime = 0;
  while (g.status === 'playing' && simTime < 200) {
    const exp = exposedColors(g);
    const geom = getExposedColors(g.blocks);
    for (const c of exp) {
      assert.ok(geom.has(c), `exposedColors color ${c} must actually be geometrically exposed`);
    }
    if ([...exp].some((c) => !initialExposed.has(c))) {
      unlockedInner = true;
    }

    if (g.belt.includes(null)) {
      const load = [0, 0, 0, 0, 0];
      for (const t of g.belt) if (t) load[t.color]++;
      let best = -1;
      let bestLoad = Infinity;
      for (let i = 0; i < g.reserve.length; i++) {
        const t = g.reserve[i];
        if (!t || !exp.has(t.color)) continue;
        if (load[t.color] < bestLoad) {
          bestLoad = load[t.color];
          best = i;
        }
      }
      if (best !== -1) deploy(g, best);
    }
    step(g, 0.05);
    simTime += 0.05;
  }

  assert.equal(g.status, 'won');
  assert.ok(unlockedInner, 'Inner colors must appear in exposedColors once openings expose them');
  assert.equal(exposedColors(g).size, 0, 'Won game should have no exposed colors');
});

test('createDailyGame is deterministic, uses non-heavy levels with permuted colors, custom reserve, and is solvable', () => {
  const seedA = 20261218;
  const g1 = createDailyGame(seedA);
  const g2 = createDailyGame(seedA);
  assert.deepEqual(g1, g2, 'Same YYYYMMDD seed must produce identical daily game');

  const seeds = [
    20260101, 20260102, 20260103, 20260104, 20260105, 20260106,
    20260107, 20260108, 20260109, 20260110, 20260111, 20260112,
    20260214, 20260321, 20260405, 20260519, 20260615, 20260722,
    20260808, 20260909, 20261014, 20261130, 20261218, 20261219,
    20261220, 20261225, 20270101, 20270211, 20270317, 20270428,
    20270505, 20270619, 20270704, 20270812, 20270923, 20271031,
  ];

  const seenLevels = new Set();
  const seenReserveSigs = new Set();

  for (const seed of seeds) {
    const daily = createDailyGame(seed);
    assert.ok(
      Number.isInteger(daily.level) && daily.level >= 3 && daily.level < LEVEL_COUNT,
      `Daily seed ${seed} level ${daily.level} must be in 3..${LEVEL_COUNT - 1}`
    );
    seenLevels.add(daily.level);

    // Daily puzzles should stay approachable (not heavy)
    assert.ok(
      daily.belt.length >= 4 && daily.belt.length <= CAPACITY,
      `Daily seed ${seed} belt length ${daily.belt.length} should be 4..${CAPACITY}`
    );
    assert.ok(
      daily.total <= 670,
      `Daily seed ${seed} (level ${daily.level + 1}) should not be too heavy, got ${daily.total} blocks`
    );

    // Geometry coordinates must match the base campaign level indicated by daily.level
    const base = createGame(daily.level);
    const dailyCoords = daily.blocks.map((b) => `${b.x},${b.y},${b.z}`).sort().join('|');
    const baseCoords = base.blocks.map((b) => `${b.x},${b.y},${b.z}`).sort().join('|');
    assert.equal(dailyCoords, baseCoords, `Daily seed ${seed} geometry must match level ${daily.level}`);

    // Colors must be a non-identity permutation of the base level
    const baseColorMap = new Map(base.blocks.map((b) => [`${b.x},${b.y},${b.z}`, b.color]));
    const perm = new Map();
    for (const b of daily.blocks) {
      const bc = baseColorMap.get(`${b.x},${b.y},${b.z}`);
      if (perm.has(bc)) {
        assert.equal(perm.get(bc), b.color, `Daily seed ${seed} must apply consistent color permutation`);
      } else {
        perm.set(bc, b.color);
      }
    }
    assert.equal(perm.size, 5);
    assert.equal(new Set(perm.values()).size, 5);
    assert.ok(
      [...perm.entries()].some(([from, to]) => from !== to),
      `Daily seed ${seed} must permute colors relative to base level`
    );

    // Reserve invariants and custom order/distribution
    assert.equal(daily.reserve.length, 18);
    assert.equal(daily.belt.length, Math.max(4, base.belt.length));
    assertConservationInvariant(daily);

    const dailyResSig = daily.reserve.map((t) => `${t.color}:${t.ammo}`).join(',');
    const baseResSig = base.reserve.map((t) => `${t.color}:${t.ammo}`).join(',');
    assert.notEqual(dailyResSig, baseResSig, `Daily seed ${seed} must differ from base reserve`);
    seenReserveSigs.add(dailyResSig);

    const hidden = getHiddenColors(daily.blocks);
    assert.ok(hidden.size >= 2);
    assert.ok(daily.reserve.filter((t) => hidden.has(t.color)).length >= CAPACITY);

    for (let c = 0; c < 5; c++) {
      const ammos = daily.reserve.filter((t) => t.color === c).map((t) => t.ammo);
      assert.ok(ammos.length >= 2, `Daily seed ${seed} color ${c} needs >= 2 turrets`);
      assert.ok(new Set(ammos).size >= 2, `Daily seed ${seed} color ${c} needs varied ammo`);
    }
    for (let row = 0; row < 3; row++) {
      const rowColors = new Set(daily.reserve.slice(row * 6, (row + 1) * 6).map((t) => t.color));
      assert.ok(rowColors.size >= 4, `Daily seed ${seed} row ${row} needs >= 4 colors`);
    }
  }

  assert.ok(seenLevels.size >= 12, `Daily seeds should cover wide geometry variety, got ${seenLevels.size}`);
  assert.equal(seenReserveSigs.size, seeds.length, 'Distinct dates should yield distinct daily reserves');

  // Verify solvability across distinct daily geometries
  const testedGeom = new Set();
  for (const seed of seeds) {
    const daily = createDailyGame(seed);
    if (testedGeom.has(daily.level)) continue;
    testedGeom.add(daily.level);

    let simTime = 0;
    while (daily.status === 'playing' && simTime < 180) {
      if (daily.belt.includes(null)) {
        const exp = exposedColors(daily);
        const load = [0, 0, 0, 0, 0];
        for (const t of daily.belt) if (t) load[t.color]++;
        let pick = -1;
        let bestLoad = Infinity;
        for (let i = 0; i < daily.reserve.length; i++) {
          const t = daily.reserve[i];
          if (!t || !exp.has(t.color)) continue;
          if (load[t.color] < bestLoad) {
            bestLoad = load[t.color];
            pick = i;
          }
        }
        if (pick !== -1) deploy(daily, pick);
      }
      step(daily, 0.05);
      simTime += 0.05;
    }

    assert.equal(daily.status, 'won', `Daily seed ${seed} (level ${daily.level}) must be solvable`);
    assert.equal(daily.blocks.length, 0);
    assertConservationInvariant(daily);
  }
});

test('rescue restores the most recently deployed remaining belt turret to its old reserve slot', () => {
  // Invalid states return -1
  assert.equal(rescue(null), -1);
  const g0 = createGame(0);
  assert.equal(rescue(g0), -1, 'Cannot rescue while playing with empty belt');

  // 1) Direct deploy-triggered loss
  const hidden = getHiddenColors(g0.blocks);
  const hiddenIdx = g0.reserve
    .map((t, i) => (t && hidden.has(t.color) ? i : -1))
    .filter((i) => i >= 0);

  for (let k = 0; k < CAPACITY - 1; k++) deploy(g0, hiddenIdx[k]);
  assert.equal(rescue(g0), -1, 'Cannot rescue before status is lost');

  const lastReserveIdx = hiddenIdx[CAPACITY - 1];
  const lastTurret = g0.reserve[lastReserveIdx];
  const lastAmmo = lastTurret.ammo;
  const lastSlot = deploy(g0, lastReserveIdx);
  assert.equal(g0.status, 'lost');

  const restoredIdx = rescue(g0);
  assert.equal(restoredIdx, lastReserveIdx);
  assert.equal(g0.status, 'playing');
  assert.equal(g0.belt[lastSlot], null);
  assert.equal(g0.reserve[lastReserveIdx], lastTurret);
  assert.equal(g0.reserve[lastReserveIdx].ammo, lastAmmo);
  assertConservationInvariant(g0);
  assert.equal(rescue(g0), -1, 'Second rescue while playing must return -1');

  // 2) Mid-game loss after partial firing preserves remaining ammo AND picks latest remaining deploy even in slot 0
  const gMid = createGame(0);
  gMid.blocks.length = 0;
  // Color 2 has 1 block so slot 0 turret can deplete if ammo===1, OR let's make slot 0 turret deplete cleanly:
  const c2Idx = gMid.reserve.findIndex((t) => t && t.color === 2);
  const c2Ammo = gMid.reserve[c2Idx].ammo;
  for (let i = 0; i < c2Ammo; i++) {
    gMid.blocks.push({ id: i + 1, x: i - Math.floor(c2Ammo / 2), y: 2, z: 2, color: 2 });
  }
  // Plus 2 blocks of color 0 and 1 block of color 1 (unmatched by belt once color 0 finishes!)
  gMid.blocks.push(
    { id: 1001, x: 0, y: 0, z: 2, color: 0 },
    { id: 1002, x: 1, y: 0, z: 2, color: 0 },
    { id: 1003, x: 0, y: 0, z: 0, color: 1 }
  );

  // Deploy c2 into slot 0, then 4 hidden (color 3/4) turrets into slots 1..4
  const hIdx = gMid.reserve
    .map((t, i) => (t && (t.color === 3 || t.color === 4) ? i : -1))
    .filter((i) => i >= 0);
  assert.equal(deploy(gMid, c2Idx), 0);
  for (let k = 0; k < 4; k++) assert.equal(deploy(gMid, hIdx[k]), k + 1);

  // Step until slot 0 turret exhausts all its ammo and vacates slot 0!
  for (let i = 0; i < 400 && gMid.belt[0] !== null; i++) {
    step(gMid, 0.05);
  }
  assert.equal(gMid.belt[0], null, 'Slot 0 should now be empty while slots 1..4 remain occupied');
  assert.equal(gMid.status, 'playing');

  // Now deploy a pink turret (color 0, ammo > 2) into the vacated slot 0!
  const pinkIdx = gMid.reserve.findIndex((t) => t && t.color === 0);
  const pinkTurret = gMid.reserve[pinkIdx];
  const pinkInitialAmmo = pinkTurret.ammo;
  assert.ok(pinkInitialAmmo > 2);
  assert.equal(deploy(gMid, pinkIdx), 0, 'Most recently deployed turret should occupy slot 0');
  assert.equal(gMid.status, 'playing');

  // Step until pink destroys both color-0 blocks -> deadlock -> lost!
  let firedByPink = 0;
  for (let i = 0; i < 60 && gMid.status === 'playing'; i++) {
    firedByPink += step(gMid, 0.05).length;
  }
  assert.equal(firedByPink, 2);
  assert.equal(gMid.status, 'lost');
  assert.equal(pinkTurret.ammo, pinkInitialAmmo - 2);

  // Rescue MUST pick slot 0 (most recently deployed among remaining belt turrets), NOT slot 4!
  const rescuedSlot0Idx = rescue(gMid);
  assert.equal(rescuedSlot0Idx, pinkIdx, 'Rescue must return the most recently deployed remaining turret');
  assert.equal(gMid.status, 'playing');
  assert.equal(gMid.belt[0], null);
  assert.equal(gMid.reserve[pinkIdx], pinkTurret);
  assert.equal(gMid.reserve[pinkIdx].ammo, pinkInitialAmmo - 2, 'Rescued turret must retain remaining ammo');
  assert.ok(gMid.belt.slice(1).every((t) => t !== null), 'Other belt turrets must stay in place');

  // 3) Full recovery to won after rescue on a real level
  const gWin = createGame(3);
  const h3 = getHiddenColors(gWin.blocks);
  const h3Idx = gWin.reserve
    .map((t, i) => (t && h3.has(t.color) ? i : -1))
    .filter((i) => i >= 0);
  for (let k = 0; k < gWin.belt.length; k++) deploy(gWin, h3Idx[k]);
  assert.equal(gWin.status, 'lost');
  assert.equal(hasExposedMatch(gWin), false);

  const backIdx = rescue(gWin);
  assert.equal(backIdx, h3Idx[gWin.belt.length - 1]);
  assert.equal(gWin.status, 'playing');
  assertConservationInvariant(gWin);

  // Finish the rescued game cleanly
  let simTime = 0;
  while (gWin.status === 'playing' && simTime < 220) {
    if (gWin.belt.includes(null)) {
      const exp = exposedColors(gWin);
      const pick = gWin.reserve.findIndex((t) => t && exp.has(t.color));
      if (pick !== -1) deploy(gWin, pick);
    }
    step(gWin, 0.05);
    simTime += 0.05;
  }
  assert.equal(gWin.status, 'won', 'Rescued game must remain completely solvable');
  assert.equal(rescue(gWin), -1, 'Cannot rescue a won game');
  assertConservationInvariant(gWin);

  // 4) Recovery on final 3-slot peak level (level 30: Piramit)
  const gFinal = createGame(LEVEL_COUNT - 1);
  assert.equal(gFinal.belt.length, 3);
  const hFinal = getHiddenColors(gFinal.blocks);
  const hFinalIdx = gFinal.reserve
    .map((t, i) => (t && hFinal.has(t.color) ? i : -1))
    .filter((i) => i >= 0);
  for (let k = 0; k < 3; k++) deploy(gFinal, hFinalIdx[k]);
  assert.equal(gFinal.status, 'lost');
  assert.equal(rescue(gFinal), hFinalIdx[2]);
  assert.equal(gFinal.status, 'playing');
  assertConservationInvariant(gFinal);
});

test('immutable 0-based 6-dir BFS shell layers across all 30 levels and enclosed interior cavities', () => {
  for (let lv = 0; lv < LEVEL_COUNT; lv++) {
    const g = createGame(lv);
    const expected = computeExpectedLayers(g.blocks);
    const initialById = new Map();

    for (const b of g.blocks) {
      assert.equal(
        b.layer,
        expected.get(`${b.x},${b.y},${b.z}`),
        `Level ${lv}: block ${b.id} layer mismatch`
      );
      initialById.set(b.id, b.layer);
    }

    // Punch a hole in layer 0 and verify remaining blocks keep their immutable initial layer index
    const outerColor = [...exposedColors(g)][0];
    const outerIdx = g.reserve.findIndex((t) => t && t.color === outerColor);
    deploy(g, outerIdx);
    step(g, 1.2);

    for (const b of g.blocks) {
      assert.equal(
        b.layer,
        initialById.get(b.id),
        `Level ${lv}: block ${b.id} layer must stay immutable after outer blocks are destroyed`
      );
    }
  }

  // Enclosed interior cavity: 5x5x5 cube with empty center (0,0,0)
  // Blocks at (±1,0,0), (0,±1,0), (0,0,±1) touch the enclosed cavity, NOT exterior air -> must be layer 1!
  const gHollow = createGame(0);
  gHollow.blocks.length = 0;
  let nextId = 1;
  for (let x = -2; x <= 2; x++) {
    for (let y = -2; y <= 2; y++) {
      for (let z = -2; z <= 2; z++) {
        if (x === 0 && y === 0 && z === 0) continue; // enclosed interior void
        const isOuter = Math.abs(x) === 2 || Math.abs(y) === 2 || Math.abs(z) === 2;
        gHollow.blocks.push({ id: nextId++, x, y, z, color: isOuter ? 0 : 4 });
      }
    }
  }

  assert.equal(activeLayer(gHollow), 0);
  assert.deepEqual([...exposedColors(gHollow)], [0]);
  for (const b of gHollow.blocks) {
    const isOuter = Math.abs(b.x) === 2 || Math.abs(b.y) === 2 || Math.abs(b.z) === 2;
    assert.equal(b.layer, isOuter ? 0 : 1, `Cavity-adjacent block (${b.x},${b.y},${b.z}) must not be layer 0`);
    assert.equal(isActiveBlock(gHollow, b), isOuter);
  }

  // Hollow 5x5x5 shell (wall thickness 1) with a floating green block inside the 3x3x3 enclosed cavity
  const gFloat = createGame(0);
  gFloat.blocks.length = 0;
  nextId = 1;
  for (let x = -2; x <= 2; x++) {
    for (let y = -2; y <= 2; y++) {
      for (let z = -2; z <= 2; z++) {
        const isOuter = Math.abs(x) === 2 || Math.abs(y) === 2 || Math.abs(z) === 2;
        if (isOuter) {
          gFloat.blocks.push({ id: nextId++, x, y, z, color: 0 });
        }
      }
    }
  }
  const coreBlock = { id: nextId++, x: 0, y: 0, z: 0, color: 4 };
  gFloat.blocks.push(coreBlock);

  assert.equal(activeLayer(gFloat), 0);
  assert.equal(coreBlock.layer, 1, 'Floating block inside enclosed cavity must be layer 1, not layer 0');
  assert.equal(isActiveBlock(gFloat, coreBlock), false);
  assert.deepEqual([...exposedColors(gFloat)], [0]);
});

test('covered inner colors never shoot before an opening exposes them, and immediately shoot once opened (all 30 levels & all 5 colors)', () => {
  const testedInnerColors = new Set();

  const verifyCoveredThenOpened = (g, label) => {
    const initialOuter = exposedColors(g);
    const hiddenColors = new Set();
    for (const b of g.blocks) {
      if (!initialOuter.has(b.color)) hiddenColors.add(b.color);
    }
    assert.ok(hiddenColors.size >= 1, `${label}: must have hidden inner colors`);

    // 1) Before any outer block is broken, hidden-color turrets MUST NOT fire or lose ammo
    const hiddenColor = [...hiddenColors][0];
    const hiddenIdx = g.reserve.findIndex((t) => t && t.color === hiddenColor);
    const hiddenTurret = g.reserve[hiddenIdx];
    const initialAmmo = hiddenTurret.ammo;
    testedInnerColors.add(hiddenColor);

    deploy(g, hiddenIdx);
    const earlyShots = step(g, 2.0);
    assert.equal(earlyShots.length, 0, `${label}: hidden color ${hiddenColor} must not shoot when covered`);
    assert.equal(hiddenTurret.ammo, initialAmmo);
    assert.equal(exposedColors(g).has(hiddenColor), false);

    // 2) Now deploy outer colors until an opening reveals blocks of hiddenColor;
    //    once exposed (and past 0.15s uncover delay), hiddenTurret MUST shoot even while outer blocks remain!
    let shotWhileOuterRemains = false;
    for (let i = 0; i < 600 && g.status === 'playing'; i++) {
      if (g.belt.includes(null)) {
        const exp = exposedColors(g);
        const outerIdx = g.reserve.findIndex((t) => t && initialOuter.has(t.color) && exp.has(t.color));
        if (outerIdx !== -1 && g.belt.filter((t) => t === null).length > 0) {
          deploy(g, outerIdx);
        }
      }
      const shots = step(g, 0.05);
      for (const s of shots) {
        if (s.turret === hiddenTurret && g.blocks.some((b) => b.layer === 0)) {
          shotWhileOuterRemains = true;
        }
      }
      if (shotWhileOuterRemains) break;
    }

    assert.ok(
      shotWhileOuterRemains || hiddenTurret.ammo < initialAmmo,
      `${label}: hidden color ${hiddenColor} should shoot once outer blocks open a gap to it`
    );
    assertConservationInvariant(g);
  };

  for (let lv = 0; lv < LEVEL_COUNT; lv++) {
    verifyCoveredThenOpened(createGame(lv), `Level ${lv}`);
  }
  for (const seed of [20260101, 20260321, 20260615, 20260909, 20261218, 20270428]) {
    verifyCoveredThenOpened(createDailyGame(seed), `Daily ${seed}`);
  }
  assert.deepEqual([...testedInnerColors].sort(), [0, 1, 2, 3, 4], 'Must verify all 5 colors');
});

test('newly uncovered block waits ~0.15s uncover delay so turrets never shoot through intact outer blocks mid-flight', () => {
  // Build a 3x3x3 solid cube of color 0 (outer) with a single color-4 (green) center at (0,0,0),
  // and remove only the front center (0,0,1) via a shot -> green at (0,0,0) becomes newly exposed!
  const g = createGame(0);
  g.blocks.length = 0;
  let id = 1;
  for (let x = -1; x <= 1; x++) {
    for (let y = -1; y <= 1; y++) {
      for (let z = -1; z <= 1; z++) {
        const isCenter = x === 0 && y === 0 && z === 0;
        g.blocks.push({ id: id++, x, y, z, color: isCenter ? 4 : 0 });
      }
    }
  }
  // Remove all outer blocks except (0,0,1) so (0,0,0) is completely enclosed by a 6-neighbor shell:
  g.blocks.length = 0;
  g.blocks.push(
    { id: 1, x: 0, y: 0, z: 0, color: 4 },
    { id: 2, x: 0, y: 0, z: 1, color: 0 },
    { id: 3, x: 0, y: 0, z: -1, color: 1 },
    { id: 4, x: 1, y: 0, z: 0, color: 1 },
    { id: 5, x: -1, y: 0, z: 0, color: 1 },
    { id: 6, x: 0, y: 1, z: 0, color: 1 },
    { id: 7, x: 0, y: -1, z: 0, color: 1 }
  );
  g.angle = 0;

  const greenIdx = g.reserve.findIndex((t) => t && t.color === 4);
  const pinkIdx = g.reserve.findIndex((t) => t && t.color === 0);
  const greenTurret = g.reserve[greenIdx];
  const greenAmmo0 = greenTurret.ammo;

  deploy(g, greenIdx);
  assert.deepEqual(step(g, 0.5), [], 'Green must not shoot while surrounded on all 6 faces');
  assert.equal(greenTurret.ammo, greenAmmo0);
  assert.equal(exposedColors(g).has(4), false);

  // Deploy pink to shoot (0,0,1), uncovering green at (0,0,0)
  deploy(g, pinkIdx);
  step(g, 0.28);
  const breachShots = step(g, 0.05); // pink shoots (0,0,1) at t~0.30s
  assert.equal(breachShots.length, 1, 'Green must NOT shoot in same step while outer bullet is in flight');
  assert.equal(breachShots[0].block.color, 0);
  assert.equal(exposedColors(g).has(4), false, 'Newly uncovered green waits ~0.15s before entering exposedColors');

  // Still inside 0.15s flight window -> green still waits
  assert.deepEqual(step(g, 0.08), []);

  // Once 0.15s passes, green immediately shoots the newly exposed (0,0,0) block!
  const followShots = step(g, 0.12);
  assert.equal(followShots.length, 1);
  assert.equal(followShots[0].block.color, 4);
  assert.equal(greenTurret.ammo, greenAmmo0 - 1);
});

test('target selection fallback clears underside-only blocks without permanent lockup', () => {
  const g = createGame(0);
  g.blocks.length = 0;
  g.blocks.push(
    { id: 1, x: 0, y: 0, z: 0, color: 0 }, // ONLY -Y open -> requires fallback!
    { id: 2, x: 0, y: 1, z: 0, color: 1 },
    { id: 3, x: 1, y: 0, z: 0, color: 1 },
    { id: 4, x: -1, y: 0, z: 0, color: 1 },
    { id: 5, x: 0, y: 0, z: 1, color: 1 },
    { id: 6, x: 0, y: 0, z: -1, color: 1 }
  );
  const pinkIdx = g.reserve.findIndex((t) => t && t.color === 0);
  deploy(g, pinkIdx);
  let hitPink = false;
  for (let i = 0; i < 40 && !hitPink; i++) {
    if (step(g, 0.1).some((s) => s.block.id === 1)) hitPink = true;
  }
  assert.equal(hitPink, true, 'Underside-only block must clear cleanly via visibility fallback');
});

test('full-belt deadlock when covered inner colors fill belt, and no false loss during 0.15s uncover wait', () => {
  // 1) Untouched level 0 + full belt of covered colors (3,4) => lost, then rescue recovers
  const g = createGame(0);
  const innerIndices = g.reserve
    .map((t, i) => (t && (t.color === 3 || t.color === 4) ? i : -1))
    .filter((i) => i >= 0);
  for (let k = 0; k < 4; k++) {
    deploy(g, innerIndices[k]);
    assert.equal(g.status, 'playing');
  }
  deploy(g, innerIndices[4]);
  assert.equal(hasExposedMatch(g), false);
  assert.equal(g.status, 'lost');
  assert.equal(rescue(g), innerIndices[4]);
  assert.equal(g.status, 'playing');

  // 2) Full belt does NOT falsely lose during 0.15s uncover wait if belt matches the newly exposed block!
  const gWait = createGame(0);
  gWait.blocks.length = 0;
  gWait.blocks.push(
    { id: 1, x: 0, y: 0, z: 0, color: 4 },
    { id: 2, x: 0, y: 0, z: 1, color: 0 },
    { id: 3, x: 0, y: 0, z: -1, color: 1 },
    { id: 4, x: 1, y: 0, z: 0, color: 1 },
    { id: 5, x: -1, y: 0, z: 0, color: 1 },
    { id: 6, x: 0, y: 1, z: 0, color: 1 },
    { id: 7, x: 0, y: -1, z: 0, color: 1 }
  );
  gWait.angle = 0;
  const pIdx = gWait.reserve.findIndex((t) => t && t.color === 0 && t.ammo > 1);
  const gIdx = gWait.reserve.findIndex((t) => t && t.color === 4);
  const purpIndices = gWait.reserve.map((t, i) => (t && t.color === 3 ? i : -1)).filter((i) => i >= 0);
  deploy(gWait, pIdx);
  deploy(gWait, gIdx);
  for (let k = 0; k < 3; k++) deploy(gWait, purpIndices[k]);
  assert.equal(gWait.status, 'playing');

  step(gWait, 0.33); // pink shoots block 2, exposing green block 1 (currently in 0.15s delay)
  assert.equal(gWait.status, 'playing', 'Must NOT falsely lose while newly uncovered matching block finishes 0.15s wait');
  const greenShots = step(gWait, 0.25);
  assert.ok(greenShots.some((s) => s.block.id === 1), 'Green turret must shoot the newly uncovered block');
});

test('external g.blocks splice/compaction updates exterior exposure immediately', () => {
  const g = createGame(6); // UFO: outer = 2,4; hidden = 3,0,1
  assert.equal(exposedColors(g).has(3), false);

  // Remove all layer-0 blocks in place -> layer 1 (color 3) is immediately exposed
  let write = 0;
  for (let i = 0; i < g.blocks.length; i++) {
    if (g.blocks[i].layer !== 0) g.blocks[write++] = g.blocks[i];
  }
  g.blocks.length = write;

  assert.equal(activeLayer(g), 1);
  assert.equal(exposedColors(g).has(3), true);
  const c3Idx = g.reserve.findIndex((t) => t && t.color === 3);
  deploy(g, c3Idx);
  const shots = step(g, 0.6);
  assert.ok(shots.length >= 1);
});


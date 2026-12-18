import {
  LEVEL_NAMES,
  BELT_SLOTS,
  DAILY_LEVEL_POOL,
  LEVEL_BUILDERS,
} from './shapes.js';

export const LEVEL_COUNT = LEVEL_NAMES.length;
export const CAPACITY = 5;
export { LEVEL_NAMES };

const RESERVE_SIZE = 18;
const INITIAL_ANGLE = -0.38;
const ROTATION_PERIOD = 26;
const ROTATION_SPEED = (2 * Math.PI) / ROTATION_PERIOD;
const BELT_PERIOD = 7;
const DEPLOY_DELAY = 0.3;
const FIRE_INTERVAL = 0.2;
const UNCOVER_DELAY = 0.15;
const MAX_SUBSTEP = 1 / 60;

const CAM_ELEV_RAD = (18 * Math.PI) / 180;
const COS_ELEV = Math.cos(CAM_ELEV_RAD);
const SIN_ELEV = Math.sin(CAM_ELEV_RAD);
const FACE_DOT_MIN = 0.06;
const FALLBACK_HORIZ_DOT = 0.08;
const VISIBILITY_SAMPLES = 36;
const MIN_STRICT_SAMPLES = 2;

const DIRS6 = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

const HORIZ_DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

const SAMPLE_VIEWS = Array.from({ length: VISIBILITY_SAMPLES }, (_, i) => {
  const a = (i / VISIBILITY_SAMPLES) * 2 * Math.PI;
  const sinA = Math.sin(a);
  const cosA = Math.cos(a);
  return {
    vx: -COS_ELEV * sinA,
    vy: SIN_ELEV,
    vz: COS_ELEV * cosA,
  };
});

const STATES = new WeakMap();

class VoxelGrid {
  constructor(blocks) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;

    for (const b of blocks) {
      if (b.x < minX) minX = b.x;
      if (b.x > maxX) maxX = b.x;
      if (b.y < minY) minY = b.y;
      if (b.y > maxY) maxY = b.y;
      if (b.z < minZ) minZ = b.z;
      if (b.z > maxZ) maxZ = b.z;
    }

    if (blocks.length === 0) {
      minX = maxX = minY = maxY = minZ = maxZ = 0;
    }

    this.minX = minX;
    this.maxX = maxX;
    this.minY = minY;
    this.maxY = maxY;
    this.minZ = minZ;
    this.maxZ = maxZ;
    // 1-cell padded grid so exterior air can be flood-filled cleanly from outside.
    this.ox = minX - 1;
    this.oy = minY - 1;
    this.oz = minZ - 1;
    this.sx = maxX - minX + 3;
    this.sy = maxY - minY + 3;
    this.sz = maxZ - minZ + 3;
    this.strideY = this.sx;
    this.strideZ = this.sx * this.sy;
    const total = this.sx * this.sy * this.sz;
    this.cells = new Uint8Array(total);
    this.extAir = new Uint8Array(total);
    this.blockByCell = new Array(total).fill(null);
    this._queue = new Int32Array(total);

    for (const b of blocks) {
      const p = this._index(b.x, b.y, b.z);
      this.cells[p] = 1;
      this.blockByCell[p] = b;
    }

    this._floodAirFrom(0);
  }

  _index(x, y, z) {
    return (x - this.ox) + (y - this.oy) * this.strideY + (z - this.oz) * this.strideZ;
  }

  _floodAirFrom(startIdx, newlyExposed = null) {
    if (this.cells[startIdx] || this.extAir[startIdx]) return;
    const q = this._queue;
    let head = 0;
    let tail = 0;
    this.extAir[startIdx] = 1;
    q[tail++] = startIdx;

    while (head < tail) {
      const p = q[head++];
      const z = Math.floor(p / this.strideZ);
      const rem = p - z * this.strideZ;
      const y = Math.floor(rem / this.strideY);
      const x = rem - y * this.strideY;

      const neighbors = [];
      if (x + 1 < this.sx) neighbors.push(p + 1);
      if (x > 0) neighbors.push(p - 1);
      if (y + 1 < this.sy) neighbors.push(p + this.strideY);
      if (y > 0) neighbors.push(p - this.strideY);
      if (z + 1 < this.sz) neighbors.push(p + this.strideZ);
      if (z > 0) neighbors.push(p - this.strideZ);

      for (let i = 0; i < neighbors.length; i++) {
        const np = neighbors[i];
        if (this.cells[np]) {
          if (newlyExposed && this.blockByCell[np]) {
            newlyExposed.push(this.blockByCell[np]);
          }
        } else if (!this.extAir[np]) {
          this.extAir[np] = 1;
          q[tail++] = np;
        }
      }
    }
  }

  inBounds(x, y, z) {
    return (
      x >= this.minX &&
      x <= this.maxX &&
      y >= this.minY &&
      y <= this.maxY &&
      z >= this.minZ &&
      z <= this.maxZ
    );
  }

  has(x, y, z) {
    if (!this.inBounds(x, y, z)) return false;
    return this.cells[this._index(x, y, z)] === 1;
  }

  remove(x, y, z) {
    if (!this.inBounds(x, y, z)) return [];
    const p = this._index(x, y, z);
    const touchedBefore = new Set();
    const dirs = [1, -1, this.strideY, -this.strideY, this.strideZ, -this.strideZ];
    let touchesExtAir = false;
    for (let i = 0; i < 6; i++) {
      if (this.extAir[p + dirs[i]]) {
        touchesExtAir = true;
        break;
      }
    }

    // Track neighbors that were ALREADY exterior-exposed before removing this cell
    for (let i = 0; i < 6; i++) {
      const nb = this.blockByCell[p + dirs[i]];
      if (nb && this.isExposed(nb.x, nb.y, nb.z)) {
        touchedBefore.add(nb.id);
      }
    }

    this.cells[p] = 0;
    this.blockByCell[p] = null;

    const candidates = [];
    if (touchesExtAir) {
      this._floodAirFrom(p, candidates);
    }

    const newlyExposed = [];
    const seen = new Set();
    for (let i = 0; i < candidates.length; i++) {
      const b = candidates[i];
      if (!touchedBefore.has(b.id) && !seen.has(b.id)) {
        seen.add(b.id);
        newlyExposed.push(b);
      }
    }
    return newlyExposed;
  }

  countEmptyNeighbors(x, y, z) {
    let open = 0;
    for (let i = 0; i < 6; i++) {
      const d = DIRS6[i];
      if (!this.has(x + d[0], y + d[1], z + d[2])) open++;
    }
    return open;
  }

  isExposed(x, y, z) {
    if (!this.inBounds(x, y, z)) return false;
    const p = this._index(x, y, z);
    return (
      this.extAir[p + 1] === 1 ||
      this.extAir[p - 1] === 1 ||
      this.extAir[p + this.strideY] === 1 ||
      this.extAir[p - this.strideY] === 1 ||
      this.extAir[p + this.strideZ] === 1 ||
      this.extAir[p - this.strideZ] === 1
    );
  }

  coversInterior(x, y, z) {
    for (let i = 0; i < 6; i++) {
      const d = DIRS6[i];
      const nx = x + d[0];
      const ny = y + d[1];
      const nz = z + d[2];
      if (this.has(nx, ny, nz) && !this.isExposed(nx, ny, nz)) return true;
    }
    return false;
  }

  isFaceRayClear(x, y, z, nx, ny, nz, vx, vy, vz) {
    let cx = x + nx;
    let cy = y + ny;
    let cz = z + nz;

    if (!this.inBounds(cx, cy, cz)) return true;
    if (this.has(cx, cy, cz)) return false;

    const eps = 1e-4;
    const px = x + 0.5 * nx + eps * vx;
    const py = y + 0.5 * ny + eps * vy;
    const pz = z + 0.5 * nz + eps * vz;

    const stepX = vx > 1e-9 ? 1 : vx < -1e-9 ? -1 : 0;
    const stepY = vy > 1e-9 ? 1 : vy < -1e-9 ? -1 : 0;
    const stepZ = vz > 1e-9 ? 1 : vz < -1e-9 ? -1 : 0;

    let tMaxX = stepX !== 0 ? ((cx + 0.5 * stepX) - px) / vx : Infinity;
    let tMaxY = stepY !== 0 ? ((cy + 0.5 * stepY) - py) / vy : Infinity;
    let tMaxZ = stepZ !== 0 ? ((cz + 0.5 * stepZ) - pz) / vz : Infinity;

    const tDeltaX = stepX !== 0 ? Math.abs(1 / vx) : Infinity;
    const tDeltaY = stepY !== 0 ? Math.abs(1 / vy) : Infinity;
    const tDeltaZ = stepZ !== 0 ? Math.abs(1 / vz) : Infinity;

    const maxSteps = this.sx + this.sy + this.sz + 4;
    for (let s = 0; s < maxSteps; s++) {
      if (tMaxX <= tMaxY && tMaxX <= tMaxZ) {
        cx += stepX;
        tMaxX += tDeltaX;
      } else if (tMaxY <= tMaxZ) {
        cy += stepY;
        tMaxY += tDeltaY;
      } else {
        cz += stepZ;
        tMaxZ += tDeltaZ;
      }

      if (!this.inBounds(cx, cy, cz)) return true;
      if (this.has(cx, cy, cz)) return false;
    }

    return true;
  }

  isStrictlyVisibleAt(x, y, z, vx, vy, vz) {
    for (let i = 0; i < 6; i++) {
      const d = DIRS6[i];
      const nx = d[0];
      const ny = d[1];
      const nz = d[2];
      const dot = nx * vx + ny * vy + nz * vz;
      if (dot <= FACE_DOT_MIN) continue;
      if (this.has(x + nx, y + ny, z + nz)) continue;
      if (this.isFaceRayClear(x, y, z, nx, ny, nz, vx, vy, vz)) {
        return true;
      }
    }
    return false;
  }
}

function assignBlockLayers(blocks) {
  if (!Array.isArray(blocks) || blocks.length === 0) return;

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;

  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (b.x < minX) minX = b.x;
    if (b.x > maxX) maxX = b.x;
    if (b.y < minY) minY = b.y;
    if (b.y > maxY) maxY = b.y;
    if (b.z < minZ) minZ = b.z;
    if (b.z > maxZ) maxZ = b.z;
  }

  const ox = minX - 1;
  const oy = minY - 1;
  const oz = minZ - 1;
  const sx = maxX - minX + 3;
  const sy = maxY - minY + 3;
  const sz = maxZ - minZ + 3;
  const strideY = sx;
  const strideZ = sx * sy;
  const total = sx * sy * sz;

  const occ = new Uint8Array(total);
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    const p = (b.x - ox) + (b.y - oy) * strideY + (b.z - oz) * strideZ;
    occ[p] = 1;
  }

  // Flood-fill exterior air from padded boundary so enclosed interior voids are not outer surface.
  const extAir = new Uint8Array(total);
  const queue = new Int32Array(total);
  let qHead = 0;
  let qTail = 0;
  extAir[0] = 1;
  queue[qTail++] = 0;

  while (qHead < qTail) {
    const p = queue[qHead++];
    const z = Math.floor(p / strideZ);
    const rem = p - z * strideZ;
    const y = Math.floor(rem / strideY);
    const x = rem - y * strideY;

    if (x + 1 < sx) {
      const np = p + 1;
      if (!occ[np] && !extAir[np]) { extAir[np] = 1; queue[qTail++] = np; }
    }
    if (x > 0) {
      const np = p - 1;
      if (!occ[np] && !extAir[np]) { extAir[np] = 1; queue[qTail++] = np; }
    }
    if (y + 1 < sy) {
      const np = p + strideY;
      if (!occ[np] && !extAir[np]) { extAir[np] = 1; queue[qTail++] = np; }
    }
    if (y > 0) {
      const np = p - strideY;
      if (!occ[np] && !extAir[np]) { extAir[np] = 1; queue[qTail++] = np; }
    }
    if (z + 1 < sz) {
      const np = p + strideZ;
      if (!occ[np] && !extAir[np]) { extAir[np] = 1; queue[qTail++] = np; }
    }
    if (z > 0) {
      const np = p - strideZ;
      if (!occ[np] && !extAir[np]) { extAir[np] = 1; queue[qTail++] = np; }
    }
  }

  // 0-based simultaneous 6-directional BFS shell peeling from true exterior surface.
  const layerOf = new Int32Array(total);
  layerOf.fill(-1);
  let curWave = [];

  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    const p = (b.x - ox) + (b.y - oy) * strideY + (b.z - oz) * strideZ;
    if (layerOf[p] !== -1) continue;
    if (
      extAir[p + 1] ||
      extAir[p - 1] ||
      extAir[p + strideY] ||
      extAir[p - strideY] ||
      extAir[p + strideZ] ||
      extAir[p - strideZ]
    ) {
      layerOf[p] = 0;
      curWave.push(p);
    }
  }

  let layerNum = 0;
  while (curWave.length > 0) {
    qHead = 0;
    qTail = 0;
    for (let i = 0; i < curWave.length; i++) {
      const p = curWave[i];
      occ[p] = 0;
      extAir[p] = 1;
      queue[qTail++] = p;
    }

    // Flood exterior air into any interior cavities opened by peeling this shell.
    while (qHead < qTail) {
      const p = queue[qHead++];
      const z = Math.floor(p / strideZ);
      const rem = p - z * strideZ;
      const y = Math.floor(rem / strideY);
      const x = rem - y * strideY;

      if (x + 1 < sx) {
        const np = p + 1;
        if (!occ[np] && !extAir[np]) { extAir[np] = 1; queue[qTail++] = np; }
      }
      if (x > 0) {
        const np = p - 1;
        if (!occ[np] && !extAir[np]) { extAir[np] = 1; queue[qTail++] = np; }
      }
      if (y + 1 < sy) {
        const np = p + strideY;
        if (!occ[np] && !extAir[np]) { extAir[np] = 1; queue[qTail++] = np; }
      }
      if (y > 0) {
        const np = p - strideY;
        if (!occ[np] && !extAir[np]) { extAir[np] = 1; queue[qTail++] = np; }
      }
      if (z + 1 < sz) {
        const np = p + strideZ;
        if (!occ[np] && !extAir[np]) { extAir[np] = 1; queue[qTail++] = np; }
      }
      if (z > 0) {
        const np = p - strideZ;
        if (!occ[np] && !extAir[np]) { extAir[np] = 1; queue[qTail++] = np; }
      }
    }

    layerNum++;
    const nextWave = [];
    for (let i = 0; i < qTail; i++) {
      const p = queue[i];
      const z = Math.floor(p / strideZ);
      const rem = p - z * strideZ;
      const y = Math.floor(rem / strideY);
      const x = rem - y * strideY;

      if (x + 1 < sx) {
        const np = p + 1;
        if (occ[np] && layerOf[np] === -1) { layerOf[np] = layerNum; nextWave.push(np); }
      }
      if (x > 0) {
        const np = p - 1;
        if (occ[np] && layerOf[np] === -1) { layerOf[np] = layerNum; nextWave.push(np); }
      }
      if (y + 1 < sy) {
        const np = p + strideY;
        if (occ[np] && layerOf[np] === -1) { layerOf[np] = layerNum; nextWave.push(np); }
      }
      if (y > 0) {
        const np = p - strideY;
        if (occ[np] && layerOf[np] === -1) { layerOf[np] = layerNum; nextWave.push(np); }
      }
      if (z + 1 < sz) {
        const np = p + strideZ;
        if (occ[np] && layerOf[np] === -1) { layerOf[np] = layerNum; nextWave.push(np); }
      }
      if (z > 0) {
        const np = p - strideZ;
        if (occ[np] && layerOf[np] === -1) { layerOf[np] = layerNum; nextWave.push(np); }
      }
    }

    curWave = nextWave;
  }

  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    const p = (b.x - ox) + (b.y - oy) * strideY + (b.z - oz) * strideZ;
    b.layer = layerOf[p];
  }
}

function computeLayerStats(blocks) {
  if (!Array.isArray(blocks) || blocks.length === 0) {
    return { active: -1, count: 0 };
  }
  let active = Infinity;
  for (let i = 0; i < blocks.length; i++) {
    const l = blocks[i].layer;
    if (l < active) active = l;
  }
  if (!Number.isFinite(active)) {
    return { active: -1, count: 0 };
  }
  let count = 0;
  for (let i = 0; i < blocks.length; i++) {
    if (blocks[i].layer === active) count++;
  }
  return { active, count };
}

function computeBlocksSignature(blocks) {
  let h1 = blocks.length | 0;
  let h2 = 0;
  let missingLayer = false;
  for (let i = 0; i < blocks.length; i++) {
    const b = blocks[i];
    if (!Number.isInteger(b.layer) || b.layer < 0) {
      missingLayer = true;
    }
    const v =
      (Math.imul(b.x | 0, 73856093) ^
        Math.imul(b.y | 0, 19349663) ^
        Math.imul(b.z | 0, 83492791) ^
        Math.imul(b.id | 0, 2654435761) ^
        Math.imul(((b.color | 0) << 8) ^ (b.layer | 0), 1597334677)) |
      0;
    h1 = (h1 + v) | 0;
    h2 = (h2 ^ Math.imul(v, i + 1)) | 0;
  }
  return { h1, h2, missingLayer };
}

function recordBlocksState(state, blocks, sig = computeBlocksSignature(blocks)) {
  const len = blocks.length;
  state.blocksRef = blocks;
  state.lastBlockCount = len;
  state.firstBlock = len > 0 ? blocks[0] : null;
  state.lastBlock = len > 0 ? blocks[len - 1] : null;
  state.sig1 = sig.h1;
  state.sig2 = sig.h2;
}

function createSeededRng(seed) {
  let s = Math.floor(Math.abs(Number(seed) || 20260101)) >>> 0;
  if (s === 0) s = 20260101;
  s ^= s >>> 16;
  s = Math.imul(s, 0x85ebca6b);
  s ^= s >>> 13;
  s = Math.imul(s, 0xc2b2ae35);
  s ^= s >>> 16;
  let state = (s || 0x9e3779b9) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function splitAmmoWithWeights(total, weights) {
  const count = weights.length;
  const weightSum = weights.reduce((a, b) => a + b, 0);

  const parts = weights.map((w) => Math.max(1, Math.round((total * w) / weightSum)));
  let diff = total - parts.reduce((a, b) => a + b, 0);

  let cursor = count - 1;
  while (diff !== 0) {
    if (diff > 0) {
      parts[cursor] += 1;
      diff -= 1;
    } else if (parts[cursor] > 1) {
      parts[cursor] -= 1;
      diff += 1;
    }
    cursor = (cursor - 1 + count) % count;
  }

  parts.sort((a, b) => a - b);
  for (let i = 1; i < parts.length; i++) {
    if (parts[i] <= parts[i - 1]) {
      if (parts[0] > 1) {
        parts[0] -= 1;
        parts[i] += 1;
      } else if (parts[parts.length - 1] > parts[i] + 1) {
        parts[parts.length - 1] -= 1;
        parts[i] += 1;
      }
    }
  }

  return parts;
}

function splitAmmoDistinct(total, count, seed, rng = null) {
  if (rng) {
    const weights = Array.from({ length: count }, (_, i) => (i + 1.5) * (0.78 + rng() * 0.44));
    return splitAmmoWithWeights(total, weights);
  }

  const weightTables = {
    2: [
      [0.38, 0.62],
      [0.42, 0.58],
      [0.35, 0.65],
    ],
    3: [
      [0.24, 0.34, 0.42],
      [0.27, 0.33, 0.40],
      [0.22, 0.35, 0.43],
    ],
    4: [
      [0.18, 0.23, 0.27, 0.32],
      [0.16, 0.22, 0.28, 0.34],
      [0.19, 0.23, 0.26, 0.32],
    ],
    5: [
      [0.14, 0.17, 0.20, 0.23, 0.26],
      [0.12, 0.16, 0.20, 0.24, 0.28],
      [0.13, 0.18, 0.21, 0.23, 0.25],
    ],
  };

  const variants = weightTables[count] || [
    Array.from({ length: count }, (_, i) => i + 2),
  ];
  const weights = variants[seed % variants.length];
  return splitAmmoWithWeights(total, weights);
}

function allocateTurretCounts(totalByColor, outerColors, hiddenColors, levelIndex, rng) {
  const turretCountByColor = [0, 0, 0, 0, 0];
  const sortedOuter = [...outerColors].sort((a, b) => totalByColor[b] - totalByColor[a]);
  const sortedHidden = [...hiddenColors].sort((a, b) => totalByColor[b] - totalByColor[a]);

  if (!rng && levelIndex < 3) {
    let remaining = RESERVE_SIZE;
    const hiddenTarget = Math.min(8, Math.max(6, hiddenColors.length * 4));
    for (let i = 0; i < sortedHidden.length; i++) {
      const c = sortedHidden[i];
      const base =
        Math.floor(hiddenTarget / sortedHidden.length) +
        (i < hiddenTarget % sortedHidden.length ? 1 : 0);
      turretCountByColor[c] = base;
      remaining -= base;
    }
    for (let i = 0; i < sortedOuter.length; i++) {
      const c = sortedOuter[i];
      const base = Math.ceil(remaining / (sortedOuter.length - i));
      turretCountByColor[c] = base;
      remaining -= base;
    }
    return turretCountByColor;
  }

  // Proportional allocation for levels 3..8 and daily puzzles (each color in [2, 5])
  const activeColors = [...outerColors, ...hiddenColors];
  const weights = new Map();
  let weightSum = 0;
  for (const c of activeColors) {
    const jitter = rng ? 0.78 + rng() * 0.44 : 1;
    const w = Math.pow(totalByColor[c], 0.85) * jitter;
    weights.set(c, w);
    weightSum += w;
    turretCountByColor[c] = 2;
  }

  let spare = RESERVE_SIZE - activeColors.length * 2;
  const hiddenSet = new Set(hiddenColors);
  const minHiddenTotal = Math.max(CAPACITY + 2, hiddenColors.length * 2 + (hiddenColors.length >= 3 ? 2 : 1));
  let hiddenSum = hiddenColors.length * 2;

  // Ensure at least 4 colors get >= 3 turrets so every row of 6 can stay diverse
  const byWeightDesc = [...activeColors].sort((a, b) => weights.get(b) - weights.get(a));
  for (let i = 0; i < Math.min(4, byWeightDesc.length) && spare > 0; i++) {
    const c = byWeightDesc[i];
    turretCountByColor[c]++;
    if (hiddenSet.has(c)) hiddenSum++;
    spare--;
  }

  while (spare > 0) {
    const pool = hiddenSum < minHiddenTotal ? hiddenColors : activeColors;
    let bestC = -1;
    let bestNeed = -Infinity;
    for (const c of pool) {
      if (turretCountByColor[c] >= 5) continue;
      const target = (weights.get(c) / weightSum) * RESERVE_SIZE;
      const need = target - turretCountByColor[c];
      if (need > bestNeed) {
        bestNeed = need;
        bestC = c;
      }
    }
    if (bestC === -1) break;
    turretCountByColor[bestC]++;
    if (hiddenSet.has(bestC)) hiddenSum++;
    spare--;
  }

  return turretCountByColor;
}

function buildReserve(blocks, levelIndex, rng = null) {
  const totalByColor = [0, 0, 0, 0, 0];
  const exposedByColor = [0, 0, 0, 0, 0];

  for (const b of blocks) {
    totalByColor[b.color]++;
    if (b.layer === 0) {
      exposedByColor[b.color]++;
    }
  }

  const outerColors = [];
  const hiddenColors = [];
  for (let c = 0; c < 5; c++) {
    if (totalByColor[c] === 0) continue;
    if (exposedByColor[c] > 0) outerColors.push(c);
    else hiddenColors.push(c);
  }

  const turretCountByColor = allocateTurretCounts(
    totalByColor,
    outerColors,
    hiddenColors,
    levelIndex,
    rng
  );

  // Build per-color ammo pools with varied numbers
  const pools = new Map();
  for (let c = 0; c < 5; c++) {
    if (turretCountByColor[c] > 0) {
      const ammos = splitAmmoDistinct(totalByColor[c], turretCountByColor[c], levelIndex + c, rng);
      if (rng) {
        // Shuffle ammo order per color for daily variety
        for (let i = ammos.length - 1; i > 0; i--) {
          const j = Math.floor(rng() * (i + 1));
          [ammos[i], ammos[j]] = [ammos[j], ammos[i]];
        }
      } else if ((c + levelIndex) % 2 === 1) {
        ammos.reverse();
      }
      pools.set(c, ammos);
    }
  }

  // Distribute across 18 slots (6 cols x 3 rows) with balanced color interleaving
  const colorOrder = [...outerColors, ...hiddenColors];
  if (rng) {
    for (let i = colorOrder.length - 1; i > 0; i--) {
      const j = Math.floor(rng() * (i + 1));
      [colorOrder[i], colorOrder[j]] = [colorOrder[j], colorOrder[i]];
    }
  }
  const slots = new Array(RESERVE_SIZE).fill(null);
  const startOffset = rng ? Math.floor(rng() * colorOrder.length) : levelIndex * 2;

  // Greedy balanced placement: avoid matching left/top neighbor, prioritize colors with most remaining
  for (let idx = 0; idx < RESERVE_SIZE; idx++) {
    const row = Math.floor(idx / 6);
    const col = idx % 6;
    const leftColor = col > 0 ? slots[idx - 1].color : -1;
    const upColor = row > 0 ? slots[idx - 6].color : -1;

    let bestColor = -1;
    let bestScore = -Infinity;

    for (let oi = 0; oi < colorOrder.length; oi++) {
      const c = colorOrder[(oi + idx + startOffset) % colorOrder.length];
      const pool = pools.get(c);
      if (!pool || pool.length === 0) continue;

      let score = pool.length * 10;
      if (c === leftColor) score -= 50;
      if (c === upColor) score -= 45;
      const sameColorInRow = slots
        .slice(row * 6, idx)
        .filter((t) => t && t.color === c).length;
      score -= sameColorInRow * (rng ? 26 : 18);
      if (rng) {
        if (row < 2 && pool.length <= 2 - row) score -= 14;
        score += rng() * 6;
      }

      if (score > bestScore) {
        bestScore = score;
        bestColor = c;
      }
    }

    const ammo = pools.get(bestColor).shift();
    slots[idx] = {
      id: idx + 1,
      color: bestColor,
      ammo,
    };
  }

  return slots;
}

function getState(g, allowFastPath = false) {
  const blocks = g.blocks;
  let state = STATES.get(g);
  if (!state) {
    let sig = computeBlocksSignature(blocks);
    if (sig.missingLayer) {
      assignBlockLayers(blocks);
      sig = computeBlocksSignature(blocks);
    }
    const stats = computeLayerStats(blocks);
    const slotCap = Math.max(CAPACITY, Array.isArray(g.belt) ? g.belt.length : CAPACITY);
    state = {
      grid: new VoxelGrid(blocks),
      gridVersion: 0,
      cooldowns: new Float64Array(slotCap),
      fallbackCache: new Map(),
      lastBlockCount: blocks.length,
      blocksRef: blocks,
      firstBlock: blocks.length > 0 ? blocks[0] : null,
      lastBlock: blocks.length > 0 ? blocks[blocks.length - 1] : null,
      sig1: sig.h1,
      sig2: sig.h2,
      currentLayer: stats.active,
      activeLayerCount: stats.count,
      blockDelay: new Map(),
      slotMeta: new Array(slotCap).fill(null),
      deploySeq: 0,
    };
    STATES.set(g, state);
    return state;
  }

  const len = blocks.length;
  const sameQuick =
    state.blocksRef === blocks &&
    state.lastBlockCount === len &&
    state.firstBlock === (len > 0 ? blocks[0] : null) &&
    state.lastBlock === (len > 0 ? blocks[len - 1] : null);

  if (allowFastPath && sameQuick) {
    return state;
  }

  let sig = computeBlocksSignature(blocks);
  if (sig.missingLayer) {
    assignBlockLayers(blocks);
    sig = computeBlocksSignature(blocks);
    state.grid = new VoxelGrid(blocks);
    state.gridVersion++;
    state.fallbackCache.clear();
    state.blockDelay.clear();
    const stats = computeLayerStats(blocks);
    state.currentLayer = stats.active;
    state.activeLayerCount = stats.count;
    recordBlocksState(state, blocks, sig);
  } else if (!sameQuick || state.sig1 !== sig.h1 || state.sig2 !== sig.h2) {
    // External mutation (e.g. powers splice/compaction): rebuild exterior-air grid.
    state.grid = new VoxelGrid(blocks);
    state.gridVersion++;
    state.fallbackCache.clear();
    state.blockDelay.clear();
    const stats = computeLayerStats(blocks);
    state.currentLayer = stats.active;
    state.activeLayerCount = stats.count;
    recordBlocksState(state, blocks, sig);
  }

  return state;
}

function needsVisibilityFallback(state, block) {
  let cached = state.fallbackCache.get(block.id);
  if (cached !== undefined) return cached;

  let strictHits = 0;
  for (let i = 0; i < VISIBILITY_SAMPLES; i++) {
    const v = SAMPLE_VIEWS[i];
    if (state.grid.isStrictlyVisibleAt(block.x, block.y, block.z, v.vx, v.vy, v.vz)) {
      strictHits++;
      if (strictHits >= MIN_STRICT_SAMPLES) {
        state.fallbackCache.set(block.id, false);
        return false;
      }
    }
  }

  state.fallbackCache.set(block.id, true);
  return true;
}

function isFallbackVisibleNow(grid, block, hx, hz, wz, remainingCount) {
  let hasHorizOpen = false;
  for (let i = 0; i < 4; i++) {
    const [dx, dz] = HORIZ_DIRS[i];
    if (!grid.has(block.x + dx, block.y, block.z + dz)) {
      hasHorizOpen = true;
      if (dx * hx + dz * hz > FALLBACK_HORIZ_DOT) {
        return true;
      }
    }
  }

  if (!hasHorizOpen) {
    return wz >= -0.5 || (block.x === 0 && block.z === 0) || remainingCount <= 8;
  }

  return remainingCount <= 5 && wz >= -0.5;
}

function findTargetBlock(state, g, slot, turret) {
  if (g.blocks.length === 0) return null;

  const grid = state.grid;
  const sinA = Math.sin(g.angle);
  const cosA = Math.cos(g.angle);
  const vx = -COS_ELEV * sinA;
  const vy = SIN_ELEV;
  const vz = COS_ELEV * cosA;
  const hx = -sinA;
  const hz = cosA;

  const slotU = (g.phase + slot / g.belt.length) % 1;
  // Project the clockwise stadium loop onto the horizontal target axis.
  const hintX = 8 * Math.sin(2 * Math.PI * (slotU - 1/6));
  const remainingCount = g.blocks.length;

  let bestBlock = null;
  let bestIndex = -1;
  let bestScore = -Infinity;

  for (let i = 0; i < g.blocks.length; i++) {
    const b = g.blocks[i];
    if (b.color !== turret.color) continue;
    if (!grid.isExposed(b.x, b.y, b.z)) continue;
    if (state.blockDelay.has(b.id)) continue;

    const strict = grid.isStrictlyVisibleAt(b.x, b.y, b.z, vx, vy, vz);
    const wx = b.x * cosA + b.z * sinA;
    const wz = -b.x * sinA + b.z * cosA;

    let tier = 0;
    if (strict) {
      tier = 1000;
    } else if (needsVisibilityFallback(state, b) && isFallbackVisibleNow(grid, b, hx, hz, wz, remainingCount)) {
      tier = 100;
    } else {
      continue;
    }

    const openFaces = grid.countEmptyNeighbors(b.x, b.y, b.z);
    const breachBonus = grid.coversInterior(b.x, b.y, b.z) ? 0.9 : 0;
    const score = tier + wz * 2 + openFaces * 0.35 + breachBonus - Math.abs(wx - hintX) * 0.45;

    if (score > bestScore) {
      bestScore = score;
      bestBlock = b;
      bestIndex = i;
    }
  }

  return bestIndex >= 0 ? { block: bestBlock, index: bestIndex } : null;
}

function hasShootableExposedBlockForColors(state, g, colorMask) {
  if (g.blocks.length === 0) return false;
  const grid = state.grid;
  for (let i = 0; i < g.blocks.length; i++) {
    const b = g.blocks[i];
    if (((colorMask >> b.color) & 1) === 0) continue;
    if (!grid.isExposed(b.x, b.y, b.z)) continue;
    return true;
  }
  return false;
}

export function activeLayer(g) {
  if (!g || !Array.isArray(g.blocks) || g.blocks.length === 0) return -1;
  return getState(g).currentLayer;
}

export function isActiveBlock(g, b) {
  if (!g || !b || !Array.isArray(g.blocks) || g.blocks.length === 0) return false;
  const allowFastPath = Number.isInteger(b.layer) && b.layer >= 0;
  const state = getState(g, allowFastPath);
  if (state.blockDelay.has(b.id)) return false;
  return state.grid.has(b.x, b.y, b.z) && state.grid.isExposed(b.x, b.y, b.z);
}

export function layerReady(g) {
  if (!g || !Array.isArray(g.blocks) || g.blocks.length === 0) return false;
  return true;
}

export function exposedColors(g) {
  const colors = new Set();
  if (!g || !Array.isArray(g.blocks) || g.blocks.length === 0) return colors;
  const state = getState(g);
  const grid = state.grid;
  for (let i = 0; i < g.blocks.length; i++) {
    const b = g.blocks[i];
    if (colors.has(b.color)) continue;
    if (state.blockDelay.has(b.id)) continue;
    if (grid.isExposed(b.x, b.y, b.z)) {
      colors.add(b.color);
      if (colors.size === 5) break;
    }
  }
  return colors;
}

export function hasExposedMatch(g) {
  if (!g || !Array.isArray(g.belt) || !Array.isArray(g.blocks) || g.blocks.length === 0) {
    return false;
  }
  const mask = g.belt.reduce((m, t) => (t ? m | (1 << t.color) : m), 0);
  if (mask === 0) return false;
  return hasShootableExposedBlockForColors(getState(g), g, mask);
}

function updateEndState(state, g) {
  if (g.status !== 'playing') return;

  if (g.blocks.length === 0) {
    g.status = 'won';
    return;
  }

  let colorMask = 0;
  for (let i = 0; i < g.belt.length; i++) {
    const t = g.belt[i];
    if (t === null) return;
    colorMask |= (1 << t.color);
  }

  if (!hasShootableExposedBlockForColors(state, g, colorMask)) {
    g.status = 'lost';
  }
}

function initGame(levelIndex, blocks, reserve, beltSlots = BELT_SLOTS[levelIndex]) {
  let sig = computeBlocksSignature(blocks);
  if (sig.missingLayer) {
    assignBlockLayers(blocks);
    sig = computeBlocksSignature(blocks);
  }
  const stats = computeLayerStats(blocks);

  const g = {
    level: levelIndex,
    angle: INITIAL_ANGLE,
    blocks,
    total: blocks.length,
    reserve,
    belt: new Array(beltSlots).fill(null),
    phase: 0,
    status: 'playing',
  };

  const slotCap = Math.max(CAPACITY, beltSlots);
  STATES.set(g, {
    grid: new VoxelGrid(blocks),
    gridVersion: 0,
    cooldowns: new Float64Array(slotCap),
    fallbackCache: new Map(),
    lastBlockCount: blocks.length,
    blocksRef: blocks,
    firstBlock: blocks.length > 0 ? blocks[0] : null,
    lastBlock: blocks.length > 0 ? blocks[blocks.length - 1] : null,
    sig1: sig.h1,
    sig2: sig.h2,
    currentLayer: stats.active,
    activeLayerCount: stats.count,
    blockDelay: new Map(),
    slotMeta: new Array(slotCap).fill(null),
    deploySeq: 0,
  });

  return g;
}

export function createGame(level = 0) {
  const normalizedLevel =
    ((Math.floor(Number(level) || 0) % LEVEL_COUNT) + LEVEL_COUNT) % LEVEL_COUNT;

  const blocks = LEVEL_BUILDERS[normalizedLevel]();
  assignBlockLayers(blocks);
  const reserve = buildReserve(blocks, normalizedLevel);
  return initGame(normalizedLevel, blocks, reserve);
}

export function createDailyGame(seed) {
  const rng = createSeededRng(seed);
  const levelIndex = DAILY_LEVEL_POOL[Math.floor(rng() * DAILY_LEVEL_POOL.length)];
  const blocks = LEVEL_BUILDERS[levelIndex]();
  assignBlockLayers(blocks);

  // Sattolo's algorithm yields a uniform 5-cycle derangement so every color changes role
  const perm = [0, 1, 2, 3, 4];
  for (let i = perm.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * i);
    [perm[i], perm[j]] = [perm[j], perm[i]];
  }
  for (const b of blocks) {
    b.color = perm[b.color];
  }

  const reserve = buildReserve(blocks, levelIndex, rng);
  return initGame(levelIndex, blocks, reserve, Math.max(4, BELT_SLOTS[levelIndex]));
}

export function deploy(g, index) {
  if (!g || g.status !== 'playing') return -1;
  if (!Number.isInteger(index) || index < 0 || index >= g.reserve.length) return -1;

  const turret = g.reserve[index];
  if (!turret) return -1;

  const slot = g.belt.indexOf(null);
  if (slot === -1) return -1;

  const state = getState(g);
  g.reserve[index] = null;
  g.belt[slot] = turret;
  state.cooldowns[slot] = DEPLOY_DELAY;
  state.slotMeta[slot] = { reserveIndex: index, seq: ++state.deploySeq };

  updateEndState(state, g);
  return slot;
}

export function rescue(g) {
  if (!g || g.status !== 'lost') return -1;

  const state = getState(g);
  let bestSlot = -1;
  let bestSeq = -1;
  let bestReserveIndex = -1;

  for (let slot = 0; slot < g.belt.length; slot++) {
    const turret = g.belt[slot];
    const meta = state.slotMeta[slot];
    if (!turret || !meta) continue;
    if (
      meta.reserveIndex < 0 ||
      meta.reserveIndex >= g.reserve.length ||
      g.reserve[meta.reserveIndex] !== null
    ) {
      continue;
    }
    if (meta.seq > bestSeq) {
      bestSeq = meta.seq;
      bestSlot = slot;
      bestReserveIndex = meta.reserveIndex;
    }
  }

  if (bestSlot === -1) return -1;

  g.reserve[bestReserveIndex] = g.belt[bestSlot];
  g.belt[bestSlot] = null;
  state.cooldowns[bestSlot] = 0;
  state.slotMeta[bestSlot] = null;
  g.status = 'playing';

  return bestReserveIndex;
}

export function step(g, dtSeconds) {
  if (!g || g.status !== 'playing') return [];

  const dt = Number(dtSeconds);
  if (!Number.isFinite(dt) || dt <= 0) return [];

  const state = getState(g);
  const shots = [];

  const substeps = Math.max(1, Math.ceil(dt / MAX_SUBSTEP));
  const h = dt / substeps;

  for (let s = 0; s < substeps; s++) {
    if (g.status !== 'playing') break;

    g.angle += ROTATION_SPEED * h;
    g.phase = (g.phase + h / BELT_PERIOD) % 1;

    if (state.blockDelay.size > 0) {
      for (const [id, rem] of state.blockDelay) {
        const nextRem = rem - h;
        if (nextRem <= 1e-9) state.blockDelay.delete(id);
        else state.blockDelay.set(id, nextRem);
      }
    }

    for (let slot = 0; slot < g.belt.length; slot++) {
      const turret = g.belt[slot];
      if (!turret) continue;

      if (state.cooldowns[slot] > 0) {
        state.cooldowns[slot] = Math.max(0, state.cooldowns[slot] - h);
      }

      if (state.cooldowns[slot] > 1e-9) continue;

      const hit = findTargetBlock(state, g, slot, turret);
      if (!hit) continue;

      const { block, index } = hit;
      g.blocks.splice(index, 1);
      const newlyExposed = state.grid.remove(block.x, block.y, block.z);
      state.blockDelay.delete(block.id);
      for (let k = 0; k < newlyExposed.length; k++) {
        state.blockDelay.set(newlyExposed[k].id, UNCOVER_DELAY);
      }
      state.gridVersion++;
      state.fallbackCache.clear();
      state.lastBlockCount = g.blocks.length;

      turret.ammo -= 1;
      shots.push({ slot, turret, block });

      if (turret.ammo <= 0) {
        g.belt[slot] = null;
        state.cooldowns[slot] = 0;
        state.slotMeta[slot] = null;
      } else {
        state.cooldowns[slot] = FIRE_INTERVAL;
      }

      if (g.blocks.length === 0) {
        state.currentLayer = -1;
        state.activeLayerCount = 0;
        state.blockDelay.clear();
        g.status = 'won';
        break;
      }

      if (block.layer === state.currentLayer) {
        state.activeLayerCount--;
        if (state.activeLayerCount <= 0) {
          const next = computeLayerStats(g.blocks);
          state.currentLayer = next.active;
          state.activeLayerCount = next.count;
        }
      }
    }

    if (g.status === 'playing') {
      updateEndState(state, g);
    }
  }

  if (shots.length > 0) {
    recordBlocksState(state, g.blocks);
  }

  return shots;
}

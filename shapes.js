const DIRS6 = [
  [1, 0, 0],
  [-1, 0, 0],
  [0, 1, 0],
  [0, -1, 0],
  [0, 0, 1],
  [0, 0, -1],
];

export const LEVEL_NAMES = [
  'Kalp',
  'Yıldız',
  'Roket',
  'Taç',
  'Elmas',
  'Mantar',
  'UFO',
  'Kale',
  'Gezegen',
  'Deniz Feneri',
  'Kaktüs',
  'Kedi',
  'Kupa',
  'Kum Saati',
  'Ejderha',
  'Dondurma',
  'Çapa',
  'Robot',
  'Ahtapot',
  'Kelebek',
  'Baykuş',
  'Balon',
  'Gitar',
  'Kristal',
  'Şimşek',
  'Denizaltı',
  'Yel Değirmeni',
  'Ananas',
  'Gemi',
  'Piramit',
];

// Pacing across 30 levels (1-based):
// - Waves of 3-5 levels alternating rahat (5) / normal (4) / zor (3) / nefes (4-5)
// - Levels 12, 20, 25 are rahat (5 slots, 3 outer colors) for introducing powers
// - Levels 10, 15, 19, 24, 30 are zor/zirve (3 slots, 2 outer colors, 4 layers)
// - Levels 6-9 keep existing shapes with breathing room on 7 and 9
export const BELT_SLOTS = [
  5, 5, 5, 4, 4,       // 1-5
  4, 4, 3, 4, 3,       // 6-10  (10 = zor)
  4, 5, 4, 4, 3,       // 11-15 (12 = rahat/güç, 15 = zor)
  5, 4, 4, 3,          // 16-19 (16 = nefes, 19 = zor)
  5, 4, 4, 3, 3,       // 20-24 (20 = rahat/güç, 24 = zor)
  5, 4, 4, 3, 4, 3,    // 25-30 (25 = rahat/güç, 29 = nefes, 30 = zirve)
];

// Non-heavy pool for createDailyGame (levels >= 3, belt >= 4, <= 670 blocks)
export const DAILY_LEVEL_POOL = [
  3, 4, 5, 8,
  10, 11, 12,
  15, 16, 17,
  19, 20, 21,
  24, 25, 26, 28,
];

function makeCoordCollector() {
  const coords = [];
  const seen = new Set();
  return {
    coords,
    add(x, y, z) {
      const ix = Math.round(x);
      const iy = Math.round(y);
      const iz = Math.round(z);
      const key = `${ix},${iy},${iz}`;
      if (!seen.has(key)) {
        seen.add(key);
        coords.push({ x: ix, y: iy, z: iz });
      }
    },
  };
}

function makeSimpleGrid(coords) {
  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  for (const b of coords) {
    if (b.x < minX) minX = b.x;
    if (b.x > maxX) maxX = b.x;
    if (b.y < minY) minY = b.y;
    if (b.y > maxY) maxY = b.y;
    if (b.z < minZ) minZ = b.z;
    if (b.z > maxZ) maxZ = b.z;
  }
  if (coords.length === 0) minX = maxX = minY = maxY = minZ = maxZ = 0;

  const sx = maxX - minX + 1;
  const sy = maxY - minY + 1;
  const sz = maxZ - minZ + 1;
  const strideY = sx;
  const strideZ = sx * sy;
  const cells = new Uint8Array(sx * sy * sz);

  const index = (x, y, z) => (x - minX) + (y - minY) * strideY + (z - minZ) * strideZ;
  for (const b of coords) cells[index(b.x, b.y, b.z)] = 1;

  const has = (x, y, z) =>
    x >= minX && x <= maxX && y >= minY && y <= maxY && z >= minZ && z <= maxZ &&
    cells[index(x, y, z)] === 1;

  const isExposed = (x, y, z) => {
    for (let i = 0; i < 6; i++) {
      const d = DIRS6[i];
      if (!has(x + d[0], y + d[1], z + d[2])) return true;
    }
    return false;
  };

  return { sx, sy, sz, index, has, isExposed };
}

function buildSteppedRelief(rows, depthFn) {
  const H = rows.length;
  const W = rows[0].length;
  const dist = Array.from({ length: H }, () => new Int32Array(W));
  const queue = [];

  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      if (rows[r][c] !== '#') continue;
      let isEdge = false;
      for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        const nr = r + dr;
        const nc = c + dc;
        if (nr < 0 || nr >= H || nc < 0 || nc >= W || rows[nr][nc] !== '#') {
          isEdge = true;
          break;
        }
      }
      if (isEdge) {
        dist[r][c] = 1;
        queue.push([r, c]);
      }
    }
  }

  for (let qi = 0; qi < queue.length; qi++) {
    const [r, c] = queue[qi];
    const nextDist = dist[r][c] + 1;
    for (const [dr, dc] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const nr = r + dr;
      const nc = c + dc;
      if (nr >= 0 && nr < H && nc >= 0 && nc < W && rows[nr][nc] === '#' && dist[nr][nc] === 0) {
        dist[nr][nc] = nextDist;
        queue.push([nr, nc]);
      }
    }
  }

  const coords = [];
  const halfW = Math.floor(W / 2);
  const halfH = Math.floor(H / 2);

  for (let r = 0; r < H; r++) {
    for (let c = 0; c < W; c++) {
      if (rows[r][c] !== '#') continue;
      const [z0, z1] = depthFn(dist[r][c]);
      const x = c - halfW;
      const y = (H - 1 - r) - halfH;
      for (let z = z0; z <= z1; z++) {
        coords.push({ x, y, z });
      }
    }
  }

  return coords;
}

function paintLevelCoords(coords, colorFn) {
  const grid = makeSimpleGrid(coords);
  const blocks = [];
  let nextId = 1;

  for (const p of coords) {
    const enclosed = !grid.isExposed(p.x, p.y, p.z);
    const core = enclosed && DIRS6.every(([x, y, z]) => !grid.isExposed(p.x + x, p.y + y, p.z + z));
    blocks.push({
      id: nextId++,
      x: p.x,
      y: p.y,
      z: p.z,
      color: colorFn(p.x, p.y, p.z, enclosed, core),
    });
  }

  return blocks;
}

function paintLayeredCoords(coords, colorFn) {
  const grid = makeSimpleGrid(coords);
  const depth = new Int16Array(grid.sx * grid.sy * grid.sz).fill(-1);
  const queue = [];

  for (const p of coords) {
    if (grid.isExposed(p.x, p.y, p.z)) {
      depth[grid.index(p.x, p.y, p.z)] = 0;
      queue.push(p.x, p.y, p.z);
    }
  }

  for (let qi = 0; qi < queue.length; qi += 3) {
    const x = queue[qi];
    const y = queue[qi + 1];
    const z = queue[qi + 2];
    const nextD = depth[grid.index(x, y, z)] + 1;
    for (let i = 0; i < 6; i++) {
      const d = DIRS6[i];
      const nx = x + d[0];
      const ny = y + d[1];
      const nz = z + d[2];
      if (!grid.has(nx, ny, nz)) continue;
      const idx = grid.index(nx, ny, nz);
      if (depth[idx] === -1) {
        depth[idx] = nextD;
        queue.push(nx, ny, nz);
      }
    }
  }

  const blocks = [];
  let nextId = 1;
  for (const p of coords) {
    const d = depth[grid.index(p.x, p.y, p.z)];
    blocks.push({
      id: nextId++,
      x: p.x,
      y: p.y,
      z: p.z,
      color: colorFn(p.x, p.y, p.z, d),
    });
  }
  return blocks;
}

// ============================================================================
// LEVELS 1-9 (PRESERVED EXACT GEOMETRIES & COLORS)
// ============================================================================

// Level 0 (1): Kalp
function buildHeartLevel() {
  const rows = [
    '..####...####..',
    '.######.######.',
    '###############',
    '###############',
    '###############',
    '.#############.',
    '..###########..',
    '...#########...',
    '....#######....',
    '.....#####.....',
    '......###......',
    '.......#.......',
  ];

  const coords = buildSteppedRelief(rows, (d) => {
    if (d === 1) return [-1, 1];
    if (d === 2) return [-2, 2];
    if (d === 3) return [-3, 3];
    return [-3, 4];
  });

  return paintLevelCoords(coords, (x, y, z, enclosed) => {
    if (!enclosed) {
      const diag = x - 0.42 * y;
      if (diag < -2.1) return 0;
      if (diag <= 1.8) return 1;
      return 2;
    }
    return (y + 0.4 * Math.abs(z) > 1.2) ? 3 : 4;
  });
}

// Level 1 (2): Yıldız
function buildStarLevel() {
  const rows = [
    '.......#.......',
    '......###......',
    '......###......',
    '.....#####.....',
    '###############',
    '.#############.',
    '..###########..',
    '...#########...',
    '...#########...',
    '..###########..',
    '..#####.#####..',
    '.#####...#####.',
    '.###.......###.',
    '.#...........#.',
  ];

  const coords = buildSteppedRelief(rows, (d) => {
    const hz = Math.min(3, d);
    return [-hz, hz];
  });

  return paintLevelCoords(coords, (x, y, _z, enclosed, core) => {
    if (!enclosed) {
      const r2 = x * x + (y - 0.5) * (y - 0.5);
      if (r2 <= 10 || (y >= 3 && Math.abs(x) <= 2) || (x === 0 && y === -2)) {
        return 1;
      }
      return x < 0 ? 3 : 2;
    }
    return core ? 4 : 0;
  });
}

// Level 2 (3): Roket
function buildRocketLevel() {
  const { coords, add } = makeCoordCollector();

  for (let y = -6; y <= 7; y++) {
    let r2;
    if (y === 7) r2 = 0.2;
    else if (y === 6) r2 = 1.5;
    else if (y === 5) r2 = 4.5;
    else if (y === 4) r2 = 9.5;
    else if (y >= -4) r2 = 11.5;
    else if (y === -5) r2 = 5.5;
    else r2 = 8.5;

    for (let x = -4; x <= 4; x++) {
      for (let z = -4; z <= 4; z++) {
        if (x * x + z * z <= r2) add(x, y, z);
      }
    }
  }

  const finSpans = [
    [-1, 4],
    [-2, 5],
    [-3, 5],
    [-4, 6],
    [-5, 6],
    [-6, 6],
  ];

  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    for (const [y, maxR] of finSpans) {
      for (let r = 3; r <= maxR; r++) {
        const halfT = r <= 4 ? 1 : 0;
        for (let t = -halfT; t <= halfT; t++) {
          const x = dx !== 0 ? dx * r : t;
          const z = dz !== 0 ? dz * r : t;
          add(x, y, z);
        }
      }
    }
  }

  return paintLevelCoords(coords, (x, y, z, enclosed, core) => {
    if (!enclosed) {
      if (y >= 4 || Math.abs(x) >= 4 || Math.abs(z) >= 4) return 0;
      const porthole = Math.abs(z) >= 2 && (x * x + (y - 1) * (y - 1) <= 2.5);
      if (porthole || y <= -5 || y === -3) return 4;
      return 2;
    }
    return core ? 3 : 1;
  });
}

// Level 3 (4): Taç
function buildCrownLevel() {
  const { coords, add } = makeCoordCollector();

  for (let y = -4; y <= 3; y++) {
    const r2 = y === -4 ? 24 : y <= 0 ? 21 : y === 1 ? 23 : y === 2 ? 16 : 8.5;
    for (let x = -5; x <= 5; x++) {
      for (let z = -5; z <= 5; z++) {
        if (x * x + z * z <= r2) add(x, y, z);
      }
    }
  }

  add(0, 4, 0); add(1, 4, 0); add(-1, 4, 0); add(0, 4, 1); add(0, 4, -1); add(0, 5, 0);

  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    for (let y = 2; y <= 5; y++) {
      const r = y <= 3 ? 5 : 4;
      const w = y <= 3 ? 1 : 0;
      for (let t = -w; t <= w; t++) add(dx ? dx * r : t, y, dz ? dz * r : t);
      if (y === 2) add(dx * 4, y, dz * 4);
    }
    add(dx * 4, 6, dz * 4);
  }
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    for (let y = 2; y <= 4; y++) add(sx * 3, y, sz * 3);
    add(sx * 4, 2, sz * 3);
    add(sx * 3, 2, sz * 4);
  }

  return paintLayeredCoords(coords, (x, y, z, d) => {
    if (d === 0) {
      const r2 = x * x + z * z;
      const onDiag = Math.abs(x) >= 3 && Math.abs(z) >= 3;
      if (
        y >= 5 ||
        (y === 4 && (r2 <= 2 || onDiag)) ||
        ((y === -2 || y === -1) && (Math.abs(x) >= 4 || Math.abs(z) >= 4 || onDiag))
      ) {
        return 0;
      }
      if ((y >= 2 && r2 <= 14) || y === -4) return 3;
      return 1;
    }
    return d === 1 ? 2 : 4;
  });
}

// Level 4 (5): Elmas
function buildDiamondLevel() {
  const { coords, add } = makeCoordCollector();
  const profile = [
    [4, 3, 4], [3, 4, 6], [2, 5, 7], [1, 5, 7],
    [0, 5, 6], [-1, 4, 5], [-2, 3, 4], [-3, 3, 4], [-4, 2, 3], [-5, 1, 1], [-6, 0, 0],
  ];

  for (const [y, maxA, maxS] of profile) {
    for (let x = -maxA; x <= maxA; x++) {
      for (let z = -maxA; z <= maxA; z++) {
        if (Math.abs(x) + Math.abs(z) <= maxS) add(x, y, z);
      }
    }
  }

  return paintLayeredCoords(coords, (x, y, z, d) => {
    if (d === 0) {
      if (y === 1 || y === 2) return 4;
      if (y >= 4) return 2;
      const sector = (Math.atan2(z, x) + Math.PI) / (Math.PI / 4);
      return Math.floor(sector + (y < 1 ? 0.5 : 0)) % 2 === 0 ? 2 : 3;
    }
    return d === 1 ? 0 : 1;
  });
}

// Level 5 (6): Mantar
function buildMushroomLevel() {
  const { coords, add } = makeCoordCollector();
  const capR = [[6, 2.1], [5, 3.7], [4, 4.8], [3, 5.3], [2, 5.6], [1, 5.6], [0, 5.1]];
  for (const [y, r] of capR) {
    for (let x = -6; x <= 6; x++) {
      for (let z = -6; z <= 6; z++) {
        if (x * x + z * z <= r * r) add(x, y, z);
      }
    }
  }

  const stemR = [[-1, 2.4], [-2, 2.3], [-3, 2.5], [-4, 2.8], [-5, 3.2], [-6, 3.2]];
  for (const [y, r] of stemR) {
    for (let x = -4; x <= 4; x++) {
      for (let z = -4; z <= 4; z++) {
        if (x * x + z * z <= r * r) add(x, y, z);
      }
    }
  }

  const spots = [
    [3, 4, 3], [-3, 4, 3], [3, 4, -3], [-3, 4, -3],
    [5, 2, 0], [-5, 2, 0], [0, 2, 5], [0, 2, -5], [0, 6, 0],
  ];

  return paintLayeredCoords(coords, (x, y, z, d) => {
    if (d === 0) {
      if (y <= -5 || (y === 0 && x * x + z * z >= 16)) return 4;
      if (y < 0) return 1;
      for (const [sx, sy, sz] of spots) {
        if ((x - sx) ** 2 + (y - sy) ** 2 + (z - sz) ** 2 <= 2.3) return 1;
      }
      return 0;
    }
    return d === 1 ? 3 : 2;
  });
}

// Level 6 (7): UFO
function buildUfoLevel() {
  const { coords, add } = makeCoordCollector();
  const rings = [
    [5, 2.1], [4, 3.1], [3, 3.9], [2, 4.4],
    [1, 5.4], [0, 6.1], [-1, 6.1], [-2, 5.1],
    [-3, 4.2], [-4, 3.3], [-5, 2.2],
  ];
  for (const [y, r] of rings) {
    const lim = Math.ceil(r);
    for (let x = -lim; x <= lim; x++) {
      for (let z = -lim; z <= lim; z++) {
        if (x * x + z * z <= r * r) add(x, y, z);
      }
    }
  }

  for (const [px, pz] of [[7, 0], [-7, 0], [0, 7], [0, -7], [5, 5], [5, -5], [-5, 5], [-5, -5]]) {
    add(px, 0, pz);
    add(px, -1, pz);
  }

  return paintLayeredCoords(coords, (x, y, z, d) => {
    if (d === 0) {
      const r2 = x * x + z * z;
      if (r2 >= 34 || y <= -4 || (y === 2 && r2 >= 14)) return 4;
      return 2;
    }
    if (d === 1) return 3;
    if (d === 2) return 0;
    return 1;
  });
}

// Level 7 (8): Kale
function buildCastleLevel() {
  const { coords, add } = makeCoordCollector();

  for (let y = -4; y <= 3; y++) {
    for (let x = -4; x <= 4; x++) {
      for (let z = -4; z <= 4; z++) add(x, y, z);
    }
  }

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      for (let y = 3; y <= 5; y++) {
        for (let dx = 3; dx <= 4; dx++) {
          for (let dz = 3; dz <= 4; dz++) add(sx * dx, y, sz * dz);
        }
        if (y <= 4) {
          add(sx * 5, y, sz * 4);
          add(sx * 4, y, sz * 5);
        }
      }
      add(sx * 4, 6, sz * 4);
      add(sx * 4, 7, sz * 4);
    }
  }

  for (let t = -2; t <= 2; t += 2) {
    add(t, 4, 4); add(t, 4, -4); add(4, 4, t); add(-4, 4, t);
  }
  for (let x = -2; x <= 2; x++) {
    for (let z = -2; z <= 2; z++) add(x, 4, z);
  }
  for (let x = -1; x <= 1; x++) {
    for (let z = -1; z <= 1; z++) add(x, 5, z);
  }
  add(0, 6, 0);

  return paintLayeredCoords(coords, (x, y, z, d) => {
    if (d === 0) {
      const gateArch =
        Math.abs(z) === 4 &&
        Math.abs(x) <= 2 &&
        y <= -1 &&
        y >= -4 &&
        !(Math.abs(x) <= 1 && y <= -2);
      const sideArch = Math.abs(x) === 4 && Math.abs(z) <= 1 && y === -1;
      if (
        y >= 5 ||
        y === -4 ||
        (y === 4 && (Math.abs(x) === 4 || Math.abs(z) === 4)) ||
        gateArch ||
        sideArch
      ) {
        return 1;
      }
      return 3;
    }
    if (d === 1) return 0;
    if (d === 2) return 2;
    return 4;
  });
}

// Level 8 (9): Gezegen
function buildPlanetLevel() {
  const { coords, add } = makeCoordCollector();

  for (let x = -5; x <= 5; x++) {
    for (let y = -5; y <= 5; y++) {
      for (let z = -5; z <= 5; z++) {
        if (x * x + y * y + z * z <= 26.5) add(x, y, z);
      }
    }
  }

  for (let x = -8; x <= 8; x++) {
    for (let z = -8; z <= 8; z++) {
      const r = Math.hypot(x, z);
      if (r >= 6.0 && r <= 7.8) {
        add(x, Math.round(0.32 * x), z);
      }
    }
  }

  return paintLayeredCoords(coords, (x, y, z, d) => {
    if (d === 0) {
      const r = Math.hypot(x, z);
      if (r >= 5.8 || Math.abs(y) >= 4 || (y === 0 && r >= 4.5)) return 1;
      return 0;
    }
    if (d === 1) return 3;
    if (d === 2) return 2;
    return 4;
  });
}

// ============================================================================
// LEVELS 10-30 (21 NEW DISTINCT 3D SILHOUETTES)
// ============================================================================

// Level 9 (10): Deniz Feneri (3D Lighthouse — 4 layers, outer: 0, 2 — ZOR)
function buildLighthouseLevel() {
  const { coords, add } = makeCoordCollector();
  const profile = [
    [-6, 5.1], [-5, 4.9], [-4, 4.5], [-3, 4.3], [-2, 4.2],
    [-1, 4.1], [0, 4.0], [1, 3.9], [2, 3.7], [3, 4.6],
    [4, 2.7], [5, 2.7], [6, 2.3], [7, 1.3], [8, 0.3],
  ];
  for (const [y, r] of profile) {
    const lim = Math.ceil(r);
    for (let x = -lim; x <= lim; x++) {
      for (let z = -lim; z <= lim; z++) {
        if (x * x + z * z <= r * r) add(x, y, z);
      }
    }
  }
  // Gallery railing posts around y=4
  for (const [px, pz] of [[4, 0], [-4, 0], [0, 4], [0, -4], [3, 3], [3, -3], [-3, 3], [-3, -3]]) {
    add(px, 4, pz);
  }

  return paintLayeredCoords(coords, (x, y, z, d) => {
    if (d === 0) {
      if (y >= 6 || y === 1 || y === 2 || y === -2 || y === -3) return 0;
      if (y === 4 && Math.abs(x) <= 2 && Math.abs(z) <= 2) return 0;
      return 2;
    }
    if (d === 1) return 1;
    if (d === 2) return 3;
    return 4;
  });
}

// Level 10 (11): Kaktüs (Stepped 3D Saguaro Cactus — 3 layers, outer: 0, 1, 4 — Nefes)
function buildCactusLevel() {
  const rows = [
    '......###......',
    '.....#####.....',
    '.....#####..##.',
    '.##..#####.###.',
    '###..#####.###.',
    '###..#####.###.',
    '###..#########.',
    '##########.###.',
    '.#########.....',
    '.....#####.....',
    '.....#####.....',
    '...#########...',
    '...#########...',
    '....#######....',
    '....#######....',
  ];

  const coords = buildSteppedRelief(rows, (d) => {
    if (d === 1) return [-1, 1];
    if (d === 2) return [-2, 2];
    return [-2, 3];
  });

  return paintLayeredCoords(coords, (x, y, z, d) => {
    if (d === 0) {
      if (y >= 6 || (y === 5 && Math.abs(x) <= 1)) return 0;
      if (y === 4 && x <= -5) return 0;
      if (y === 5 && x >= 4) return 0;
      if (y <= -4) return 1;
      if (Math.abs(x) === 0 && (y === 2 || y === -1) && z > 0) return 1;
      return 4;
    }
    return d === 1 ? 2 : 3;
  });
}

// Level 11 (12): Kedi (Stepped 3D Cat Face — 3 layers, outer: 0, 1, 2 — RAHAT / Yeni Güç)
function buildCatLevel() {
  const rows = [
    '.##.........##.',
    '.###.......###.',
    '.####.....####.',
    '.#############.',
    '###############',
    '###############',
    '###############',
    '###############',
    '.#############.',
    '..###########..',
    '...#########...',
    '.....#####.....',
  ];

  const coords = buildSteppedRelief(rows, (d) => {
    if (d === 1) return [-1, 1];
    if (d === 2) return [-2, 2];
    return [-2, 2];
  });

  return paintLayeredCoords(coords, (x, y, z, d) => {
    if (d === 0) {
      // Inner ears, nose, blush cheeks -> pink (0)
      if (y >= 3 && Math.abs(x) >= 2 && Math.abs(x) <= 5) return 0;
      if (Math.abs(x) <= 1 && y === -1 && z > 0) return 0;
      if (Math.abs(x) >= 4 && (y === -2 || y === -1) && z >= 0) return 0;
      // Eyes, forehead stripes, collar -> turquoise (2)
      if ((Math.abs(x) === 3 || Math.abs(x) === 2) && (y === 1 || y === 0) && z > 0) return 2;
      if (y <= -4 || (y === 2 && Math.abs(x) <= 1)) return 2;
      if (z < 0 && Math.abs(y) <= 1) return 2;
      return 1;
    }
    return d === 1 ? 3 : 4;
  });
}

// Level 12 (13): Kupa (3D Championship Trophy — 3 layers, outer: 1, 2, 3 — Normal)
function buildTrophyLevel() {
  const { coords, add } = makeCoordCollector();

  // Pedestal base
  for (let y = -6; y <= -4; y++) {
    const lim = y === -6 ? 4 : 3;
    for (let x = -lim; x <= lim; x++) {
      for (let z = -lim; z <= lim; z++) add(x, y, z);
    }
  }
  // Stem
  for (let y = -3; y <= -2; y++) {
    for (let x = -2; x <= 2; x++) {
      for (let z = -2; z <= 2; z++) {
        if (x * x + z * z <= 4.2) add(x, y, z);
      }
    }
  }
  // Flared chalice bowl
  const bowl = [[-1, 3.1], [0, 3.6], [1, 4.0], [2, 4.2], [3, 4.4], [4, 4.5], [5, 4.7]];
  for (const [y, r] of bowl) {
    const lim = Math.ceil(r);
    for (let x = -lim; x <= lim; x++) {
      for (let z = -lim; z <= lim; z++) {
        const d2 = x * x + z * z;
        if (d2 <= r * r) {
          if (y === 5 && d2 <= 5.5) continue; // subtle recessed rim
          add(x, y, z);
        }
      }
    }
  }
  // Twin curved handles on +X and -X
  for (const sx of [-1, 1]) {
    for (let z = -1; z <= 1; z++) {
      add(sx * 5, 4, z); add(sx * 6, 4, z);
      add(sx * 6, 3, z); add(sx * 6, 2, z); add(sx * 6, 1, z);
      add(sx * 5, 0, z); add(sx * 4, 0, z);
    }
  }

  return paintLayeredCoords(coords, (x, y, z, d) => {
    if (d === 0) {
      if (y <= -4 || y === 5) return 3;
      if (Math.abs(x) <= 1 && y >= 1 && y <= 3 && Math.abs(z) >= 3) return 2;
      if (Math.abs(z) <= 1 && y >= 1 && y <= 3 && Math.abs(x) >= 3) return 2;
      if (y === -2 || y === -3) return 2;
      return 1;
    }
    return d === 1 ? 0 : 4;
  });
}

// Level 13 (14): Kum Saati (3D Hourglass — 4 layers, outer: 1, 2 — Normal+)
function buildHourglassLevel() {
  const { coords, add } = makeCoordCollector();
  const profile = [
    [-6, 4.9], [-5, 4.6], [-4, 4.4], [-3, 4.2], [-2, 3.8],
    [-1, 3.3], [0, 2.3], [1, 3.3],
    [2, 3.8], [3, 4.2], [4, 4.4], [5, 4.6], [6, 4.9],
  ];
  for (const [y, r] of profile) {
    const lim = Math.ceil(r);
    for (let x = -lim; x <= lim; x++) {
      for (let z = -lim; z <= lim; z++) {
        if (x * x + z * z <= r * r) add(x, y, z);
      }
    }
  }
  // 4 outer frame pillars
  for (const [px, pz] of [[4, 0], [-4, 0], [0, 4], [0, -4]]) {
    for (let y = -5; y <= 5; y++) add(px, y, pz);
  }

  return paintLayeredCoords(coords, (x, y, z, d) => {
    if (d === 0) {
      const r2 = x * x + z * z;
      if (Math.abs(y) >= 5 || r2 >= 15.5 || (y <= -2 && y >= -4 && Math.abs(x) <= 2)) return 1;
      return 2;
    }
    if (d === 1) return 3;
    if (d === 2) return 0;
    return 4;
  });
}

// Level 14 (15): Ejderha (3D Horned Dragon Head/Bust — 4 layers, outer: 0, 4 — ZOR)
function buildDragonLevel() {
  const { coords, add } = makeCoordCollector();

  // Thick central skull & neck core
  for (let y = -3; y <= 3; y++) {
    for (let x = -4; x <= 4; x++) {
      for (let z = -4; z <= 3; z++) {
        if (Math.abs(x) === 4 && Math.abs(z) === 4) continue;
        if (y === 3 && (Math.abs(x) === 4 || Math.abs(z) === 4)) continue;
        add(x, y, z);
      }
    }
  }
  // Neck base
  for (let y = -5; y <= -4; y++) {
    for (let x = -3; x <= 3; x++) {
      for (let z = -3; z <= 2; z++) {
        if (x * x + z * z <= 12.5) add(x, y, z);
      }
    }
  }
  // Snout + lower jaw projecting +Z
  for (let z = 4; z <= 6; z++) {
    const hw = z === 6 ? 1 : 2;
    for (let x = -hw; x <= hw; x++) {
      for (let y = -1; y <= 1; y++) add(x, y, z);
      if (z <= 5) add(x, -2, z);
    }
  }
  // Swept-back twin horns (6-connected)
  for (const sx of [-1, 1]) {
    add(sx * 3, 3, -1); add(sx * 3, 4, -1); add(sx * 3, 4, -2);
    add(sx * 3, 5, -2); add(sx * 4, 5, -2); add(sx * 4, 5, -3);
    add(sx * 4, 6, -3); add(sx * 4, 6, -4); add(sx * 5, 6, -4); add(sx * 5, 7, -4);
    // Cheek ear-fins
    add(sx * 5, 1, -1); add(sx * 5, 0, -1); add(sx * 5, 1, -2);
  }
  // Dorsal crest spines along center (6-connected)
  for (const [y, z] of [
    [4, 1], [4, 0], [4, -1], [5, -1], [4, -2], [4, -3], [5, -3],
    [3, -3], [3, -4], [2, -4], [1, -4], [1, -5], [0, -5], [-1, -5], [-1, -4], [-2, -4], [-3, -4],
  ]) {
    add(0, y, z);
  }

  return paintLayeredCoords(coords, (x, y, z, d) => {
    if (d === 0) {
      const hornOrCrest = y >= 4 || Math.abs(x) >= 5 || z <= -5;
      const eyes = Math.abs(x) >= 3 && y === 1 && (z === 2 || z === 3);
      const nostrilsOrJaw = (z === 6 && y === 1) || (y <= -2 && z >= 3) || (y <= -4 && z >= 1);
      if (hornOrCrest || eyes || nostrilsOrJaw) return 0;
      return 4;
    }
    if (d === 1) return 1;
    if (d === 2) return 3;
    return 2;
  });
}

// Level 15 (16): Dondurma (3D Swirled Ice Cream Cone — 3 layers, outer: 0, 1, 2 — Nefes)
function buildIceCreamLevel() {
  const { coords, add } = makeCoordCollector();

  // Waffle cone (y = -6..0)
  const cone = [[-6, 1.3], [-5, 1.9], [-4, 2.5], [-3, 3.0], [-2, 3.4], [-1, 3.8], [0, 4.1]];
  for (const [y, r] of cone) {
    const lim = Math.ceil(r);
    for (let x = -lim; x <= lim; x++) {
      for (let z = -lim; z <= lim; z++) {
        if (x * x + z * z <= r * r) add(x, y, z);
      }
    }
  }
  // Ruffled scoop skirt + plump dome (y = 1..5)
  const scoop = [[1, 5.1], [2, 4.9], [3, 4.4], [4, 3.6], [5, 2.4]];
  for (const [y, r] of scoop) {
    const lim = Math.ceil(r);
    for (let x = -lim; x <= lim; x++) {
      for (let z = -lim; z <= lim; z++) {
        if (x * x + z * z <= r * r) add(x, y, z);
      }
    }
  }
  // Cherry on top
  for (let x = -1; x <= 1; x++) {
    for (let z = -1; z <= 1; z++) {
      if (Math.abs(x) + Math.abs(z) <= 1) add(x, 6, z);
    }
  }
  add(0, 7, 0);

  return paintLayeredCoords(coords, (x, y, z, d) => {
    if (d === 0) {
      if (y <= 0) return 1;
      if (y >= 6) return 0;
      const swirl = Math.atan2(z, x) + y * 0.65;
      return Math.sin(swirl * 2) >= 0 ? 0 : 2;
    }
    return d === 1 ? 3 : 4;
  });
}

// Level 16 (17): Çapa (Stepped 3D Naval Anchor — 3 layers, outer: 1, 2, 3 — Normal)
function buildAnchorLevel() {
  const rows = [
    '.....#####.....',
    '....##...##....',
    '.....#####.....',
    '..###########..',
    '..###########..',
    '.....#####.....',
    '.....#####.....',
    '.##..#####..##.',
    '###..#####..###',
    '###..#####..###',
    '####.#####.####',
    '.#############.',
    '..###########..',
    '....#######....',
    '......###......',
  ];

  const coords = buildSteppedRelief(rows, (d) => {
    if (d === 1) return [-1, 1];
    if (d === 2) return [-2, 2];
    return [-2, 3];
  });

  return paintLayeredCoords(coords, (x, y, _z, d) => {
    if (d === 0) {
      if (y >= 5 || (y >= 3 && Math.abs(x) >= 4) || (y >= -2 && Math.abs(x) >= 5)) return 1;
      if (y <= -4 || (Math.abs(x) <= 1 && y >= -3 && y <= 2)) return 2;
      return 3;
    }
    return d === 1 ? 0 : 4;
  });
}

// Level 17 (18): Robot (3D Retro Toy Robot — 4 layers, outer: 2, 3 — Normal+)
function buildRobotLevel() {
  const { coords, add } = makeCoordCollector();

  // Antenna
  add(0, 6, 0); add(0, 7, 0);
  add(1, 7, 0); add(-1, 7, 0); add(0, 7, 1); add(0, 7, -1);

  // Head + Torso continuous thick core (y = -3..5, x in [-3,3], z in [-3,3])
  for (let y = 3; y <= 5; y++) {
    for (let x = -3; x <= 3; x++) {
      for (let z = -3; z <= 3; z++) add(x, y, z);
    }
  }
  // Wide torso (y = -3..2, x in [-4,4], z in [-3,3])
  for (let y = -3; y <= 2; y++) {
    for (let x = -4; x <= 4; x++) {
      for (let z = -3; z <= 3; z++) add(x, y, z);
    }
  }
  // Side arms
  for (const sx of [-1, 1]) {
    for (let y = -2; y <= 1; y++) {
      for (let z = -1; z <= 1; z++) {
        add(sx * 5, y, z);
        if (y <= 0) add(sx * 6, y, z);
      }
    }
  }
  // Twin sturdy legs + boots
  for (const sx of [-1, 1]) {
    for (let y = -6; y <= -4; y++) {
      for (let dx = 1; dx <= 3; dx++) {
        for (let z = -2; z <= 2; z++) add(sx * dx, y, z);
      }
    }
  }

  return paintLayeredCoords(coords, (x, y, z, d) => {
    if (d === 0) {
      const visor = y === 4 && Math.abs(x) <= 2 && Math.abs(z) === 3;
      const chest = y >= -1 && y <= 1 && Math.abs(x) <= 2 && Math.abs(z) === 3;
      const extremities = y >= 6 || y <= -5 || Math.abs(x) >= 6;
      if (visor || chest || extremities) return 3;
      return 2;
    }
    if (d === 1) return 1;
    if (d === 2) return 0;
    return 4;
  });
}

// Level 18 (19): Ahtapot (3D Octopus — 4 layers, outer: 0, 3 — ZOR)
function buildOctopusLevel() {
  const { coords, add } = makeCoordCollector();

  // Bulbous dome head (y = -1..6)
  for (let y = -1; y <= 6; y++) {
    for (let x = -5; x <= 5; x++) {
      for (let z = -5; z <= 5; z++) {
        const dy = (y - 2.4) / 4.2;
        const dr2 = (x * x + z * z) / (5.0 * 5.0);
        if (dr2 + dy * dy <= 1.0) add(x, y, z);
      }
    }
  }
  // Neck collar
  for (let x = -4; x <= 4; x++) {
    for (let z = -4; z <= 4; z++) {
      if (x * x + z * z <= 18) add(x, -2, z);
    }
  }
  // 8 curled tentacles radiating outward (strictly 6-connected paths)
  const cardinals = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  for (const [dx, dz] of cardinals) {
    const path = [
      [4, -2], [4, -3], [5, -3], [5, -4], [6, -4], [7, -4], [7, -3], [7, -2],
    ];
    for (const [r, y] of path) {
      add(dx * r, y, dz * r);
    }
  }
  const diagonals = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
  for (const [sx, sz] of diagonals) {
    const path = [
      [3, -2, 3], [3, -3, 3], [4, -3, 3], [4, -3, 4],
      [4, -4, 4], [5, -4, 4], [5, -4, 5], [5, -3, 5], [5, -2, 5],
    ];
    for (const [x, y, z] of path) {
      add(sx * x, y, sz * z);
    }
  }

  return paintLayeredCoords(coords, (x, y, z, d) => {
    if (d === 0) {
      const r2 = x * x + z * z;
      const eyes = y >= 0 && y <= 1 && Math.abs(x) >= 2 && Math.abs(x) <= 3 && z >= 3;
      const crownSpot = y >= 5 && r2 <= 5;
      const tips = y <= -3 || r2 >= 30;
      if (eyes || crownSpot || tips) return 0;
      return 3;
    }
    if (d === 1) return 2;
    if (d === 2) return 1;
    return 4;
  });
}

// Level 19 (20): Kelebek (Stepped 3D Butterfly — 3 layers, outer: 0, 2, 3 — RAHAT / Yeni Güç)
function buildButterflyLevel() {
  const rows = [
    '....#.....#....',
    '..###..#..###..',
    '.#####.#.#####.',
    '###############',
    '###############',
    '###############',
    '.#############.',
    '..###########..',
    '.#############.',
    '.######.######.',
    '..####...####..',
    '...##.....##...',
  ];

  const coords = buildSteppedRelief(rows, (d) => {
    if (d === 1) return [-1, 1];
    if (d === 2) return [-2, 2];
    return [-2, 2];
  });

  return paintLayeredCoords(coords, (x, y, _z, d) => {
    if (d === 0) {
      if (Math.abs(x) <= 1 || y >= 5 || Math.abs(x) >= 6) return 3;
      if (y <= -1) return 2;
      if (Math.abs(x) === 4 && y === 2) return 2;
      return 0;
    }
    return d === 1 ? 1 : 4;
  });
}

// Level 20 (21): Baykuş (3D Plump Owl — 3 layers, outer: 1, 3, 4 — Normal)
function buildOwlLevel() {
  const { coords, add } = makeCoordCollector();

  // Plump oval owl body
  for (let y = -5; y <= 5; y++) {
    for (let x = -5; x <= 5; x++) {
      for (let z = -4; z <= 4; z++) {
        const dy = y / 5.2;
        const dx = x / 4.9;
        const dz = z / 4.2;
        if (dx * dx + dy * dy + dz * dz <= 1.0) add(x, y, z);
      }
    }
  }
  // Ear tufts, folded wings, and perched feet (all 6-connected)
  for (const sx of [-1, 1]) {
    add(sx * 2, 5, 0); add(sx * 3, 4, 0); add(sx * 3, 5, 0); add(sx * 3, 5, 1);
    add(sx * 3, 6, 0); add(sx * 4, 6, 0);
    // Side folded wings
    for (let y = -3; y <= 1; y++) {
      for (let z = -1; z <= 1; z++) {
        add(sx * 4, y, z);
        add(sx * 5, y, z);
      }
    }
    // Little perched feet
    add(sx * 2, -5, 0); add(sx * 2, -6, 0); add(sx * 2, -6, 1); add(sx * 1, -6, 1);
  }
  // Beak
  add(0, 1, 4); add(0, 0, 4); add(0, 1, 5);

  return paintLayeredCoords(coords, (x, y, z, d) => {
    if (d === 0) {
      const eyes = z >= 2 && y >= 1 && y <= 3 && Math.abs(x) >= 1 && Math.abs(x) <= 3;
      const beakOrFeet = (x === 0 && z >= 4) || y <= -5;
      if (eyes || beakOrFeet) return 1;
      if (Math.abs(x) >= 4 || (z >= 2 && y <= -1 && Math.abs(x) <= 2)) return 4;
      return 3;
    }
    return d === 1 ? 0 : 2;
  });
}

// Level 21 (22): Balon (3D Hot Air Balloon — 4 layers, outer: 0, 1 — Normal+)
function buildBalloonLevel() {
  const { coords, add } = makeCoordCollector();

  // Plump balloon envelope (y = -1..6)
  const rings = [
    [6, 2.7], [5, 4.1], [4, 4.9], [3, 5.2], [2, 5.1], [1, 4.6], [0, 3.8], [-1, 2.8],
  ];
  for (const [y, r] of rings) {
    const lim = Math.ceil(r);
    for (let x = -lim; x <= lim; x++) {
      for (let z = -lim; z <= lim; z++) {
        if (x * x + z * z <= r * r) add(x, y, z);
      }
    }
  }
  // Ropes / burner column
  for (const [rx, rz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    add(rx, -2, rz);
    add(rx, -3, rz);
  }
  // Gondola basket
  for (let y = -6; y <= -4; y++) {
    for (let x = -2; x <= 2; x++) {
      for (let z = -2; z <= 2; z++) add(x, y, z);
    }
  }

  return paintLayeredCoords(coords, (x, y, z, d) => {
    if (d === 0) {
      if (y <= -4) return y === -4 ? 0 : 1;
      if (y <= -2) return 1;
      const sector = Math.floor(((Math.atan2(z, x) + Math.PI) / (Math.PI / 4)));
      return sector % 2 === 0 ? 0 : 1;
    }
    if (d === 1) return 2;
    if (d === 2) return 3;
    return 4;
  });
}

// Level 22 (23): Gitar (Stepped 3D Guitar — 3 layers, outer: 0, 1, 3 — Zor-)
function buildGuitarLevel() {
  const rows = [
    '....#####....',
    '....#####....',
    '.....###.....',
    '.....###.....',
    '.....###.....',
    '.....###.....',
    '...#######...',
    '..#########..',
    '..#########..',
    '...#######...',
    '..#########..',
    '.###########.',
    '.###########.',
    '.###########.',
    '..#########..',
    '...#######...',
  ];

  const coords = buildSteppedRelief(rows, (d) => {
    if (d === 1) return [-1, 1];
    if (d === 2) return [-2, 2];
    return [-2, 3];
  });

  return paintLayeredCoords(coords, (x, y, z, d) => {
    if (d === 0) {
      if (y >= 2) return (y >= 6 && Math.abs(x) >= 2) ? 1 : 3;
      if (z > 0 && x * x + (y + 3) * (y + 3) <= 4) return 1;
      if (y === -6 && Math.abs(x) <= 2 && z > 0) return 1;
      if (Math.abs(x) >= 5 || y <= -7) return 3;
      return 0;
    }
    return d === 1 ? 2 : 4;
  });
}

// Level 23 (24): Kristal (3D Faceted Crystal Cluster — 4 layers, outer: 2, 4 — ZOR)
function buildCrystalLevel() {
  const { coords, add } = makeCoordCollector();

  // Massive central diamond/octagonal prism spire
  const mainSpire = [
    [-5, 5, 7], [-4, 5, 7], [-3, 5, 7], [-2, 4, 6], [-1, 4, 6],
    [0, 4, 6], [1, 4, 5], [2, 3, 5], [3, 3, 4], [4, 2, 3], [5, 2, 2], [6, 1, 1], [7, 0, 0],
  ];
  for (const [y, maxA, maxS] of mainSpire) {
    for (let x = -maxA; x <= maxA; x++) {
      for (let z = -maxA; z <= maxA; z++) {
        if (Math.abs(x) + Math.abs(z) <= maxS) add(x, y, z);
      }
    }
  }

  // 4 angled side crystal shards
  const shards = [
    [1, 0, 3], [-1, 0, 2], [0, 1, 3], [0, -1, 1],
  ];
  for (const [dx, dz, topY] of shards) {
    for (let step = 0; step <= 4; step++) {
      const y = topY - 4 + step;
      const cx = dx * (3 + Math.floor(step * 0.7));
      const cz = dz * (3 + Math.floor(step * 0.7));
      const rad = step === 4 ? 0 : 1;
      for (let ox = -rad; ox <= rad; ox++) {
        for (let oz = -rad; oz <= rad; oz++) {
          if (Math.abs(ox) + Math.abs(oz) <= rad) add(cx + ox, y, cz + oz);
        }
      }
    }
  }

  return paintLayeredCoords(coords, (x, y, z, d) => {
    if (d === 0) {
      const sector = Math.floor((Math.atan2(z, x) + Math.PI) / (Math.PI / 2));
      if (y >= 5 || y <= -5) return 2;
      return (sector + (y > 0 ? 1 : 0)) % 2 === 0 ? 2 : 4;
    }
    if (d === 1) return 3;
    if (d === 2) return 0;
    return 1;
  });
}

// Level 24 (25): Şimşek (Stepped 3D Lightning Bolt — 3 layers, outer: 1, 2, 4 — RAHAT / Yeni Güç)
function buildLightningLevel() {
  const rows = [
    '......#######..',
    '.....#######...',
    '....#######....',
    '...#######.....',
    '..#######......',
    '.############..',
    '.############..',
    '..###########..',
    '......######...',
    '.....######....',
    '....######.....',
    '...######......',
    '..#####........',
    '..###..........',
    '..#............',
  ];

  const coords = buildSteppedRelief(rows, (d) => {
    if (d === 1) return [-1, 1];
    if (d === 2) return [-2, 2];
    return [-2, 3];
  });

  return paintLayeredCoords(coords, (x, y, z, d) => {
    if (d === 0) {
      if (z < 0) return y >= 0 ? 2 : 4;
      if (y >= 4) return 2;
      if (y <= -4) return 4;
      return 1;
    }
    return d === 1 ? 0 : 3;
  });
}

// Level 25 (26): Denizaltı (3D Submarine — 3 layers, outer: 0, 1, 2 — Normal)
function buildSubmarineLevel() {
  const { coords, add } = makeCoordCollector();

  // Horizontal rounded torpedo hull along X
  for (let x = -7; x <= 7; x++) {
    for (let y = -5; y <= 3; y++) {
      for (let z = -4; z <= 4; z++) {
        const dx = x / 6.9;
        const dy = (y + 1.2) / 3.9;
        const dz = z / 3.9;
        if (dx * dx + dy * dy + dz * dz <= 1.0) add(x, y, z);
      }
    }
  }
  // Conning tower + periscope
  for (let y = 2; y <= 4; y++) {
    for (let x = -1; x <= 2; x++) {
      for (let z = -1; z <= 1; z++) add(x, y, z);
    }
  }
  add(1, 5, 0); add(1, 6, 0); add(2, 6, 0);
  // Tail fins & propeller hub
  for (let t = -2; t <= 2; t++) {
    add(-7, -1 + t, 0);
    add(-7, -1, t);
  }
  add(-8, -1, 0);
  // Bow dive planes
  for (const sz of [-1, 1]) {
    add(3, -1, sz * 4); add(2, -1, sz * 4); add(3, -1, sz * 3);
  }

  return paintLayeredCoords(coords, (x, y, z, d) => {
    if (d === 0) {
      if (x <= -6 || x >= 6 || Math.abs(z) >= 4) return 0;
      const porthole = Math.abs(z) >= 3 && (y === -1 || y === 0) && (x === -3 || x === -2 || x === 0 || x === 1 || x === 3);
      const towerTrim = y >= 4 || (y === 3 && x === 2) || (y === -4 && Math.abs(x) <= 3);
      if (porthole || towerTrim) return 2;
      return 1;
    }
    return d === 1 ? 3 : 4;
  });
}

// Level 26 (27): Yel Değirmeni (3D Windmill — 4 layers, outer: 3, 4 — Normal+)
function buildWindmillLevel() {
  const { coords, add } = makeCoordCollector();

  // Tapered mill tower with thick lower core
  const tower = [
    [-5, 5.1], [-4, 4.9], [-3, 4.7], [-2, 4.5], [-1, 4.3],
    [0, 4.0], [1, 3.8], [2, 3.5], [3, 3.2], [4, 2.5], [5, 1.4],
  ];
  for (const [y, r] of tower) {
    const lim = Math.ceil(r);
    for (let x = -lim; x <= lim; x++) {
      for (let z = -lim; z <= lim; z++) {
        if (x * x + z * z <= r * r) add(x, y, z);
      }
    }
  }
  // Rotor hub + 4 grand cross sails on +Z front
  for (let x = -1; x <= 1; x++) {
    for (let y = 1; y <= 3; y++) add(x, y, 4);
  }
  const cy = 2;
  for (let k = 1; k <= 5; k++) {
    for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
      const bx = sx * k;
      const by = cy + sy * k;
      add(bx, by, 5);
      if (k >= 2) add(bx - sx, by, 5);
    }
  }

  return paintLayeredCoords(coords, (x, y, z, d) => {
    if (d === 0) {
      if (z >= 4 && y >= -3) return 4;
      if (y <= -5 || (y <= -3 && Math.abs(x) <= 1 && z >= 3)) return 4;
      return 3;
    }
    if (d === 1) return 1;
    if (d === 2) return 0;
    return 2;
  });
}

// Level 27 (28): Ananas (3D Pineapple — 3 layers, outer: 0, 1, 4 — Zor-)
function buildPineappleLevel() {
  const { coords, add } = makeCoordCollector();

  // Plump oval pineapple fruit (y = -5..2)
  for (let y = -5; y <= 2; y++) {
    for (let x = -5; x <= 5; x++) {
      for (let z = -5; z <= 5; z++) {
        const dy = (y + 1.5) / 4.6;
        const r2 = (x * x + z * z) / (4.8 * 4.8);
        if (r2 + dy * dy <= 1.0) add(x, y, z);
      }
    }
  }
  // Leafy spiky crown (y = 3..7, 6-connected arching leaves)
  for (let y = 3; y <= 5; y++) {
    const r = y === 3 ? 2.5 : y === 4 ? 1.8 : 1.1;
    for (let x = -2; x <= 2; x++) {
      for (let z = -2; z <= 2; z++) {
        if (x * x + z * z <= r * r) add(x, y, z);
      }
    }
  }
  add(0, 6, 0); add(0, 7, 0);
  // 4 cardinal + 4 diagonal arching leaves (strictly 6-connected)
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    add(dx * 2, 3, dz * 2); add(dx * 2, 4, dz * 2);
    add(dx * 3, 4, dz * 3); add(dx * 3, 5, dz * 3);
    add(dx * 4, 5, dz * 4); add(dx * 3, 6, dz * 3);
  }
  for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    add(sx * 2, 3, sz * 1); add(sx * 2, 4, sz * 1); add(sx * 2, 4, sz * 2);
    add(sx * 3, 4, sz * 2); add(sx * 3, 5, sz * 2); add(sx * 3, 5, sz * 3);
  }

  return paintLayeredCoords(coords, (x, y, z, d) => {
    if (d === 0) {
      if (y >= 3) return 4;
      if (((x + y + z) & 1) === 0 && (Math.abs(x) + Math.abs(z)) >= 4 && y >= -3 && y <= 1) return 0;
      return 1;
    }
    return d === 1 ? 3 : 2;
  });
}

// Level 28 (29): Gemi (3D Sailing Ship — 4 layers, outer: 1, 2 — Nefes)
function buildShipLevel() {
  const { coords, add } = makeCoordCollector();

  // Chunky sturdy galleon hull (y = -5..1, thick midship for 4 layers)
  for (let y = -5; y <= 1; y++) {
    const halfX = y <= -4 ? 4 : y <= -2 ? 5 : 6;
    const halfZ = y === -5 ? 3 : y === -4 ? 3 : 4;
    for (let x = -halfX; x <= halfX; x++) {
      for (let z = -halfZ; z <= halfZ; z++) {
        const taper = Math.abs(x) / (halfX + 0.8);
        if (Math.abs(z) <= halfZ * (1 - 0.52 * taper * taper) + 0.35) {
          add(x, y, z);
        }
      }
    }
  }
  // Raised stern cabin (-X) & 6-connected bowsprit (+X)
  for (let x = -6; x <= -3; x++) {
    for (let z = -2; z <= 2; z++) add(x, 2, z);
  }
  add(7, 1, 0); add(7, 2, 0); add(8, 2, 0);
  // Central mast + billowing curved sail
  for (let y = 2; y <= 7; y++) add(0, y, 0);
  for (let y = 2; y <= 6; y++) {
    const halfZ = y === 6 ? 2 : 3;
    const bow = (y >= 3 && y <= 5) ? 2 : 1;
    for (let z = -halfZ; z <= halfZ; z++) {
      const xOff = bow - Math.floor(Math.abs(z) * 0.45);
      add(xOff, y, z);
      if (y <= 5 && Math.abs(z) <= 2) add(xOff - 1, y, z);
    }
  }
  // Top pennant flag
  add(1, 7, 0); add(2, 7, 0);

  return paintLayeredCoords(coords, (x, y, z, d) => {
    if (d === 0) {
      if (y >= 2 && x >= -1 && !(x === 0 && z === 0 && y === 2)) return 2;
      if (y === -1 && Math.abs(z) >= 3) return 2;
      return 1;
    }
    if (d === 1) return 0;
    if (d === 2) return 3;
    return 4;
  });
}

// Level 29 (30): Piramit (3D Grand Stepped Ziggurat — 4 layers, outer: 1, 3 — ZİRVE)
function buildPyramidLevel() {
  const { coords, add } = makeCoordCollector();

  const tiers = [
    [-5, 5], [-4, 5], [-3, 4], [-2, 4], [-1, 3], [0, 3], [1, 2], [2, 2],
  ];
  for (const [y, lim] of tiers) {
    for (let x = -lim; x <= lim; x++) {
      for (let z = -lim; z <= lim; z++) {
        if (lim === 5 && Math.abs(x) === 5 && Math.abs(z) === 5) continue;
        add(x, y, z);
      }
    }
  }
  // 4 grand ceremonial stairways descending cardinal faces
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const steps = [[-5, 6], [-4, 6], [-3, 5], [-2, 5], [-1, 4], [0, 4], [1, 3], [2, 3]];
    for (const [y, r] of steps) {
      for (let t = -1; t <= 1; t++) {
        add(dx ? dx * r : t, y, dz ? dz * r : t);
      }
    }
  }
  // Summit sanctuary + crown apex
  for (let x = -2; x <= 2; x++) {
    for (let z = -2; z <= 2; z++) {
      if (Math.abs(x) === 2 && Math.abs(z) === 2) add(x, 3, z);
      if (Math.abs(x) <= 1 && Math.abs(z) <= 1) {
        add(x, 3, z);
        add(x, 4, z);
      }
    }
  }
  add(0, 5, 0); add(1, 5, 0); add(-1, 5, 0); add(0, 5, 1); add(0, 5, -1);
  add(0, 6, 0);

  return paintLayeredCoords(coords, (x, y, z, d) => {
    if (d === 0) {
      const onStair = (Math.abs(x) <= 1 || Math.abs(z) <= 1) && (Math.abs(x) >= 3 || Math.abs(z) >= 3);
      if (y >= 4 || y === -5 || onStair) return 1;
      return 3;
    }
    if (d === 1) return 0;
    if (d === 2) return 2;
    return 4;
  });
}

export const LEVEL_BUILDERS = [
  buildHeartLevel,
  buildStarLevel,
  buildRocketLevel,
  buildCrownLevel,
  buildDiamondLevel,
  buildMushroomLevel,
  buildUfoLevel,
  buildCastleLevel,
  buildPlanetLevel,
  buildLighthouseLevel,
  buildCactusLevel,
  buildCatLevel,
  buildTrophyLevel,
  buildHourglassLevel,
  buildDragonLevel,
  buildIceCreamLevel,
  buildAnchorLevel,
  buildRobotLevel,
  buildOctopusLevel,
  buildButterflyLevel,
  buildOwlLevel,
  buildBalloonLevel,
  buildGuitarLevel,
  buildCrystalLevel,
  buildLightningLevel,
  buildSubmarineLevel,
  buildWindmillLevel,
  buildPineappleLevel,
  buildShipLevel,
  buildPyramidLevel,
];

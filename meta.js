// Meta progression: Victory/Star Reward Chests, Space Base builder (6 modules x 3 tiers),
// and bonus power charge inventory earned from chests.

const KEY = 'voxel-rush.meta.v1';

export const CHEST_STEP = 3; // Every 3 level wins grants a Zafer Sandığı
export const STAR_CHEST_STEP = 12; // Every 12 cumulative stars grants an Altın Sandık

export const BASE_MODULES = [
  {
    id: 'spire',
    name: 'Komuta Kulesi',
    desc: 'Üssün kontrol kulesi ve hologram feneri',
    costs: [80, 180, 340],
  },
  {
    id: 'reactor',
    name: 'Güneş Reaktörü',
    desc: 'Parlayan enerji halkaları ve jeneratör',
    costs: [100, 220, 400],
  },
  {
    id: 'hangar',
    name: 'Konveyör Hangarı',
    desc: 'Renkli top bakım iskelesi',
    costs: [120, 260, 460],
  },
  {
    id: 'radar',
    name: 'Yıldız Radarı',
    desc: 'Derin uzay tarama çanağı',
    costs: [140, 300, 520],
  },
  {
    id: 'dome',
    name: 'Kristal Bahçe',
    desc: 'Voksel kristalleriyle biyokubbe',
    costs: [160, 340, 580],
  },
  {
    id: 'pad',
    name: 'Yıldız Limanı',
    desc: 'Fırlatma rampası ve keşif roketi',
    costs: [200, 400, 680],
  },
];

export const MAX_MODULE_TIER = 3;
export const MAX_BASE_STEPS = BASE_MODULES.length * MAX_MODULE_TIER;

function defaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function freshState() {
  return {
    cubes: 0,
    totalCubesEarned: 0,
    chestProgress: 0,
    pendingChests: [], // Array of 'victory' | 'star' | 'league'
    chestsOpened: 0,
    starMilestonesClaimed: 0,
    bonusPowers: { hammer: 0, rocket: 0, clock: 0 },
    base: Object.fromEntries(BASE_MODULES.map((m) => [m.id, 0])),
  };
}

function sanitize(raw) {
  const s = freshState();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return s;
  if (Number.isFinite(raw.cubes) && raw.cubes >= 0) s.cubes = Math.floor(raw.cubes);
  if (Number.isFinite(raw.totalCubesEarned) && raw.totalCubesEarned >= 0) {
    s.totalCubesEarned = Math.floor(raw.totalCubesEarned);
  }
  if (Number.isInteger(raw.chestProgress) && raw.chestProgress >= 0) {
    s.chestProgress = raw.chestProgress % CHEST_STEP;
  }
  if (Array.isArray(raw.pendingChests)) {
    s.pendingChests = raw.pendingChests
      .filter((k) => ['victory', 'star', 'league'].includes(k))
      .slice(0, 12);
  }
  if (Number.isInteger(raw.chestsOpened) && raw.chestsOpened >= 0) {
    s.chestsOpened = raw.chestsOpened;
  }
  if (Number.isInteger(raw.starMilestonesClaimed) && raw.starMilestonesClaimed >= 0) {
    s.starMilestonesClaimed = raw.starMilestonesClaimed;
  }
  if (raw.bonusPowers && typeof raw.bonusPowers === 'object') {
    for (const k of ['hammer', 'rocket', 'clock']) {
      const v = raw.bonusPowers[k];
      if (Number.isInteger(v) && v >= 0) s.bonusPowers[k] = Math.min(99, v);
    }
  }
  if (raw.base && typeof raw.base === 'object') {
    for (const m of BASE_MODULES) {
      const v = raw.base[m.id];
      if (Number.isInteger(v) && v >= 0) s.base[m.id] = Math.min(MAX_MODULE_TIER, v);
    }
  }
  return s;
}

export function createMeta(storage = defaultStorage()) {
  let saved = true;
  let state = freshState();

  function load() {
    if (!storage || typeof storage.getItem !== 'function') {
      saved = false;
      return;
    }
    try {
      const raw = storage.getItem(KEY);
      state = raw ? sanitize(JSON.parse(raw)) : freshState();
      saved = true;
    } catch {
      state = freshState();
      saved = false;
    }
  }

  function persist() {
    if (!storage || typeof storage.setItem !== 'function') {
      saved = false;
      return false;
    }
    try {
      storage.setItem(KEY, JSON.stringify(state));
      saved = true;
      return true;
    } catch {
      saved = false;
      return false;
    }
  }

  function addCubes(amount) {
    const n = Math.max(0, Math.floor(Number(amount) || 0));
    if (n <= 0) return 0;
    state.cubes += n;
    state.totalCubesEarned += n;
    persist();
    return n;
  }

  function recordWin({ blocks = 500, rating = 1, daily = false, totalStars = 0 } = {}) {
    // Convert destroyed voxels + star quality into buildable Voxel Cubes
    const baseCubes = Math.max(25, Math.round(blocks / 12));
    const starBonus = Math.max(0, (rating - 1) * 15);
    const dailyBonus = daily ? 35 : 0;
    const cubesEarned = baseCubes + starBonus + dailyBonus;

    state.cubes += cubesEarned;
    state.totalCubesEarned += cubesEarned;

    let unlockedVictoryChest = false;
    state.chestProgress += 1;
    if (state.chestProgress >= CHEST_STEP) {
      state.chestProgress -= CHEST_STEP;
      state.pendingChests.push('victory');
      unlockedVictoryChest = true;
    }

    let unlockedStarChest = false;
    const reachedMilestones = Math.floor(Math.max(0, totalStars) / STAR_CHEST_STEP);
    if (reachedMilestones > state.starMilestonesClaimed) {
      const count = reachedMilestones - state.starMilestonesClaimed;
      state.starMilestonesClaimed = reachedMilestones;
      for (let i = 0; i < count && state.pendingChests.length < 12; i++) {
        state.pendingChests.push('star');
      }
      unlockedStarChest = true;
    }

    persist();
    return {
      cubesEarned,
      chestProgress: state.chestProgress,
      chestStep: CHEST_STEP,
      unlockedVictoryChest,
      unlockedStarChest,
      pendingCount: state.pendingChests.length,
    };
  }

  function grantLeagueChest() {
    if (state.pendingChests.length < 12) {
      state.pendingChests.push('league');
      persist();
    }
    return state.pendingChests.length;
  }

  function openChest({ unlockedLevel = 1, livesCount = 5 } = {}) {
    if (state.pendingChests.length === 0) return null;
    const kind = state.pendingChests.shift();
    state.chestsOpened += 1;

    const index = state.chestsOpened;
    const isGold = kind === 'star' || kind === 'league';
    const cubes = isGold ? 150 + (index % 3) * 25 : 85 + (index % 4) * 15;
    const trophies = isGold ? 45 : 22;

    state.cubes += cubes;
    state.totalCubesEarned += cubes;

    // Pick a bonus power that makes sense for the player's progression (or hammer early as preview stock)
    const pool = ['hammer'];
    if (unlockedLevel >= 12) pool.push('rocket');
    if (unlockedLevel >= 20) pool.push('clock');
    const powerKey = pool[(index - 1) % pool.length];
    state.bonusPowers[powerKey] = Math.min(99, (state.bonusPowers[powerKey] || 0) + 1);

    const heartGranted = livesCount < 5 ? 1 : 0;

    persist();
    return {
      kind,
      title:
        kind === 'star'
          ? 'Altın Yıldız Sandığı'
          : kind === 'league'
          ? 'Haftalık Lig Sandığı'
          : 'Zafer Sandığı',
      cubes,
      trophies,
      powerKey,
      powerAmount: 1,
      heartGranted,
      remainingChests: state.pendingChests.length,
    };
  }

  function spendBonusPower(key) {
    if (!['hammer', 'rocket', 'clock'].includes(key)) return false;
    if ((state.bonusPowers[key] || 0) <= 0) return false;
    state.bonusPowers[key] -= 1;
    persist();
    return true;
  }

  function upgrade(moduleId) {
    const mod = BASE_MODULES.find((m) => m.id === moduleId);
    if (!mod) return { ok: false, reason: 'unknown' };
    const tier = state.base[moduleId] || 0;
    if (tier >= MAX_MODULE_TIER) return { ok: false, reason: 'maxed' };
    const cost = mod.costs[tier];
    if (state.cubes < cost) return { ok: false, reason: 'cubes', need: cost - state.cubes };

    state.cubes -= cost;
    state.base[moduleId] = tier + 1;

    const completedSteps = BASE_MODULES.reduce((sum, m) => sum + (state.base[m.id] || 0), 0);
    const trophyBonus = 15 + tier * 10;
    let milestoneChest = false;
    // Completing every 6 base steps awards a bonus victory chest!
    if (completedSteps > 0 && completedSteps % 6 === 0 && state.pendingChests.length < 12) {
      state.pendingChests.push('star');
      milestoneChest = true;
    }

    persist();
    return {
      ok: true,
      moduleId,
      name: mod.name,
      tier: tier + 1,
      cost,
      trophyBonus,
      milestoneChest,
      completedSteps,
      totalSteps: MAX_BASE_STEPS,
    };
  }

  function read() {
    const completedSteps = BASE_MODULES.reduce((sum, m) => sum + (state.base[m.id] || 0), 0);
    return {
      cubes: state.cubes,
      totalCubesEarned: state.totalCubesEarned,
      chestProgress: state.chestProgress,
      chestStep: CHEST_STEP,
      pendingChests: [...state.pendingChests],
      pendingCount: state.pendingChests.length,
      chestsOpened: state.chestsOpened,
      bonusPowers: { ...state.bonusPowers },
      base: { ...state.base },
      completedSteps,
      totalSteps: MAX_BASE_STEPS,
      basePercent: Math.round((100 * completedSteps) / MAX_BASE_STEPS),
      saved,
    };
  }

  load();

  return {
    read,
    addCubes,
    recordWin,
    grantLeagueChest,
    openChest,
    spendBonusPower,
    upgrade,
    get saved() {
      return saved;
    },
  };
}

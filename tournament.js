// Weekly Tournament ("Haftalık Lig") with ISO-week reset, 5 league tiers,
// deterministic 20-player local league leaderboard, promotion & end-of-week rewards.

const KEY = 'voxel-rush.league.v1';

export const LEAGUES = [
  { name: 'Bronz Ligi', badge: '🥉', color: '#e59a5c', baseScore: 140, rewardCubes: 90 },
  { name: 'Gümüş Ligi', badge: '🥈', color: '#cfd9f2', baseScore: 260, rewardCubes: 140 },
  { name: 'Altın Ligi', badge: '🥇', color: '#ffd944', baseScore: 420, rewardCubes: 210 },
  { name: 'Elmas Ligi', badge: '💎', color: '#58f2ff', baseScore: 620, rewardCubes: 300 },
  { name: 'Kozmik Lig', badge: '👑', color: '#c480ff', baseScore: 860, rewardCubes: 450 },
];

const RIVAL_NAMES = [
  'NovaKüp', 'VokselKral', 'YıldızAvcı', 'PikselMert', 'KozmikEce',
  'TurboKaan', 'LazerSelin', 'RoketEmir', 'BantUstası', 'KüreDeniz',
  'SüperDefne', 'GöktaşArda', 'NebulaZeynep', 'KristalAlp', 'Kutupİrem',
  'ŞafakBora', 'MaviPoyraz', 'AstroEla', 'YörüngeCan', 'KomboAsya',
  'PlazmaEge', 'VektörNisa', 'FotonKerem', 'KuyrukluAda',
];

function defaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export function weekInfo(timestamp = Date.now()) {
  const d = new Date(timestamp);
  const utc = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  const dayNum = utc.getUTCDay() || 7; // Mon=1 .. Sun=7
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc - yearStart) / 86400000 + 1) / 7);
  const key = `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;

  // Local week start (Monday 00:00) and end (next Monday 00:00)
  const localDay = (d.getDay() + 6) % 7; // Mon=0 .. Sun=6
  const start = new Date(d.getFullYear(), d.getMonth(), d.getDate() - localDay, 0, 0, 0, 0).getTime();
  const weekMs = 7 * 24 * 60 * 60 * 1000;
  const end = start + weekMs;
  const remainingMs = Math.max(0, end - timestamp);
  const progress = Math.min(1, Math.max(0.08, (timestamp - start) / weekMs));
  return { key, remainingMs, progress };
}

function hashSeed(str) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function makeRng(seed) {
  let s = (seed || 1234567) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function generateRivals(weekKey, leagueIdx, progress) {
  const rng = makeRng(hashSeed(`${weekKey}:${leagueIdx}`));
  const league = LEAGUES[leagueIdx] || LEAGUES[0];
  const names = [...RIVAL_NAMES];
  for (let i = names.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [names[i], names[j]] = [names[j], names[i]];
  }
  const picked = names.slice(0, 19);
  return picked.map((name, i) => {
    // Spread rivals smoothly from casual to top-3 contenders
    const tierFactor = 0.22 + (i / 18) * 1.12;
    const jitter = 0.88 + rng() * 0.24;
    const target = league.baseScore * tierFactor * jitter;
    const score = Math.max(10, Math.round(target * (0.28 + 0.72 * progress)));
    return { id: `r-${i}`, name, score, isPlayer: false };
  });
}

function freshState(weekKey) {
  return {
    weekKey,
    league: 0,
    score: 0,
    bestRank: 20,
    pendingReward: null, // { weekKey, rank, promoted, leagueName, cubes, chest }
    history: [],
  };
}

function sanitize(raw, fallbackWeek) {
  const s = freshState(fallbackWeek);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return s;
  if (typeof raw.weekKey === 'string' && /^\d{4}-W\d{2}$/.test(raw.weekKey)) s.weekKey = raw.weekKey;
  if (Number.isInteger(raw.league) && raw.league >= 0 && raw.league < LEAGUES.length) s.league = raw.league;
  if (Number.isFinite(raw.score) && raw.score >= 0) s.score = Math.floor(raw.score);
  if (Number.isInteger(raw.bestRank) && raw.bestRank >= 1 && raw.bestRank <= 20) s.bestRank = raw.bestRank;
  if (raw.pendingReward && typeof raw.pendingReward === 'object') s.pendingReward = raw.pendingReward;
  if (Array.isArray(raw.history)) s.history = raw.history.slice(-12);
  return s;
}

export function createTournament(storage = defaultStorage(), nowFn = () => Date.now()) {
  const now = () => {
    const t = Number(nowFn());
    return Number.isFinite(t) ? t : Date.now();
  };

  let saved = true;
  let state = freshState(weekInfo(now()).key);

  function load() {
    if (!storage || typeof storage.getItem !== 'function') {
      saved = false;
      return;
    }
    try {
      const raw = storage.getItem(KEY);
      state = raw ? sanitize(JSON.parse(raw), weekInfo(now()).key) : freshState(weekInfo(now()).key);
      saved = true;
    } catch {
      state = freshState(weekInfo(now()).key);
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

  function buildBoard(weekKey, leagueIdx, score, progress) {
    const rivals = generateRivals(weekKey, leagueIdx, progress);
    const list = [
      ...rivals,
      { id: 'player', name: 'Sen', score, isPlayer: true },
    ];
    list.sort((a, b) => b.score - a.score || (a.isPlayer ? -1 : b.isPlayer ? 1 : a.name.localeCompare(b.name)));
    let rank = 20;
    list.forEach((entry, idx) => {
      entry.rank = idx + 1;
      if (entry.isPlayer) rank = idx + 1;
    });
    return { board: list, rank };
  }

  function syncWeek() {
    const info = weekInfo(now());
    if (state.weekKey === info.key) return info;

    // Settle previous week if the player participated (score > 0)
    if (state.score > 0) {
      const { rank } = buildBoard(state.weekKey, state.league, state.score, 1);
      const promoted = rank <= 3 && state.league < LEAGUES.length - 1;
      const oldLeague = LEAGUES[state.league];
      const cubes =
        rank <= 3
          ? oldLeague.rewardCubes
          : rank <= 10
          ? Math.round(oldLeague.rewardCubes * 0.5)
          : Math.round(oldLeague.rewardCubes * 0.25);

      state.history.push({
        weekKey: state.weekKey,
        league: state.league,
        rank,
        score: state.score,
        promoted,
      });
      if (state.history.length > 12) state.history = state.history.slice(-12);

      if (promoted) state.league += 1;

      state.pendingReward = {
        weekKey: state.weekKey,
        rank,
        promoted,
        leagueName: LEAGUES[state.league].name,
        cubes,
        chest: rank <= 3,
      };
    }

    state.weekKey = info.key;
    state.score = 0;
    state.bestRank = 20;
    persist();
    return info;
  }

  function read() {
    const info = syncWeek();
    const { board, rank } = buildBoard(state.weekKey, state.league, state.score, info.progress);
    if (rank < state.bestRank) {
      state.bestRank = rank;
      persist();
    }
    const league = LEAGUES[state.league];
    return {
      weekKey: state.weekKey,
      remainingMs: info.remainingMs,
      leagueIndex: state.league,
      league,
      score: state.score,
      rank,
      bestRank: state.bestRank,
      board,
      promotionZone: 3,
      pendingReward: state.pendingReward ? { ...state.pendingReward } : null,
      saved,
    };
  }

  function award(points) {
    const gain = Math.max(0, Math.floor(Number(points) || 0));
    const info = syncWeek();
    const before = buildBoard(state.weekKey, state.league, state.score, info.progress).rank;
    state.score += gain;
    const afterBoard = buildBoard(state.weekKey, state.league, state.score, info.progress);
    if (afterBoard.rank < state.bestRank) state.bestRank = afterBoard.rank;
    persist();
    return {
      gained: gain,
      score: state.score,
      prevRank: before,
      rank: afterBoard.rank,
      movedUp: Math.max(0, before - afterBoard.rank),
      league: LEAGUES[state.league],
    };
  }

  function claimReward() {
    syncWeek();
    if (!state.pendingReward) return null;
    const reward = { ...state.pendingReward };
    state.pendingReward = null;
    persist();
    return reward;
  }

  load();
  syncWeek();

  return {
    read,
    award,
    claimReward,
    get saved() {
      return saved;
    },
  };
}

export function formatRemaining(ms) {
  const totalMin = Math.max(0, Math.ceil(ms / 60000));
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const mins = totalMin % 60;
  if (days > 0) return `${days}g ${hours}sa`;
  if (hours > 0) return `${hours}sa ${mins}dk`;
  return `${mins}dk`;
}

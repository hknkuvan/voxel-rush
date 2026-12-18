// Local-first player behavior analytics & playtest difficulty telemetry.
// Stores structured funnel events and subjective difficulty ratings locally,
// computes drop-off & balance calibration insights, and supports JSON export
// or optional remote beacon delivery for TestFlight / production builds.

const KEY = 'voxel-rush.analytics.v1';
const MAX_EVENTS = 500;
const MAX_FEEDBACK = 120;

function defaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function emptyLevelStat() {
  return {
    starts: 0,
    wins: 0,
    timeouts: 0,
    deadlocks: 0,
    abandons: 0,
    totalClearSec: 0,
    totalLeftSec: 0,
    rescues: 0,
    powers: 0,
    easy: 0,
    balanced: 0,
    hard: 0,
  };
}

function freshState(now) {
  return {
    version: 1,
    installAt: now,
    sessions: 0,
    lastSessionAt: 0,
    endpoint: '',
    totals: {
      blocks: 0,
      heartsLost: 0,
      chestsOpened: 0,
      baseUpgrades: 0,
      powersUsed: 0,
      rescuesUsed: 0,
      dailyWins: 0,
    },
    levels: {},
    events: [],
    feedback: [],
  };
}

function sanitize(raw, now) {
  const base = freshState(now);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return base;
  if (Number.isFinite(raw.installAt)) base.installAt = raw.installAt;
  if (Number.isInteger(raw.sessions) && raw.sessions >= 0) base.sessions = raw.sessions;
  if (Number.isFinite(raw.lastSessionAt)) base.lastSessionAt = raw.lastSessionAt;
  if (typeof raw.endpoint === 'string') base.endpoint = raw.endpoint.slice(0, 240);

  if (raw.totals && typeof raw.totals === 'object') {
    for (const k of Object.keys(base.totals)) {
      const v = raw.totals[k];
      if (Number.isFinite(v) && v >= 0) base.totals[k] = Math.floor(v);
    }
  }

  if (raw.levels && typeof raw.levels === 'object' && !Array.isArray(raw.levels)) {
    for (const [lv, entry] of Object.entries(raw.levels)) {
      if (!/^(daily|\d+)$/.test(lv) || !entry || typeof entry !== 'object') continue;
      const clean = emptyLevelStat();
      for (const k of Object.keys(clean)) {
        const v = entry[k];
        if (Number.isFinite(v) && v >= 0) clean[k] = v;
      }
      base.levels[lv] = clean;
    }
  }

  if (Array.isArray(raw.events)) {
    base.events = raw.events
      .filter((e) => e && typeof e === 'object' && typeof e.type === 'string')
      .slice(-MAX_EVENTS);
  }
  if (Array.isArray(raw.feedback)) {
    base.feedback = raw.feedback
      .filter((f) => f && typeof f === 'object' && typeof f.rating === 'string')
      .slice(-MAX_FEEDBACK);
  }

  return base;
}

export function createAnalytics(storage = defaultStorage(), nowFn = () => Date.now()) {
  const now = () => {
    const t = Number(nowFn());
    return Number.isFinite(t) ? t : Date.now();
  };

  let saved = true;
  let state = freshState(now());

  function load() {
    if (!storage || typeof storage.getItem !== 'function') {
      saved = false;
      return;
    }
    try {
      const raw = storage.getItem(KEY);
      state = raw ? sanitize(JSON.parse(raw), now()) : freshState(now());
      saved = true;
    } catch {
      state = freshState(now());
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

  function bucket(level, daily = false) {
    const key = daily ? 'daily' : String(Math.max(0, Math.floor(Number(level) || 0)));
    if (!state.levels[key]) state.levels[key] = emptyLevelStat();
    return state.levels[key];
  }

  function sendRemote(entry) {
    if (!state.endpoint) return;
    try {
      const body = JSON.stringify(entry);
      if (globalThis.navigator?.sendBeacon) {
        globalThis.navigator.sendBeacon(state.endpoint, body);
      } else if (typeof globalThis.fetch === 'function') {
        globalThis.fetch(state.endpoint, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body,
          keepalive: true,
        }).catch(() => {});
      }
    } catch {
      // Never block gameplay on telemetry transport
    }
  }

  function track(type, data = {}) {
    const t = now();
    const entry = { t, type, ...data };
    state.events.push(entry);
    if (state.events.length > MAX_EVENTS) {
      state.events = state.events.slice(-MAX_EVENTS);
    }

    const daily = Boolean(data.daily);
    const hasLevel = Number.isInteger(data.level) || daily;
    const lv = hasLevel ? bucket(data.level, daily) : null;

    if (type === 'session_start') {
      state.sessions += 1;
      state.lastSessionAt = t;
    } else if (type === 'level_start' && lv) {
      lv.starts += 1;
    } else if (type === 'level_win' && lv) {
      lv.wins += 1;
      if (daily) state.totals.dailyWins += 1;
      if (Number.isFinite(data.clearSec) && data.clearSec >= 0) lv.totalClearSec += data.clearSec;
      if (Number.isFinite(data.leftSec) && data.leftSec >= 0) lv.totalLeftSec += data.leftSec;
      if (Number.isFinite(data.blocks) && data.blocks > 0) state.totals.blocks += Math.floor(data.blocks);
    } else if (type === 'level_fail' && lv) {
      if (data.reason === 'timeout') lv.timeouts += 1;
      else lv.deadlocks += 1;
      if (Number.isFinite(data.blocks) && data.blocks > 0) state.totals.blocks += Math.floor(data.blocks);
    } else if (type === 'level_abandon' && lv) {
      lv.abandons += 1;
    } else if (type === 'power_used') {
      state.totals.powersUsed += 1;
      if (lv) lv.powers += 1;
    } else if (type === 'rescue_used') {
      state.totals.rescuesUsed += 1;
      if (lv) lv.rescues += 1;
    } else if (type === 'heart_lost') {
      state.totals.heartsLost += 1;
    } else if (type === 'chest_opened') {
      state.totals.chestsOpened += 1;
    } else if (type === 'base_upgraded') {
      state.totals.baseUpgrades += 1;
    }

    persist();
    sendRemote(entry);
    return entry;
  }

  function recordFeedback({ level = 0, daily = false, rating = 'balanced', tags = [], context = {} } = {}) {
    const cleanRating = ['easy', 'balanced', 'hard'].includes(rating) ? rating : 'balanced';
    const cleanTags = Array.isArray(tags)
      ? tags.filter((s) => typeof s === 'string' && s.length > 0).slice(0, 6)
      : [];
    const entry = {
      t: now(),
      level: daily ? -1 : Math.max(0, Math.floor(Number(level) || 0)),
      daily: Boolean(daily),
      rating: cleanRating,
      tags: cleanTags,
      ...context,
    };
    state.feedback.push(entry);
    if (state.feedback.length > MAX_FEEDBACK) {
      state.feedback = state.feedback.slice(-MAX_FEEDBACK);
    }
    const lv = bucket(level, daily);
    lv[cleanRating] += 1;
    return track('playtest_feedback', entry);
  }

  function summary() {
    const levelRows = [];
    let totalStarts = 0;
    let totalWins = 0;
    let totalTimeouts = 0;
    let totalDeadlocks = 0;
    let totalAbandons = 0;

    for (const [key, s] of Object.entries(state.levels)) {
      if (key === 'daily') continue;
      const lv = Number(key);
      totalStarts += s.starts;
      totalWins += s.wins;
      totalTimeouts += s.timeouts;
      totalDeadlocks += s.deadlocks;
      totalAbandons += s.abandons;

      const fails = s.timeouts + s.deadlocks;
      const completed = s.wins + fails;
      const winRate = completed > 0 ? Math.round((100 * s.wins) / completed) : 0;
      const avgClear = s.wins > 0 ? Math.round(s.totalClearSec / s.wins) : 0;
      const avgLeft = s.wins > 0 ? Math.round(s.totalLeftSec / s.wins) : 0;
      const votes = s.easy + s.balanced + s.hard;

      levelRows.push({
        level: lv,
        ...s,
        fails,
        winRate,
        avgClear,
        avgLeft,
        votes,
      });
    }
    levelRows.sort((a, b) => a.level - b.level);

    // Identify primary drop-off / friction point
    let dropoff = null;
    for (const row of levelRows) {
      if (row.starts === 0) continue;
      if (row.wins === 0 && (row.fails + row.abandons > 0 || row.starts > 0)) {
        if (!dropoff || row.level > dropoff.level) dropoff = row;
      }
    }
    if (!dropoff && levelRows.length) {
      const hardest = [...levelRows]
        .filter((r) => r.fails + r.abandons > 0)
        .sort((a, b) => (b.fails + b.abandons) - (a.fails + a.abandons) || a.winRate - b.winRate)[0];
      if (hardest) dropoff = hardest;
    }

    // Generate actionable difficulty calibration notes for real playtests
    const recommendations = [];
    for (const row of levelRows) {
      const label = `Bölüm ${row.level + 1}`;
      if (row.timeouts >= 2 && row.timeouts >= row.wins) {
        recommendations.push({
          level: row.level,
          severity: 'high',
          text: `${label}: Süre aşımı yüksek (${row.timeouts} kez). +8–10 sn eklenmesi önerilir.`,
        });
      } else if (row.wins > 0 && row.avgLeft <= 5) {
        recommendations.push({
          level: row.level,
          severity: 'med',
          text: `${label}: Ortalama kalan süre çok dar (${row.avgLeft} sn).`,
        });
      }
      if (row.deadlocks >= 2 && row.deadlocks > row.wins) {
        recommendations.push({
          level: row.level,
          severity: 'high',
          text: `${label}: Bant kilidi sık (${row.deadlocks} kez). Dış katman ipucu veya yuva sayısı gözden geçirilmeli.`,
        });
      }
      if (row.hard >= 2 && row.hard > row.easy + row.balanced) {
        recommendations.push({
          level: row.level,
          severity: 'med',
          text: `${label}: Oyuncular "Çok Zor" işaretledi (${row.hard}/${row.votes}).`,
        });
      } else if (row.easy >= 3 && row.wins >= 2 && row.avgLeft >= 30) {
        recommendations.push({
          level: row.level,
          severity: 'low',
          text: `${label}: "Çok Kolay" geri bildirimi baskın (${row.avgLeft} sn artıyor).`,
        });
      }
    }

    const totalAttempts = totalWins + totalTimeouts + totalDeadlocks;
    const winRate = totalAttempts > 0 ? Math.round((100 * totalWins) / totalAttempts) : 0;

    return {
      sessions: state.sessions,
      installAt: state.installAt,
      totalStarts,
      totalWins,
      totalTimeouts,
      totalDeadlocks,
      totalAbandons,
      winRate,
      totals: { ...state.totals },
      feedbackCount: state.feedback.length,
      recentFeedback: state.feedback.slice(-8).reverse(),
      levels: levelRows,
      dropoff,
      recommendations: recommendations.slice(0, 8),
      endpoint: state.endpoint,
      saved,
    };
  }

  function setEndpoint(url) {
    state.endpoint = typeof url === 'string' ? url.trim().slice(0, 240) : '';
    persist();
    return state.endpoint;
  }

  function exportReport(extra = {}) {
    return JSON.stringify(
      {
        app: 'Voxel Rush',
        exportedAt: new Date(now()).toISOString(),
        summary: summary(),
        extra,
        recentEvents: state.events.slice(-80),
      },
      null,
      2
    );
  }

  function resetData() {
    state = freshState(now());
    persist();
  }

  load();

  return {
    track,
    recordFeedback,
    summary,
    setEndpoint,
    exportReport,
    resetData,
    get saved() {
      return saved;
    },
  };
}

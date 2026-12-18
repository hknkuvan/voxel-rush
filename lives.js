// Offline lives (5 max, 20-minute sequential regen) and run countdown timer.
const KEY = 'voxel-rush.lives.v1';
const MAX_LIVES = 5;
const REGEN_MS = 20 * 60 * 1000;
const MAX_SEEN = 32;

function defaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

function sanitize(raw, t) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { state: { count: MAX_LIVES, since: null, seen: [] }, dirty: true };
  }
  let dirty = false;
  const countValid = typeof raw.count === 'number' && Number.isFinite(raw.count);
  const count = countValid
    ? Math.max(0, Math.min(MAX_LIVES, Math.floor(raw.count)))
    : MAX_LIVES;
  if (!countValid || count !== raw.count) dirty = true;

  let since = null;
  if (count < MAX_LIVES) {
    if (typeof raw.since === 'number' && Number.isFinite(raw.since)) {
      since = raw.since;
    } else {
      since = t;
      dirty = true;
    }
  } else if (raw.since !== null && raw.since !== undefined) {
    dirty = true;
  }

  let seen = [];
  if (Array.isArray(raw.seen)) {
    for (const id of raw.seen) {
      if (typeof id === 'string' && id.length > 0 && !seen.includes(id)) {
        seen.push(id);
      } else {
        dirty = true;
      }
    }
    if (seen.length > MAX_SEEN) {
      seen = seen.slice(-MAX_SEEN);
      dirty = true;
    }
  } else if (raw.seen !== undefined) {
    dirty = true;
  }

  return { state: { count, since, seen }, dirty };
}

function advance(state, t) {
  if (state.count >= MAX_LIVES) {
    if (state.count !== MAX_LIVES || state.since !== null) {
      state.count = MAX_LIVES;
      state.since = null;
      return true;
    }
    return false;
  }
  if (!Number.isFinite(state.since) || t < state.since) {
    state.since = t;
    return true;
  }
  const gained = Math.floor((t - state.since) / REGEN_MS);
  if (gained <= 0) return false;
  state.count = Math.min(MAX_LIVES, state.count + gained);
  state.since = state.count >= MAX_LIVES ? null : state.since + gained * REGEN_MS;
  return true;
}

function snapshot(state, t, saved) {
  const nextMs = state.count >= MAX_LIVES ? 0 : Math.max(1, state.since + REGEN_MS - t);
  return { count: state.count, nextMs, saved };
}

export function createLives(storage = defaultStorage(), now = () => Date.now()) {
  let state = { count: MAX_LIVES, since: null, seen: [] };
  let unsaved = false;

  const usable = () =>
    Boolean(storage && typeof storage.getItem === 'function' && typeof storage.setItem === 'function');

  const currentTime = () => {
    const t = Number(now());
    return Number.isFinite(t) ? t : Date.now();
  };

  function load(t) {
    if (!usable()) return { saved: false, needsSave: false };
    if (unsaved) return { saved: false, needsSave: true };
    let raw;
    try {
      raw = storage.getItem(KEY);
    } catch {
      return { saved: false, needsSave: false };
    }
    if (raw == null) {
      state = { count: MAX_LIVES, since: null, seen: [] };
      return { saved: true, needsSave: false };
    }
    try {
      const clean = sanitize(JSON.parse(raw), t);
      state = clean.state;
      return { saved: true, needsSave: clean.dirty };
    } catch {
      state = { count: MAX_LIVES, since: null, seen: [] };
      return { saved: true, needsSave: true };
    }
  }

  function save() {
    if (!usable()) return false;
    try {
      storage.setItem(KEY, JSON.stringify(state));
      unsaved = false;
      return true;
    } catch {
      unsaved = true;
      return false;
    }
  }

  function read() {
    const t = currentTime();
    let { saved, needsSave } = load(t);
    if (advance(state, t)) needsSave = true;
    if (needsSave) saved = save();
    return snapshot(state, t, saved);
  }

  function lose(attemptId) {
    const t = currentTime();
    let { saved, needsSave } = load(t);
    if (advance(state, t)) needsSave = true;

    const key = typeof attemptId === 'string' && attemptId.length > 0 ? attemptId : null;
    if (!key || !state.seen.includes(key)) {
      if (state.count > 0) {
        if (state.count === MAX_LIVES) state.since = t;
        state.count -= 1;
        needsSave = true;
      }
      if (key) {
        state.seen.push(key);
        if (state.seen.length > MAX_SEEN) state.seen = state.seen.slice(-MAX_SEEN);
        needsSave = true;
      }
    }

    if (needsSave) saved = save();
    return snapshot(state, t, saved);
  }

  function grant(amount = 1) {
    const add = Math.max(0, Math.floor(Number(amount) || 0));
    const t = currentTime();
    let { saved, needsSave } = load(t);
    if (advance(state, t)) needsSave = true;
    if (add > 0 && state.count < MAX_LIVES) {
      state.count = Math.min(MAX_LIVES, state.count + add);
      if (state.count >= MAX_LIVES) state.since = null;
      needsSave = true;
    }
    if (needsSave) saved = save();
    return snapshot(state, t, saved);
  }

  return { read, lose, grant };
}

export function createTimer(seconds) {
  let left = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  return {
    get remaining() {
      return left;
    },
    tick(dtSeconds) {
      if (Number.isFinite(dtSeconds) && dtSeconds > 0) {
        left = Math.max(0, left - dtSeconds);
      }
      return left <= 0;
    },
    add(extra) {
      if (Number.isFinite(extra) && extra > 0) left += extra;
    }
  };
}

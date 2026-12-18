// Progressive level-by-level micro-tutorial engine.
// Teaches core mechanics contextually without blocking popups:
// - Level 1: Tap exposed turret -> alternate colors for combo -> hit newly opened inner color
// - Level 2: Drag 3D structure to inspect all angles
// - Level 3: Combo Turbo & 2x speed control
// - Level 4 / 8: Tighter belt capacity (4 and 3 slots) strategy
// - Level 12 / 20 / 25: Interactive Hammer, Rocket, and Extra Time power onboarding

const KEY = 'voxel-rush.tutorial.v1';

function defaultStorage() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

export const LESSON_IDS = [
  'l1_first',
  'l1_combo',
  'l1_inner',
  'l2_rotate',
  'l3_speed',
  'l4_belt4',
  'l8_belt3',
  'l12_hammer',
  'l20_rocket',
  'l25_clock',
];

export function createTutorial(storage = defaultStorage()) {
  let done = new Set();
  let saved = true;

  function load() {
    if (!storage || typeof storage.getItem !== 'function') {
      saved = false;
      return;
    }
    try {
      const raw = JSON.parse(storage.getItem(KEY) || '[]');
      if (Array.isArray(raw)) {
        done = new Set(raw.filter((id) => LESSON_IDS.includes(id)));
      }
      saved = true;
    } catch {
      done = new Set();
      saved = false;
    }
  }

  function persist() {
    if (!storage || typeof storage.setItem !== 'function') {
      saved = false;
      return false;
    }
    try {
      storage.setItem(KEY, JSON.stringify([...done]));
      saved = true;
      return true;
    } catch {
      saved = false;
      return false;
    }
  }

  function isDone(id) {
    return done.has(id);
  }

  function complete(id) {
    if (!LESSON_IDS.includes(id) || done.has(id)) return false;
    done.add(id);
    persist();
    return true;
  }

  function findTurretIndex(reserve, predicate) {
    if (!Array.isArray(reserve)) return -1;
    for (let i = 0; i < reserve.length; i++) {
      const t = reserve[i];
      if (t && predicate(t)) return i;
    }
    return -1;
  }

  function activeGuide(ctx) {
    if (!ctx || ctx.seed || ctx.practice || ctx.status !== 'playing') return null;
    const {
      level,
      started,
      aim,
      exposed = new Set(),
      initialOuter = new Set(),
      lastColor = -1,
      reserve = [],
      usedPowers = new Set(),
      unlockedLevel = level + 1,
    } = ctx;

    // Level 1: 3-step interactive basics
    if (level === 0) {
      if (!done.has('l1_first') && !started) {
        const idx = findTurretIndex(reserve, (t) => exposed.has(t.color));
        return {
          id: 'l1_first',
          badge: '1/3',
          text: 'Parlayan açık topa dokun!',
          highlightTurretIndex: idx,
          highlightSelector: '',
          showDragCue: false,
        };
      }
      if (!done.has('l1_combo') && started) {
        const idx = findTurretIndex(
          reserve,
          (t) => exposed.has(t.color) && t.color !== lastColor
        );
        if (idx >= 0) {
          return {
            id: 'l1_combo',
            badge: '2/3',
            text: 'Farklı açık renk seç → TURBO!',
            highlightTurretIndex: idx,
            highlightSelector: '',
            showDragCue: false,
          };
        }
      }
      if (!done.has('l1_inner') && started) {
        const newlyOpened = [...exposed].find((c) => !initialOuter.has(c));
        if (newlyOpened !== undefined) {
          const idx = findTurretIndex(reserve, (t) => t.color === newlyOpened);
          if (idx >= 0) {
            return {
              id: 'l1_inner',
              badge: '3/3',
              text: 'Yeni iç renk açıldı, seçebilirsin!',
              highlightTurretIndex: idx,
              highlightSelector: '',
              showDragCue: false,
            };
          }
        }
      }
      return null;
    }

    // Level 2: Teach 3D drag-to-rotate
    if (level === 1 && !done.has('l2_rotate')) {
      return {
        id: 'l2_rotate',
        badge: 'ÇEVİR',
        text: 'Yapıyı sürükleyip arka yüzü gör.',
        highlightTurretIndex: -1,
        highlightSelector: '',
        showDragCue: true,
      };
    }

    // Level 3: Teach 2x speed toggle & turbo pacing
    if (level === 2 && !done.has('l3_speed')) {
      return {
        id: 'l3_speed',
        badge: 'HIZ',
        text: '1× düğmesiyle 2× hıza geçebilirsin.',
        highlightTurretIndex: -1,
        highlightSelector: '#speed',
        showDragCue: false,
      };
    }

    // Level 4: First 4-slot belt strategy tip
    if (level === 3 && !done.has('l4_belt4')) {
      const idx = findTurretIndex(reserve, (t) => exposed.has(t.color));
      return {
        id: 'l4_belt4',
        badge: '4 YUVA',
        text: 'Bant daraldı, açık renkleri seç.',
        highlightTurretIndex: !started ? idx : -1,
        highlightSelector: '',
        showDragCue: false,
      };
    }

    // Level 8: First 3-slot hard belt strategy tip
    if (level === 7 && !done.has('l8_belt3')) {
      const idx = findTurretIndex(reserve, (t) => exposed.has(t.color));
      return {
        id: 'l8_belt3',
        badge: '3 YUVA',
        text: 'Kapalı rengi erken koyma, bant dolar.',
        highlightTurretIndex: !started ? idx : -1,
        highlightSelector: '',
        showDragCue: false,
      };
    }

    // Level 12: Hammer interactive onboarding
    if (level === 11 && unlockedLevel >= 12 && !done.has('l12_hammer') && !usedPowers.has('hammer')) {
      return {
        id: 'l12_hammer',
        badge: 'ÇEKİÇ',
        text: aim === 'hammer' ? 'Açık bir bloğa dokun (24 blok).' : 'Alttaki Çekiç düğmesine dokun.',
        highlightTurretIndex: -1,
        highlightSelector: aim === 'hammer' ? '' : '#hammer',
        showDragCue: false,
        showTargetCue: aim === 'hammer',
      };
    }

    // Level 20: Rocket interactive onboarding
    if (level === 19 && unlockedLevel >= 20 && !done.has('l20_rocket') && !usedPowers.has('rocket')) {
      return {
        id: 'l20_rocket',
        badge: 'ROKET',
        text: aim === 'rocket' ? 'Yatay sıradaki bir bloğa dokun.' : 'Alttaki Roket düğmesine dokun.',
        highlightTurretIndex: -1,
        highlightSelector: aim === 'rocket' ? '' : '#rocket',
        showDragCue: false,
        showTargetCue: aim === 'rocket',
      };
    }

    // Level 25: Extra Time onboarding
    if (level === 24 && unlockedLevel >= 25 && !done.has('l25_clock') && !usedPowers.has('clock')) {
      return {
        id: 'l25_clock',
        badge: '+15 SN',
        text: 'Süre azalınca Ek Süre düğmesine dokun.',
        highlightTurretIndex: -1,
        highlightSelector: '#clock',
        showDragCue: false,
      };
    }

    return null;
  }

  function reset() {
    done.clear();
    persist();
  }

  load();

  return {
    activeGuide,
    complete,
    isDone,
    reset,
    get saved() {
      return saved;
    },
  };
}

import {
  hasExposedMatch,
  isActiveBlock,
} from './engine.js';

const HAMMER_COUNT = 24;
const ROCKET_COUNT = 58;

function drainSlots(slots, color, amount) {
  let remaining = amount;
  if (remaining <= 0) return 0;

  const indices = [];
  for (let i = 0; i < slots.length; i++) {
    const turret = slots[i];
    if (turret && turret.color === color && turret.ammo > 0) {
      indices.push(i);
    }
  }

  // Drain smallest-ammo turrets first (tie-break by slot index) so nearly-empty slots clear cleanly.
  indices.sort((a, b) => slots[a].ammo - slots[b].ammo || a - b);

  for (let k = 0; k < indices.length && remaining > 0; k++) {
    const i = indices[k];
    const turret = slots[i];
    const take = Math.min(turret.ammo, remaining);
    turret.ammo -= take;
    remaining -= take;
    if (turret.ammo <= 0) {
      slots[i] = null;
    }
  }

  return remaining;
}

function compareCandidates(a, b, tx, ty, tz, isRocket) {
  const adx = a.x - tx;
  const ady = a.y - ty;
  const adz = a.z - tz;
  const bdx = b.x - tx;
  const bdy = b.y - ty;
  const bdz = b.z - tz;

  if (isRocket) {
    const dyDiff = Math.abs(ady) - Math.abs(bdy);
    if (dyDiff !== 0) return dyDiff;

    const horizDiff = adx * adx + adz * adz - (bdx * bdx + bdz * bdz);
    if (horizDiff !== 0) return horizDiff;

    if (ady !== bdy) return ady - bdy;
  } else {
    const distDiff =
      adx * adx + ady * ady + adz * adz - (bdx * bdx + bdy * bdy + bdz * bdz);
    if (distDiff !== 0) return distDiff;

    const dyDiff = Math.abs(ady) - Math.abs(bdy);
    if (dyDiff !== 0) return dyDiff;
  }

  if (a.id !== b.id) return a.id < b.id ? -1 : 1;
  if (a.x !== b.x) return a.x - b.x;
  if (a.y !== b.y) return a.y - b.y;
  return a.z - b.z;
}

function isEligible(game, block) {
  if (!block || typeof block !== 'object') return false;
  return isActiveBlock(game, block);
}

export function strike(game, kind, target) {
  if (!game || typeof game !== 'object' || game.status !== 'playing') return [];
  if (kind !== 'hammer' && kind !== 'rocket') return [];
  if (!Array.isArray(game.blocks) || game.blocks.length === 0) return [];
  if (!Array.isArray(game.belt) || !Array.isArray(game.reserve)) return [];
  if (!target || typeof target !== 'object') return [];
  if (
    !Number.isFinite(target.x) ||
    !Number.isFinite(target.y) ||
    !Number.isFinite(target.z)
  ) {
    return [];
  }
  if (!game.blocks.includes(target)) return [];
  if (!isEligible(game, target)) return [];

  const isRocket = kind === 'rocket';
  const maxCount = isRocket ? ROCKET_COUNT : HAMMER_COUNT;

  const candidates = [];
  for (let i = 0; i < game.blocks.length; i++) {
    const b = game.blocks[i];
    if (b === target) continue;
    if (isEligible(game, b)) {
      candidates.push(b);
    }
  }

  const tx = target.x;
  const ty = target.y;
  const tz = target.z;
  candidates.sort((a, b) => compareCandidates(a, b, tx, ty, tz, isRocket));

  const take = Math.min(maxCount - 1, candidates.length);
  const removed = [target];
  const removedSet = new Set([target]);
  const removedByColor = new Map([[target.color, 1]]);

  for (let i = 0; i < take; i++) {
    const b = candidates[i];
    removed.push(b);
    removedSet.add(b);
    removedByColor.set(b.color, (removedByColor.get(b.color) || 0) + 1);
  }

  let write = 0;
  for (let i = 0; i < game.blocks.length; i++) {
    const b = game.blocks[i];
    if (!removedSet.has(b)) {
      game.blocks[write++] = b;
    }
  }
  game.blocks.length = write;

  for (const [color, count] of removedByColor) {
    const leftover = drainSlots(game.belt, color, count);
    if (leftover > 0) {
      drainSlots(game.reserve, color, leftover);
    }
  }

  if (game.blocks.length === 0) {
    game.status = 'won';
  } else if (
    game.belt.length > 0 &&
    game.belt.every((t) => t !== null) &&
    !hasExposedMatch(game)
  ) {
    game.status = 'lost';
  }

  return removed;
}

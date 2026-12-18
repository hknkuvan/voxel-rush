import test from 'node:test';
import assert from 'node:assert/strict';
import { createAnalytics } from './analytics.js';
import { createMeta, BASE_MODULES, CHEST_STEP, MAX_MODULE_TIER } from './meta.js';
import { createTournament, weekInfo, formatRemaining, LEAGUES } from './tournament.js';
import { createLives } from './lives.js';

function mockStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
  };
}

test('analytics tracks funnel, drop-off, difficulty feedback, calibration notes and JSON export', () => {
  const store = mockStorage();
  let t = 1_700_000_000_000;
  const a = createAnalytics(store, () => t);

  a.track('session_start', { unlockedLevel: 0 });
  a.track('level_start', { level: 0, daily: false });
  a.track('level_win', { level: 0, clearSec: 42, leftSec: 58, blocks: 644 });

  // Level 4 has repeated timeouts & hard ratings -> drop-off & high-severity recommendation
  for (let i = 0; i < 3; i++) {
    t += 60_000;
    a.track('level_start', { level: 4, daily: false });
    a.track('level_fail', { level: 4, reason: 'timeout', blocks: 480 });
    a.track('heart_lost', { level: 4, remaining: 4 - i });
  }
  a.recordFeedback({ level: 4, rating: 'hard', tags: ['timer'] });
  a.recordFeedback({ level: 4, rating: 'hard', tags: ['timer'] });

  const s = a.summary();
  assert.equal(s.sessions, 1);
  assert.equal(s.totalWins, 1);
  assert.equal(s.totalTimeouts, 3);
  assert.equal(s.totals.heartsLost, 3);
  assert.equal(s.dropoff.level, 4);
  assert.ok(s.recommendations.some((r) => r.level === 4 && r.severity === 'high'));

  const parsed = JSON.parse(a.exportReport({ build: 'test' }));
  assert.equal(parsed.app, 'Voxel Rush');
  assert.equal(parsed.summary.dropoff.level, 4);
  assert.equal(parsed.extra.build, 'test');

  // Persists across reloads
  const reloaded = createAnalytics(store, () => t);
  assert.equal(reloaded.summary().totalTimeouts, 3);
  assert.equal(reloaded.summary().feedbackCount, 2);
});

test('meta reward chests unlock every 3 wins and every 12 stars, award cubes/powers/hearts, and upgrade space base', () => {
  const store = mockStorage();
  const m = createMeta(store);

  assert.equal(m.openChest(), null);

  for (let i = 1; i <= CHEST_STEP; i++) {
    const r = m.recordWin({ blocks: 600, rating: 3, totalStars: i * 4 });
    assert.ok(r.cubesEarned > 0);
    if (i < CHEST_STEP) {
      assert.equal(r.unlockedVictoryChest, false);
    } else {
      assert.equal(r.unlockedVictoryChest, true);
      assert.equal(r.unlockedStarChest, true); // 12 stars reached
    }
  }

  // Should have 2 pending chests: 1 victory + 1 star
  assert.equal(m.read().pendingCount, 2);

  const first = m.openChest({ unlockedLevel: 4, livesCount: 3 });
  assert.equal(first.kind, 'victory');
  assert.ok(first.cubes >= 85);
  assert.ok(first.trophies > 0);
  assert.equal(first.powerKey, 'hammer');
  assert.equal(first.heartGranted, 1);
  assert.equal(m.read().bonusPowers.hammer, 1);

  assert.equal(m.spendBonusPower('hammer'), true);
  assert.equal(m.spendBonusPower('hammer'), false);

  const second = m.openChest({ unlockedLevel: 21, livesCount: 5 });
  assert.equal(second.kind, 'star');
  assert.equal(second.heartGranted, 0); // Already at max lives

  // Upgrade space base module
  const spireCost = BASE_MODULES[0].costs[0];
  m.addCubes(spireCost);
  const up = m.upgrade('spire');
  assert.equal(up.ok, true);
  assert.equal(up.tier, 1);
  assert.ok(up.trophyBonus > 0);
  assert.equal(m.read().base.spire, 1);

  // Max out spire
  m.addCubes(2000);
  for (let t = 2; t <= MAX_MODULE_TIER; t++) {
    assert.equal(m.upgrade('spire').ok, true);
  }
  assert.equal(m.upgrade('spire').reason, 'maxed');

  // Persists across reload
  const reloaded = createMeta(store);
  assert.equal(reloaded.read().base.spire, MAX_MODULE_TIER);
  assert.equal(reloaded.read().chestsOpened, 2);
});

test('weekly tournament ranks 20 players, promotes Top-3 on week rollover, and grants rewards', () => {
  const store = mockStorage();
  // Wednesday noon UTC
  let now = Date.UTC(2026, 11, 16, 12, 0, 0);
  const tr = createTournament(store, () => now);

  const initial = tr.read();
  assert.equal(initial.board.length, 20);
  assert.equal(initial.leagueIndex, 0);
  assert.ok(initial.remainingMs > 0);
  assert.ok(formatRemaining(initial.remainingMs).length > 0);

  // Award enough trophies to hit #1
  const gain = tr.award(500);
  assert.equal(gain.rank, 1);
  assert.ok(gain.movedUp > 0);
  assert.equal(tr.read().rank, 1);

  // Advance 8 days into next ISO week
  const prevWeek = weekInfo(now).key;
  now += 8 * 24 * 60 * 60 * 1000;
  assert.notEqual(weekInfo(now).key, prevWeek);

  const nextWeekState = tr.read();
  assert.equal(nextWeekState.leagueIndex, 1, 'Top-3 should promote to Gümüş Ligi');
  assert.equal(nextWeekState.league.name, LEAGUES[1].name);
  assert.equal(nextWeekState.score, 0, 'New week resets score');
  assert.ok(nextWeekState.pendingReward);
  assert.equal(nextWeekState.pendingReward.promoted, true);
  assert.equal(nextWeekState.pendingReward.chest, true);

  const claimed = tr.claimReward();
  assert.equal(claimed.rank, 1);
  assert.equal(tr.claimReward(), null);
});

test('lives.grant restores hearts up to 5 and clears cooldown when full', () => {
  const store = mockStorage();
  let t = 10_000;
  const lives = createLives(store, () => t);
  lives.lose('a1');
  lives.lose('a2');
  assert.equal(lives.read().count, 3);
  assert.equal(lives.grant(1).count, 4);
  const full = lives.grant(5);
  assert.equal(full.count, 5);
  assert.equal(full.nextMs, 0);
});

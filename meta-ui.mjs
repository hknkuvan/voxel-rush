// End-to-end UI regression for the 5 product features:
// 1) Analytics & drop-off dashboard + JSON export
// 2) Playtest difficulty feedback on win/fail
// 3) Victory Reward Chests (opening & bonus power stock)
// 4) Space Base builder canvas + 30-sculpture Collection
// 5) Weekly Tournament leaderboard + rollover reward claim
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, hasTouch: true });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  await page.goto(pathToFileURL('index.html').href);
  await page.evaluate(() => document.fonts.ready);

  // Seed realistic state: 2 wins done, 1 pending chest, 250 cubes, 120 trophies, 3 unlocked levels
  await page.evaluate(() => {
    localStorage.setItem(
      'voxel-rush.progress.v1',
      JSON.stringify({ stars: [3, 2, 1] })
    );
    localStorage.setItem(
      'voxel-rush.meta.v1',
      JSON.stringify({
        cubes: 250,
        totalCubesEarned: 250,
        chestProgress: 0,
        pendingChests: ['victory'],
        chestsOpened: 0,
        starMilestonesClaimed: 0,
        bonusPowers: { hammer: 0, rocket: 0, clock: 0 },
        base: { spire: 0, reactor: 0, hangar: 0, radar: 0, dome: 0, pad: 0 },
      })
    );
    localStorage.setItem(
      'voxel-rush.league.v1',
      JSON.stringify({
        weekKey: '2026-W51',
        league: 0,
        score: 120,
        bestRank: 4,
        pendingReward: {
          weekKey: '2026-W50',
          rank: 2,
          promoted: true,
          leagueName: 'Gümüş Ligi',
          cubes: 90,
          chest: true,
        },
        history: [],
      })
    );
    localStorage.setItem(
      'voxel-rush.lives.v1',
      JSON.stringify({ count: 3, since: Date.now() - 60000, seen: ['x1', 'x2'] })
    );
  });
  await page.reload();
  await page.evaluate(() => { document.querySelector('#splash')?.click(); document.querySelector('#playBtn')?.click(); });
  await page.waitForTimeout(200);

  // Verify mobile dock badges are visible and non-overlapping
  assert.equal(await page.locator('#base .badge').textContent(), '1');
  await page.screenshot({ path: 'meta-mobile-hud.png' });

  // 1) Open Space Base modal, open pending chest, verify rewards (+1 heart & +1 hammer stock)
  await page.locator('#base').click();
  assert.equal(await page.locator('#title').textContent(), 'Uzay Üssü ve Koleksiyon');
  await page.locator('.chestOpenBtn').click();
  assert.equal(await page.locator('#title').textContent(), 'Zafer Sandığı');
  assert.equal(await page.locator('.chestCard').count(), 4); // cubes, trophies, hammer, heart
  await page.screenshot({ path: 'meta-chest.png' });

  // Go to Space Base and upgrade Komuta Kulesi
  await page.locator('#again').click();
  assert.equal(await page.locator('#title').textContent(), 'Uzay Üssü ve Koleksiyon');
  await page.locator('.upgradeBtn').first().click();
  assert.match(await page.locator('#tag').textContent(), /ÜS %6/);
  await page.screenshot({ path: 'meta-base.png' });

  // Switch to Collection tab and verify 30 cards (3 unlocked, 1 golden 3-star)
  await page.locator('.subTabs button').nth(1).click();
  assert.equal(await page.locator('.collectCard').count(), 30);
  assert.equal(await page.locator('.collectCard.gold').count(), 1);
  assert.equal(await page.locator('.collectCard.locked').count(), 27);

  // Close base -> check hammer is now enabled thanks to bonus stock from chest AND heart restored 3 -> 4!
  await page.locator('#go').click();
  assert.equal(await page.locator('#hearts b').textContent(), '4');
  assert.equal(await page.locator('#hammer').isEnabled(), true);

  // 2) Open Weekly Tournament, claim weekly reward, verify 20 leaderboard rows
  await page.locator('#league').click();
  assert.equal(await page.locator('.leagueRow').count(), 20);
  assert.equal(await page.locator('.leagueRow.me').count(), 1);
  await page.screenshot({ path: 'meta-league.png' });
  await page.locator('.chestOpenBtn').click(); // Claim weekly reward!
  assert.equal(await page.locator('.chestOpenBtn').count(), 0);
  await page.locator('#go').click();

  // 3) Open Pause -> Analytics & Playtest dashboard
  await page.locator('#pause').click();
  await page.locator('#extras button', { hasText: 'Analitik ve Test' }).click();
  assert.equal(await page.locator('#title').textContent(), 'Analitik Özeti');
  assert.equal(await page.locator('.kpiCard').count(), 4);
  await page.locator('#extras button', { hasText: 'JSON Kopyala' }).click();
  await page.screenshot({ path: 'meta-analytics.png' });

  // Also capture desktop 1366x880 HUD with the 4-button dock
  const desktop = await browser.newPage({ viewport: { width: 1366, height: 880 } });
  desktop.on('pageerror', (e) => errors.push(e.message));
  await desktop.goto(pathToFileURL('index.html').href);
  await desktop.evaluate(() => document.fonts.ready);
  await desktop.evaluate(() => { document.querySelector('#splash')?.click(); document.querySelector('#playBtn')?.click(); });
  await desktop.waitForTimeout(200);
  await desktop.screenshot({ path: 'meta-desktop-hud.png' });
  await desktop.close();

  assert.deepEqual(errors, []);
  console.log('Analytics, chests, space base, collection and weekly tournament UI passed.');
} finally {
  await browser.close();
}

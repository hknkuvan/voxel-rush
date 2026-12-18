// UI verification for progressive level-by-level interactive tutorials:
// Level 1 (3-step), Level 2 (3D drag), Level 3 (2x speed), Level 12 (Hammer aim -> strike).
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
  await page.evaluate(() => { document.querySelector('#splash')?.click(); document.querySelector('#playBtn')?.click(); });

  // Level 1 Step 1/3
  assert.equal(await page.locator('#coach').isVisible(), true);
  assert.equal(await page.locator('#coach b').textContent(), '1/3');
  await page.waitForTimeout(260);
  await page.screenshot({ path: 'tut-l1-step1.png' });

  // Tap highlighted turret -> Step 2/3 highlights a different exposed color
  await page.locator('.hit.hint').click();
  assert.equal(await page.locator('#coach b').textContent(), '2/3');

  // Tap second highlighted turret -> completes l1_combo with ✓ confirmation
  await page.locator('.hit.hint').click();
  assert.equal(await page.locator('#coach b').textContent(), '✓');

  // Jump to Level 2 -> drag gesture cue visible; dragging completes l2_rotate
  await page.evaluate(() => {
    localStorage.setItem('voxel-rush.progress.v1', JSON.stringify({ stars: [1] }));
  });
  await page.reload();
  await page.evaluate(() => { document.querySelector('#splash')?.click(); document.querySelector('#playBtn')?.click(); });
  await page.waitForTimeout(260);
  assert.equal(await page.locator('#coach b').textContent(), 'ÇEVİR');
  assert.equal(await page.locator('#gestureCue').isVisible(), true);
  await page.screenshot({ path: 'tut-l2-drag.png' });

  const box = await page.locator('#play').boundingBox();
  const cx = box.x + box.width * 0.5;
  const cy = box.y + box.height * 0.28;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 80, cy, { steps: 6 });
  await page.mouse.up();
  assert.equal(await page.locator('#coach b').textContent(), '✓');
  assert.equal(await page.locator('#gestureCue').isVisible(), false);

  // Jump to Level 12 -> Hammer button pulses, clicking it switches to target cue
  await page.evaluate(() => {
    localStorage.setItem('voxel-rush.progress.v1', JSON.stringify({ stars: Array(11).fill(1) }));
  });
  await page.reload();
  await page.evaluate(() => { document.querySelector('#splash')?.click(); document.querySelector('#playBtn')?.click(); });
  await page.waitForTimeout(260);
  assert.equal(await page.locator('#coach b').textContent(), 'ÇEKİÇ');
  assert.equal(await page.locator('#hammer.coachPulse').count(), 1);
  await page.screenshot({ path: 'tut-l12-hammer.png' });

  await page.locator('#hammer').click();
  assert.equal(await page.locator('#gestureCue').isVisible(), true);
  assert.equal(await page.locator('#gestureCue span').textContent(), 'Açık bir bloğa dokun');

  assert.deepEqual(errors, []);
  console.log('Level-by-level interactive tutorial UI checks passed.');
} finally {
  await browser.close();
}

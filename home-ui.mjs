// End-to-end UI & safe-area verification for Splash, Peak Games-style Home Lobby,
// and iPhone 12 / iPhone 15 Pro / iPhone SE notch & home-bar scaling.
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const DEVICES = [
  { name: 'iPhone12', width: 390, height: 844, safe: { top: 47, bottom: 34, left: 0, right: 0 } },
  { name: 'iPhone15Pro', width: 393, height: 852, safe: { top: 59, bottom: 34, left: 0, right: 0 } },
  { name: 'iPhoneSE', width: 375, height: 667, safe: { top: 20, bottom: 0, left: 0, right: 0 } },
];

const browser = await chromium.launch();
try {
  const errors = [];

  for (const d of DEVICES) {
    const page = await browser.newPage({ viewport: { width: d.width, height: d.height }, hasTouch: true });
    page.on('pageerror', (e) => errors.push(`${d.name}: ${e.message}`));
    await page.addInitScript((safe) => { window.__SAFE_AREA__ = safe; }, d.safe);

    await page.goto(pathToFileURL('index.html').href);
    await page.evaluate(() => document.fonts.ready);

    // 1) Splash screen is visible on launch
    assert.equal(await page.locator('#splash').isVisible(), true, `${d.name}: splash must show on launch`);
    if (d.name === 'iPhone12') {
      await page.waitForTimeout(180);
      await page.screenshot({ path: 'ui-iphone12-splash.png' });
    }

    // Wait for splash to finish -> Home Lobby appears
    await page.locator('#splash').waitFor({ state: 'hidden', timeout: 3000 });
    assert.equal(await page.locator('#home').isVisible(), true, `${d.name}: home lobby must appear after splash`);
    await page.waitForTimeout(120);

    // 2) Verify Home Lobby respects top notch & bottom home indicator strictly
    const homeTop = await page.locator('.homeTop').boundingBox();
    const homeNav = await page.locator('.homeNav').boundingBox();
    assert.ok(homeTop.y >= d.safe.top - 1, `${d.name}: homeTop.y (${homeTop.y}) clipped by notch (${d.safe.top})`);
    assert.ok(
      homeNav.y + homeNav.height <= d.height - d.safe.bottom + 1,
      `${d.name}: homeNav bottom (${homeNav.y + homeNav.height}) clipped by home bar (${d.height - d.safe.bottom})`
    );

    if (d.name === 'iPhone12') {
      await page.screenshot({ path: 'ui-iphone12-home.png' });
    }

    // 3) Verify Home Lobby opens Space Base & returns cleanly
    await page.locator('#navBase').click();
    assert.equal(await page.locator('#overlay').isVisible(), true);
    await page.locator('#go').click();
    assert.equal(await page.locator('#home').isVisible(), true);

    // 4) Tap OYNA -> enter gameplay & verify EVERY top/bottom HUD control clears the notch and home bar!
    await page.locator('#playBtn').click();
    assert.equal(await page.locator('#home').isVisible(), false);
    await page.waitForTimeout(150);

    for (const sel of ['#level', '#map', '#daily', '#speed', '#pause', '#hearts', '#timer']) {
      const box = await page.locator(sel).boundingBox();
      assert.ok(
        box && box.y >= d.safe.top - 1,
        `${d.name}: ${sel} top (${box?.y}) clipped behind notch (${d.safe.top})`
      );
    }
    const powersBox = await page.locator('#powers').boundingBox();
    assert.ok(
      powersBox && powersBox.y + powersBox.height <= d.height - d.safe.bottom + 1,
      `${d.name}: #powers bottom (${powersBox?.y + powersBox?.height}) clipped by home indicator (${d.height - d.safe.bottom})`
    );

    if (d.name === 'iPhone12') {
      await page.screenshot({ path: 'ui-iphone12-game.png' });
    }

    // 5) Pause -> Ana Menü returns cleanly to Home Lobby
    await page.locator('#pause').click();
    await page.locator('#extras button', { hasText: 'Ana Menü' }).click();
    assert.equal(await page.locator('#home').isVisible(), true);

    await page.close();
  }

  // Also capture Desktop Home Lobby
  const desk = await browser.newPage({ viewport: { width: 1366, height: 880 } });
  desk.on('pageerror', (e) => errors.push(`Desktop: ${e.message}`));
  await desk.goto(pathToFileURL('index.html').href);
  await desk.evaluate(() => document.fonts.ready);
  await desk.locator('#splash').waitFor({ state: 'hidden', timeout: 3000 });
  await desk.waitForTimeout(150);
  await desk.screenshot({ path: 'ui-desktop-home.png' });
  await desk.close();

  assert.deepEqual(errors, []);
  console.log('Splash, Home Lobby, and iPhone 12 / 15 Pro / SE safe-area scaling passed.');
} finally {
  await browser.close();
}

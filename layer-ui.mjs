// Black-box regression for Level 1 (Heart):
// 1) Before any outer block breaks, a hidden green turret fires 0 shots & earns 0 score/combo.
// 2) Once yellow opens a gap revealing green blocks, green immediately shoots & breaks them.
import { chromium } from 'playwright';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    let frame, now = 0;
    Object.defineProperty(performance, 'now', { value: () => now });
    window.requestAnimationFrame = (f) => { frame = f; return 1; };
    const fill = CanvasRenderingContext2D.prototype.fillText;
    let belt = false;
    window.labels = [];
    CanvasRenderingContext2D.prototype.fillText = function (text, ...args) {
      if (this.canvas.id === 'play') {
        if (text === 'BANT') belt = true;
        if (belt && /^\d+$/.test(text)) window.labels.push(Number(text));
      }
      return fill.call(this, text, ...args);
    };
    window.frames = (n) => {
      for (let i = 0; i < n; i++) { window.labels = []; belt = false; frame(now += 50); }
      return {
        score: parseInt(document.querySelector('#track span').textContent),
        ammo: window.labels.slice(-2),
        turbo: document.querySelector('#game').classList.contains('turbo'),
      };
    };
  });
  await page.goto(pathToFileURL('index.html').href);
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => { document.querySelector('#splash')?.click(); document.querySelector('#playBtn')?.click(); });

  // 1) Green alone at start must fire 0 shots and keep full ammo (29)
  const alone = await page.evaluate(() => {
    window.frames(1);
    document.querySelector('[aria-label^="Yeşil top"]').click();
    return window.frames(40); // 2.0s
  });
  assert.equal(alone.score, 0, 'Hidden green alone must not score when completely covered');
  assert.equal(alone.ammo.at(-1), 29, 'Hidden green alone must not lose ammo when covered');
  assert.equal(alone.turbo, false);

  // 2) Now send yellow to open a hole -> green MUST start shooting the newly opened green blocks!
  const opened = await page.evaluate(() => {
    document.querySelector('[aria-label^="Sarı top"]').click();
    return window.frames(80); // 4.0s
  });
  console.log('After yellow opens gap:', opened);
  assert.ok(opened.score > 10);
  assert.ok(opened.ammo[0] < 29, 'Green turret must break green blocks once yellow opens a spot');

  // 3) Hidden green still must NOT complete a combo at start before any green is exposed
  await page.reload();
  await page.evaluate(() => { document.querySelector('#splash')?.click(); document.querySelector('#playBtn')?.click(); });
  const chain = await page.evaluate(() => {
    window.frames(1);
    const tap = (color) => document.querySelector('[aria-label^="' + color + ' top"]').click();
    tap('Sarı'); tap('Pembe'); tap('Yeşil');
    return window.frames(2);
  });
  assert.equal(chain.turbo, false, 'Covered green must not trigger combo turbo');
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}

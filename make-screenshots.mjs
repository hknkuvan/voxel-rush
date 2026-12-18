// Generates Apple App Store Connect compliant marketing screenshots (24-bit RGB PNG, no alpha!)
// Sizes:
//   - appstore-screenshots/iphone-6.7-1290x2796/  (6.7" / 6.9" slot)
//   - appstore-screenshots/iphone-6.5-1284x2778/  (6.5" slot)
//   - appstore-screenshots/ipad-13-2048x2732/     (13" iPad slot)
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const SLIDES = [
  {
    file: '01-home.jpg',
    kicker: '3B VOKSEL BULMACA',
    title: 'DÖNDÜR, NİŞAN AL, KIR!',
    accent: '#4be9ff',
    bgTop: '#1f3aa8',
    bgBot: '#090e30',
  },
  {
    file: '02-gameplay.jpg',
    kicker: 'KATMANLARI KEŞFET',
    title: 'RENKLERİ EŞLEŞTİR, TURBO AÇ!',
    accent: '#ffe047',
    bgTop: '#2e2b99',
    bgBot: '#0b0e32',
  },
  {
    file: '03-powers.jpg',
    kicker: '30 EŞSİZ 3B ŞEKİL',
    title: 'ÇEKİÇ, ROKET VE EK SÜRE!',
    accent: '#ff4f8b',
    bgTop: '#4c1e8a',
    bgBot: '#0b0d30',
  },
  {
    file: '04-space-base.jpg',
    kicker: 'KOLEKSİYON VE İNŞA',
    title: 'KENDİ UZAY ÜSSÜNÜ KUR!',
    accent: '#6df553',
    bgTop: '#144c8f',
    bgBot: '#081030',
  },
  {
    file: '05-league.jpg',
    kicker: 'HAFTALIK TURNUVA',
    title: 'LİGDE YARIŞ, ÖDÜLÜ KAP!',
    accent: '#ffb536',
    bgTop: '#6b2c1a',
    bgBot: '#0e0c2e',
  },
];

const TARGETS = [
  { dir: 'appstore-screenshots/iphone-6.7-1290x2796', w: 1290, h: 2796, isPad: false },
  { dir: 'appstore-screenshots/iphone-6.5-1284x2778', w: 1284, h: 2778, isPad: false },
  { dir: 'appstore-screenshots/ipad-13-2048x2732', w: 2048, h: 2732, isPad: true },
];

async function captureRawSlides(browser, isPad) {
  const vw = isPad ? 680 : 390;
  const vh = isPad ? 906 : 844;
  const safe = isPad
    ? { top: 20, bottom: 18, left: 0, right: 0 }
    : { top: 24, bottom: 18, left: 0, right: 0 };

  const page = await browser.newPage({
    viewport: { width: vw, height: vh },
    deviceScaleFactor: isPad ? 2 : 3,
    hasTouch: true,
  });
  await page.addInitScript((s) => { window.__SAFE_AREA__ = s; }, safe);
  await page.goto(pathToFileURL('index.html').href);
  await page.evaluate(() => document.fonts.ready);

  const captures = [];

  // Seed rich mid-campaign profile for awesome Home Lobby shot
  await page.evaluate(() => {
    localStorage.setItem('voxel-rush.progress.v1', JSON.stringify({ stars: [3, 3, 2, 3, 2] }));
    localStorage.setItem('voxel-rush.meta.v1', JSON.stringify({
      cubes: 420,
      totalCubesEarned: 980,
      chestProgress: 2,
      pendingChests: ['victory'],
      chestsOpened: 2,
      starMilestonesClaimed: 1,
      bonusPowers: { hammer: 1, rocket: 0, clock: 0 },
      base: { spire: 2, reactor: 2, hangar: 1, radar: 2, dome: 2, pad: 2 },
    }));
    localStorage.setItem('voxel-rush.league.v1', JSON.stringify({
      weekKey: '2026-W51',
      league: 2,
      score: 485,
      bestRank: 1,
      pendingReward: null,
      history: [],
    }));
    localStorage.setItem('voxel-rush.tutorial.v1', JSON.stringify([
      'l1_first', 'l1_combo', 'l1_inner', 'l2_rotate', 'l3_speed', 'l4_belt4', 'l8_belt3', 'l12_hammer',
    ]));
  });
  await page.reload();
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => document.querySelector('#splash')?.click());
  await page.waitForTimeout(350);

  // Slide 1: Peak Games Home Lobby (Level 6 Mantar or reset to Level 1 Heart? Let's show iconic Level 1 Heart with rich stats!)
  await page.evaluate(() => {
    localStorage.setItem('voxel-rush.progress.v1', JSON.stringify({ stars: [] }));
  });
  await page.reload();
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => document.querySelector('#splash')?.click());
  await page.waitForTimeout(380);
  captures.push(await page.screenshot({ type: 'png' }));

  // Slide 2: Live Gameplay Action (Level 1 Heart mid-firing with glowing lasers & inner colors revealing!)
  await page.locator('#playBtn').click();
  await page.waitForTimeout(160);
  await page.locator('[aria-label^="Sarı top"]').first().click();
  await page.locator('[aria-label^="Pembe top"]').first().click();
  await page.locator('[aria-label^="Turkuaz top"]').first().click();
  await page.waitForTimeout(2100);
  captures.push(await page.screenshot({ type: 'png' }));

  // Slide 3: Level 12 Cat + Hammer unlocked & glowing action
  await page.evaluate(() => {
    localStorage.setItem('voxel-rush.progress.v1', JSON.stringify({ stars: Array(11).fill(3) }));
    localStorage.setItem('voxel-rush.tutorial.v1', JSON.stringify([
      'l1_first', 'l1_combo', 'l1_inner', 'l2_rotate', 'l3_speed', 'l4_belt4', 'l8_belt3',
    ]));
  });
  await page.reload();
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => { document.querySelector('#splash')?.click(); document.querySelector('#playBtn')?.click(); });
  await page.waitForTimeout(260);
  await page.locator('[aria-label^="Sarı top"]').first().click();
  await page.locator('[aria-label^="Pembe top"]').first().click();
  await page.waitForTimeout(1300);
  captures.push(await page.screenshot({ type: 'png' }));

  // Slide 4: Space Base built out with rocket, dome, reactor, spire!
  await page.evaluate(() => {
    localStorage.setItem('voxel-rush.meta.v1', JSON.stringify({
      cubes: 640,
      totalCubesEarned: 2100,
      chestProgress: 2,
      pendingChests: ['star'],
      chestsOpened: 4,
      starMilestonesClaimed: 2,
      bonusPowers: { hammer: 1, rocket: 1, clock: 0 },
      base: { spire: 3, reactor: 3, hangar: 2, radar: 2, dome: 3, pad: 3 },
    }));
  });
  await page.reload();
  await page.evaluate(() => document.fonts.ready);
  await page.evaluate(() => document.querySelector('#splash')?.click());
  await page.waitForTimeout(320);
  await page.locator('#navBase').click();
  await page.waitForTimeout(240);
  captures.push(await page.screenshot({ type: 'png' }));

  // Slide 5: Weekly Tournament Altın Ligi #1!
  await page.locator('#go').click();
  await page.waitForTimeout(120);
  await page.locator('#navLeague').click();
  await page.waitForTimeout(240);
  captures.push(await page.screenshot({ type: 'png' }));

  await page.close();
  return captures;
}

async function composeMarketingCard(page, rawPngBuf, slide, target) {
  const dataUrl = 'data:image/png;base64,' + rawPngBuf.toString('base64');
  const b64 = await page.evaluate(async ({ dataUrl, slide, w, h, isPad }) => {
    const img = new Image();
    img.src = dataUrl;
    await img.decode();

    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const c = canvas.getContext('2d');

    // Rich vertical space gradient
    const bg = c.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, slide.bgTop);
    bg.addColorStop(0.55, '#121c56');
    bg.addColorStop(1, slide.bgBot);
    c.fillStyle = bg;
    c.fillRect(0, 0, w, h);

    // Accent spotlight behind headline & device
    const glow = c.createRadialGradient(w * 0.5, h * 0.16, w * 0.05, w * 0.5, h * 0.25, w * 0.72);
    glow.addColorStop(0, slide.accent + '44');
    glow.addColorStop(1, slide.accent + '00');
    c.fillStyle = glow;
    c.fillRect(0, 0, w, h);

    // Crisp background stars
    c.fillStyle = '#ffffffaa';
    for (let i = 0; i < 42; i++) {
      const sx = ((i * 251 + 73) % 997) / 997 * w;
      const sy = ((i * 389 + 41) % 991) / 991 * h * 0.45;
      const sr = (i % 3 === 0 ? 3.5 : 2) * (w / 1290);
      c.beginPath();
      c.arc(sx, sy, sr, 0, Math.PI * 2);
      c.fill();
    }

    // Kicker pill badge
    const scale = w / 1290;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    const kickerSize = Math.round((isPad ? 38 : 34) * scale);
    c.font = `900 ${kickerSize}px "Nunito Variable", sans-serif`;
    const kw = c.measureText(slide.kicker).width + 64 * scale;
    const kh = 62 * scale;
    const ky = (isPad ? 115 : 138) * scale;
    c.beginPath();
    c.roundRect((w - kw) / 2, ky - kh / 2, kw, kh, kh / 2);
    c.fillStyle = '#0a123ccc';
    c.fill();
    c.lineWidth = 4 * scale;
    c.strokeStyle = slide.accent;
    c.stroke();
    c.fillStyle = slide.accent;
    c.fillText(slide.kicker, w / 2, ky + 2 * scale);

    // Bold marketing title (1 or 2 lines if needed)
    const titleSize = Math.round((isPad ? 76 : 74) * scale);
    c.font = `800 ${titleSize}px "Baloo 2", "Nunito Variable", sans-serif`;
    const maxTextW = w * 0.88;
    const words = slide.title.split(' ');
    const lines = [];
    let cur = '';
    for (const word of words) {
      const test = cur ? cur + ' ' + word : word;
      if (c.measureText(test).width > maxTextW && cur) {
        lines.push(cur);
        cur = word;
      } else {
        cur = test;
      }
    }
    if (cur) lines.push(cur);

    const lineH = titleSize * 1.06;
    const titleStartY = ky + (isPad ? 105 : 112) * scale;
    c.lineJoin = 'round';
    for (let i = 0; i < lines.length; i++) {
      const ty = titleStartY + i * lineH;
      c.lineWidth = 14 * scale;
      c.strokeStyle = '#080e32';
      c.strokeText(lines[i], w / 2, ty + 6 * scale);
      c.strokeText(lines[i], w / 2, ty);
      c.fillStyle = '#ffffff';
      c.fillText(lines[i], w / 2, ty);
    }

    // Framed device showcase
    const topSafe = titleStartY + lines.length * lineH + (isPad ? 38 : 42) * scale;
    const botPad = (isPad ? 62 : 76) * scale;
    const availH = h - topSafe - botPad;
    const availW = w * (isPad ? 0.78 : 0.80);
    const imgRatio = img.width / img.height;
    let drawW = availW;
    let drawH = drawW / imgRatio;
    if (drawH > availH) {
      drawH = availH;
      drawW = drawH * imgRatio;
    }
    const dx = (w - drawW) / 2;
    const dy = topSafe + (availH - drawH) / 2;
    const bezel = Math.round((isPad ? 22 : 24) * scale);
    const radius = Math.round((isPad ? 48 : 88) * scale);

    // Outer device drop shadow + metallic frame
    c.save();
    c.shadowColor = '#03061acc';
    c.shadowBlur = 54 * scale;
    c.shadowOffsetY = 24 * scale;
    c.beginPath();
    c.roundRect(dx - bezel, dy - bezel, drawW + bezel * 2, drawH + bezel * 2, radius + bezel * 0.6);
    const rim = c.createLinearGradient(dx - bezel, dy - bezel, dx + drawW + bezel, dy + drawH + bezel);
    rim.addColorStop(0, '#8ba8ff');
    rim.addColorStop(0.5, '#2a3d80');
    rim.addColorStop(1, '#5874d4');
    c.fillStyle = rim;
    c.fill();
    c.restore();

    // Inner dark glass bezel
    c.beginPath();
    c.roundRect(dx - bezel * 0.72, dy - bezel * 0.72, drawW + bezel * 1.44, drawH + bezel * 1.44, radius + bezel * 0.35);
    c.fillStyle = '#070b22';
    c.fill();

    // Clipped game screen
    c.save();
    c.beginPath();
    c.roundRect(dx, dy, drawW, drawH, radius);
    c.clip();
    c.drawImage(img, dx, dy, drawW, drawH);
    c.restore();

    // Subtle Dynamic Island pill on iPhone frames (non-overlapping top safe space)
    if (!isPad) {
      const pillW = drawW * 0.27;
      const pillH = drawH * 0.025;
      c.beginPath();
      c.roundRect(dx + (drawW - pillW) / 2, dy + drawH * 0.011, pillW, pillH, pillH / 2);
      c.fillStyle = '#050712';
      c.fill();
    }

    return canvas.toDataURL('image/jpeg', 0.96).split(',')[1];
  }, { dataUrl, slide, w: target.w, h: target.h, isPad: target.isPad });

  return Buffer.from(b64, 'base64');
}

const browser = await chromium.launch();
try {
  // Load fonts on a compositor page reusing index.html's embedded Baloo 2 & Nunito Variable!
  const compPage = await browser.newPage({ viewport: { width: 1400, height: 1400 } });
  await compPage.goto(pathToFileURL('index.html').href);
  await compPage.evaluate(() => document.fonts.ready);

  const phoneRaw = await captureRawSlides(browser, false);
  const padRaw = await captureRawSlides(browser, true);

  for (const target of TARGETS) {
    mkdirSync(target.dir, { recursive: true });
    const sourceSet = target.isPad ? padRaw : phoneRaw;
    for (let i = 0; i < SLIDES.length; i++) {
      const png = await composeMarketingCard(compPage, sourceSet[i], SLIDES[i], target);
      const outPath = `${target.dir}/${SLIDES[i].file}`;
      writeFileSync(outPath, png);
      console.log('Saved', outPath, `${target.w}x${target.h}`, `${Math.round(png.length / 1024)}KB`);
    }
  }
} finally {
  await browser.close();
}

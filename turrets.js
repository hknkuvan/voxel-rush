const PALETTES = [
  // 0: Hot pink (#ff387c)
  {
    base: '#ff387c',
    light: '#ff96bd',
    mid: '#f01a67',
    deep: '#b80c4c',
    rim: '#ff6ea3',
    bore: '#5e0628',
  },
  // 1: Golden yellow (#ffbf24)
  {
    base: '#ffbf24',
    light: '#fff19e',
    mid: '#f5a108',
    deep: '#c76400',
    rim: '#ffda6b',
    bore: '#6b3300',
  },
  // 2: Turquoise (#12d8ef)
  {
    base: '#12d8ef',
    light: '#a3faff',
    mid: '#06b8d6',
    deep: '#007ca3',
    rim: '#6cedff',
    bore: '#00425c',
  },
  // 3: Purple (#a963ff)
  {
    base: '#a963ff',
    light: '#e1c2ff',
    mid: '#8c3df5',
    deep: '#5b1cc2',
    rim: '#c996ff',
    bore: '#310b6e',
  },
  // 4: Green (#74e735)
  {
    base: '#74e735',
    light: '#ccff8f',
    mid: '#50c916',
    deep: '#278f0e',
    rim: '#a0f564',
    bore: '#134d07',
  },
];

const OUTLINE = '#161b3a';

function roundedRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawTread(ctx, side, s, ol) {
  const tw = 0.18 * s;
  const th = 0.405 * s;
  const tx = side < 0 ? -0.438 * s : 0.438 * s - tw;
  const ty = 0.015 * s;
  const tr = 0.052 * s;

  // Outer dark navy contour
  roundedRectPath(ctx, tx, ty, tw, th, tr);
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = ol * 2;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Rubber tread base gradient
  const grad = ctx.createLinearGradient(0, ty, 0, ty + th);
  grad.addColorStop(0, '#46528a');
  grad.addColorStop(0.24, '#2f3968');
  grad.addColorStop(0.75, '#21284f');
  grad.addColorStop(1, '#151a38');
  ctx.fillStyle = grad;
  ctx.fill();

  // Crisp rubber tread lugs clipped inside tread
  ctx.save();
  ctx.clip();

  // Top curved rubber rim light
  ctx.fillStyle = 'rgba(150, 172, 240, 0.42)';
  ctx.fillRect(tx, ty, tw, 0.042 * s);

  // Horizontal tread grooves & raised ribs
  const ribYs = [0.105, 0.21, 0.315];
  for (let i = 0; i < ribYs.length; i++) {
    const ry = ribYs[i] * s;
    ctx.fillStyle = '#121630';
    ctx.fillRect(tx, ry, tw, 0.032 * s);
    ctx.fillStyle = 'rgba(132, 152, 224, 0.42)';
    ctx.fillRect(tx, ry + 0.032 * s, tw, 0.022 * s);
  }

  ctx.restore();
}

function drawBarrel(ctx, p, s, ol) {
  const neckW = 0.215 * s;
  const neckX = -neckW * 0.5;
  const neckY = -0.365 * s;
  const neckH = 0.21 * s;

  const muzzleW = 0.295 * s;
  const muzzleX = -muzzleW * 0.5;
  const muzzleY = -0.458 * s;
  const muzzleH = 0.118 * s;
  const muzzleR = 0.044 * s;

  // 1. Thick dark navy outer silhouette for barrel tube + muzzle collar
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = ol * 2;
  ctx.lineJoin = 'round';

  roundedRectPath(ctx, neckX, neckY, neckW, neckH, 0.025 * s);
  ctx.stroke();

  roundedRectPath(ctx, muzzleX, muzzleY, muzzleW, muzzleH, muzzleR);
  ctx.stroke();

  // 2. Cylindrical barrel tube fill
  roundedRectPath(ctx, neckX, neckY, neckW, neckH, 0.025 * s);
  const neckGrad = ctx.createLinearGradient(neckX, 0, neckX + neckW, 0);
  neckGrad.addColorStop(0, p.mid);
  neckGrad.addColorStop(0.25, p.light);
  neckGrad.addColorStop(0.52, p.base);
  neckGrad.addColorStop(0.84, p.deep);
  neckGrad.addColorStop(1, p.mid);
  ctx.fillStyle = neckGrad;
  ctx.fill();

  // Barrel tube shading + highlight
  ctx.save();
  ctx.clip();

  // Glossy left cylindrical streak on tube
  ctx.fillStyle = 'rgba(255, 255, 255, 0.52)';
  ctx.fillRect(-0.068 * s, muzzleY + muzzleH, 0.034 * s, 0.145 * s);

  // Cast shadow right underneath muzzle lip
  ctx.fillStyle = 'rgba(22, 27, 58, 0.34)';
  ctx.fillRect(neckX, muzzleY + muzzleH - 0.004 * s, neckW, 0.046 * s);

  ctx.restore();

  // 3. Muzzle collar crisp dark navy separation rim
  roundedRectPath(ctx, muzzleX, muzzleY, muzzleW, muzzleH, muzzleR);
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = ol * 1.1;
  ctx.stroke();

  // Cylindrical muzzle collar fill
  const muzGrad = ctx.createLinearGradient(muzzleX, 0, muzzleX + muzzleW, 0);
  muzGrad.addColorStop(0, p.mid);
  muzGrad.addColorStop(0.24, p.light);
  muzGrad.addColorStop(0.5, p.base);
  muzGrad.addColorStop(0.84, p.deep);
  muzGrad.addColorStop(1, p.mid);
  ctx.fillStyle = muzGrad;
  ctx.fill();

  // Muzzle 3D bevels + specular + top bore opening
  ctx.save();
  ctx.clip();

  // Vertical lip bevel shading on muzzle ring
  const muzVGrad = ctx.createLinearGradient(0, muzzleY, 0, muzzleY + muzzleH);
  muzVGrad.addColorStop(0, 'rgba(255, 255, 255, 0.3)');
  muzVGrad.addColorStop(0.32, 'rgba(255, 255, 255, 0)');
  muzVGrad.addColorStop(0.7, 'rgba(0, 0, 0, 0)');
  muzVGrad.addColorStop(1, 'rgba(22, 27, 58, 0.34)');
  ctx.fillStyle = muzVGrad;
  ctx.fillRect(muzzleX, muzzleY, muzzleW, muzzleH);

  // Subtle recessed dark muzzle bore at top edge
  ctx.beginPath();
  ctx.ellipse(0, muzzleY + 0.02 * s, 0.086 * s, 0.022 * s, 0, 0, Math.PI * 2);
  ctx.fillStyle = p.bore;
  ctx.fill();

  // Crisp glossy specular streak on left cylinder face of muzzle
  roundedRectPath(
    ctx,
    -0.095 * s,
    muzzleY + 0.032 * s,
    0.042 * s,
    0.062 * s,
    0.02 * s,
  );
  ctx.fillStyle = 'rgba(255, 255, 255, 0.82)';
  ctx.fill();

  ctx.restore();
}

function drawBody(ctx, p, s, ol) {
  const bw = 0.72 * s;
  const bh = 0.625 * s;
  const bx = -bw * 0.5;
  const by = -0.195 * s;
  const br = 0.165 * s;

  // 1. Thick dark navy outer contour
  roundedRectPath(ctx, bx, by, bw, bh, br);
  ctx.strokeStyle = OUTLINE;
  ctx.lineWidth = ol * 2;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // 2. Lower 3D extruded bevel base
  const baseGrad = ctx.createLinearGradient(0, by, 0, by + bh);
  baseGrad.addColorStop(0, p.base);
  baseGrad.addColorStop(0.54, p.mid);
  baseGrad.addColorStop(0.88, p.deep);
  baseGrad.addColorStop(1, p.deep);
  ctx.fillStyle = baseGrad;
  ctx.fill();

  // Clip all interior 3D bevels and highlights inside body
  ctx.save();
  ctx.clip();

  // Subtle bottom bounce light along lower 3D bevel edge
  roundedRectPath(
    ctx,
    bx + 0.045 * s,
    by + bh - 0.062 * s,
    bw - 0.09 * s,
    0.046 * s,
    0.023 * s,
  );
  ctx.fillStyle = p.rim;
  ctx.globalAlpha = 0.34;
  ctx.fill();
  ctx.globalAlpha = 1;

  // 3. Raised glossy domed top face (vertical midpoint sits at y = +0.082 * s)
  const insetX = 0.028 * s;
  const insetTop = 0.02 * s;
  const insetBot = 0.09 * s;
  const fx = bx + insetX;
  const fy = by + insetTop;
  const fw = bw - insetX * 2;
  const fh = bh - insetTop - insetBot;
  const fr = br - 0.02 * s;

  // Soft bevel step shadow under raised face
  roundedRectPath(ctx, fx, fy + 0.022 * s, fw, fh, fr);
  ctx.fillStyle = 'rgba(22, 27, 58, 0.17)';
  ctx.fill();

  // Domed top face candy gradient (keeps center rich & vibrant for text legibility)
  roundedRectPath(ctx, fx, fy, fw, fh, fr);
  const faceGrad = ctx.createLinearGradient(0, fy, 0, fy + fh);
  faceGrad.addColorStop(0, p.light);
  faceGrad.addColorStop(0.22, p.base);
  faceGrad.addColorStop(0.76, p.base);
  faceGrad.addColorStop(1, p.mid);
  ctx.fillStyle = faceGrad;
  ctx.fill();

  // Soft 3D domed puff in upper-center without washing out the text area
  const puffGrad = ctx.createRadialGradient(
    -0.055 * s,
    by + 0.135 * s,
    0.03 * s,
    0,
    by + 0.24 * s,
    0.4 * s,
  );
  puffGrad.addColorStop(0, 'rgba(255, 255, 255, 0.24)');
  puffGrad.addColorStop(0.55, 'rgba(255, 255, 255, 0)');
  puffGrad.addColorStop(1, 'rgba(22, 27, 58, 0.08)');
  ctx.fillStyle = puffGrad;
  ctx.fill();

  // Crisp top rim bevel sheen
  ctx.save();
  ctx.beginPath();
  ctx.rect(bx, by, bw, 0.115 * s);
  ctx.clip();
  roundedRectPath(
    ctx,
    fx + 0.012 * s,
    fy + 0.01 * s,
    fw - 0.024 * s,
    fh,
    fr - 0.01 * s,
  );
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.56)';
  ctx.lineWidth = 0.022 * s;
  ctx.stroke();
  ctx.restore();

  // Subtle barrel-mount contact shadow at top center edge
  ctx.beginPath();
  ctx.ellipse(0, by + 0.008 * s, 0.125 * s, 0.028 * s, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(22, 27, 58, 0.2)';
  ctx.fill();

  // 4. Small strong white glossy highlight on upper-left shoulder (clear of center text)
  ctx.save();
  ctx.translate(-0.22 * s, -0.08 * s);
  ctx.rotate(-0.62);
  ctx.beginPath();
  ctx.ellipse(0, 0, 0.068 * s, 0.032 * s, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.94)';
  ctx.fill();
  ctx.restore();

  // Tiny companion gloss dot
  ctx.beginPath();
  ctx.arc(-0.275 * s, 0.005 * s, 0.02 * s, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.86)';
  ctx.fill();

  ctx.restore();
}

/**
 * Draw a cute 3D candy-toy mini turret/tank sprite centered at (0, 0), facing up (-Y).
 * Total silhouette fits within 0.96 * size (width) by size (height).
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} color 0: pink, 1: yellow, 2: turquoise, 3: purple, 4: green
 * @param {number} size Sprite bounding height in pixels (typically 55-75px)
 */
export function drawTurret(ctx, color, size) {
  if (!ctx || !(size > 0)) return;

  const idx = Number.isFinite(color)
    ? ((Math.floor(color) % PALETTES.length) + PALETTES.length) % PALETTES.length
    : 0;
  const palette = PALETTES[idx];
  const s = size;
  const ol = 0.042 * s;

  ctx.save();

  // Soft dark grounded shadow underneath (extends to +0.50 * size)
  const shGrad = ctx.createRadialGradient(
    0,
    0.435 * s,
    0.08 * s,
    0,
    0.438 * s,
    0.44 * s,
  );
  shGrad.addColorStop(0, 'rgba(14, 18, 44, 0.36)');
  shGrad.addColorStop(0.7, 'rgba(14, 18, 44, 0.22)');
  shGrad.addColorStop(1, 'rgba(14, 18, 44, 0)');
  ctx.fillStyle = shGrad;
  ctx.beginPath();
  ctx.ellipse(0, 0.438 * s, 0.44 * s, 0.062 * s, 0, 0, Math.PI * 2);
  ctx.fill();

  // Lower-side short dark navy rubber treads
  drawTread(ctx, -1, s, ol);
  drawTread(ctx, 1, s, ol);

  // Top-center short cylindrical cannon barrel and muzzle
  drawBarrel(ctx, palette, s, ol);

  // Center wide, glossy, domed rounded-square body
  drawBody(ctx, palette, s, ol);

  ctx.restore();
}

// Generates App Store compliant 24-bit RGB (no alpha!) PNG icons & splash assets
// for Expo / TestFlight using Playwright Canvas + pure-Node PNG encoder.
import { chromium } from 'playwright';
import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crc]);
}

function encodeRgbPng(width, height, rgba) {
  const stride = width * 3;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const rowStart = y * (stride + 1);
    raw[rowStart] = 0; // filter None
    for (let x = 0; x < width; x++) {
      const si = (y * width + x) * 4;
      const di = rowStart + 1 + x * 3;
      raw[di] = rgba[si];
      raw[di + 1] = rgba[si + 1];
      raw[di + 2] = rgba[si + 2];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // truecolor RGB (NO alpha — required by Apple App Store!)
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

async function renderArt(page, width, height, withTitle) {
  const pixels = await page.evaluate(({ width, height, withTitle }) => {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const c = canvas.getContext('2d');

    // Deep space indigo radial backdrop
    const bg = c.createRadialGradient(width * 0.5, height * 0.4, width * 0.05, width * 0.5, height * 0.5, Math.max(width, height) * 0.72);
    bg.addColorStop(0, '#2a47a8');
    bg.addColorStop(0.55, '#13205e');
    bg.addColorStop(1, '#090e30');
    c.fillStyle = bg;
    c.fillRect(0, 0, width, height);

    // Subtle stars
    c.fillStyle = '#ffffffbb';
    for (let i = 0; i < 48; i++) {
      const x = ((i * 197 + 43) % 997) / 997 * width;
      const y = ((i * 313 + 71) % 991) / 991 * height;
      const r = (i % 3 === 0 ? 3.2 : 1.8) * (width / 1024);
      c.beginPath();
      c.arc(x, y, r, 0, Math.PI * 2);
      c.fill();
    }

    // Glowing halo behind voxel cluster
    const cx = width * 0.5;
    const cy = withTitle ? height * 0.44 : height * 0.5;
    const unit = Math.min(width, height) * (withTitle ? 0.14 : 0.19);

    const halo = c.createRadialGradient(cx, cy, unit * 0.2, cx, cy, unit * 2.7);
    halo.addColorStop(0, '#4beeff66');
    halo.addColorStop(1, '#4beeff00');
    c.fillStyle = halo;
    c.fillRect(0, 0, width, height);

    function drawCube(ox, oy, s, top, left, right) {
      const dx = s * 0.866;
      const dy = s * 0.5;
      c.lineJoin = 'round';
      c.lineWidth = s * 0.11;
      c.strokeStyle = '#090e32';

      // Top face
      c.beginPath();
      c.moveTo(ox, oy - s);
      c.lineTo(ox + dx, oy - dy);
      c.lineTo(ox, oy);
      c.lineTo(ox - dx, oy - dy);
      c.closePath();
      c.fillStyle = top;
      c.fill();
      c.stroke();

      // Left face
      c.beginPath();
      c.moveTo(ox - dx, oy - dy);
      c.lineTo(ox, oy);
      c.lineTo(ox, oy + s);
      c.lineTo(ox - dx, oy + dy);
      c.closePath();
      c.fillStyle = left;
      c.fill();
      c.stroke();

      // Right face
      c.beginPath();
      c.moveTo(ox + dx, oy - dy);
      c.lineTo(ox, oy);
      c.lineTo(ox, oy + s);
      c.lineTo(ox + dx, oy + dy);
      c.closePath();
      c.fillStyle = right;
      c.fill();
      c.stroke();
    }

    const dx = unit * 0.866;
    const dy = unit * 0.5;
    // Back/top pink cube
    drawCube(cx, cy - unit * 0.96, unit, '#ff9cc0', '#ff327b', '#b80b52');
    // Left yellow cube
    drawCube(cx - dx, cy + dy * 0.15, unit, '#fff08a', '#ffc01e', '#de6c08');
    // Right cyan cube
    drawCube(cx + dx, cy + dy * 0.15, unit, '#9efbff', '#13dfef', '#0872c4');
    // Front bottom purple cube
    drawCube(cx, cy + unit * 0.72, unit, '#d8b0ff', '#aa59ff', '#5321cc');
    // Center bright green energy cube on top
    drawCube(cx, cy - unit * 0.12, unit * 0.78, '#dcff9c', '#7ceb29', '#259e36');

    if (withTitle) {
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = `900 ${Math.round(width * 0.11)}px sans-serif`;
      c.lineWidth = width * 0.022;
      c.strokeStyle = '#080e32';
      c.strokeText('VOXEL RUSH', cx, height * 0.78);
      c.fillStyle = '#ffdf47';
      c.fillText('VOXEL RUSH', cx, height * 0.78);
    }

    return Array.from(c.getImageData(0, 0, width, height).data);
  }, { width, height, withTitle });

  return encodeRgbPng(width, height, pixels);
}

const browser = await chromium.launch();
try {
  const page = await browser.newPage();
  mkdirSync('mobile/assets', { recursive: true });
  writeFileSync('mobile/assets/icon.png', await renderArt(page, 1024, 1024, false));
  writeFileSync('mobile/assets/adaptive-icon.png', await renderArt(page, 1024, 1024, false));
  writeFileSync('mobile/assets/splash-icon.png', await renderArt(page, 1024, 1024, true));
  console.log('Generated App Store RGB icons & splash in mobile/assets/');
} finally {
  await browser.close();
}

// Stylized interactive Canvas renderer for the player's Space Base ("Uzay Üssü").
// Visually reflects all 6 buildable modules across 0..3 tiers.

export function drawBase(canvas, baseState) {
  const c = canvas.getContext('2d');
  const w = canvas.width;
  const h = canvas.height;
  c.clearRect(0, 0, w, h);

  // Deep nebula backdrop
  const sky = c.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, '#0a113a');
  sky.addColorStop(0.65, '#192b6e');
  sky.addColorStop(1, '#263f8c');
  c.fillStyle = sky;
  c.fillRect(0, 0, w, h);

  // Crisp stars
  c.fillStyle = '#ffffffcc';
  const stars = [
    [28, 22, 1.5], [74, 34, 1.2], [122, 18, 2], [190, 28, 1.4], [250, 16, 1.8],
    [306, 30, 1.3], [344, 20, 2], [44, 58, 1.2], [292, 54, 1.5], [160, 44, 1.2],
  ];
  for (const [x, y, r] of stars) {
    c.beginPath();
    c.arc((x / 360) * w, (y / 170) * h, r, 0, Math.PI * 2);
    c.fill();
  }

  // Planet horizon glow
  const glow = c.createRadialGradient(w * 0.5, h * 0.92, 14, w * 0.5, h * 0.92, w * 0.58);
  glow.addColorStop(0, '#4be9ff44');
  glow.addColorStop(1, '#4be9ff00');
  c.fillStyle = glow;
  c.fillRect(0, 0, w, h);

  // Curved planetary surface
  c.beginPath();
  c.ellipse(w * 0.5, h * 1.18, w * 0.68, h * 0.52, 0, Math.PI, Math.PI * 2);
  const ground = c.createLinearGradient(0, h * 0.64, 0, h);
  ground.addColorStop(0, '#3a54a8');
  ground.addColorStop(0.5, '#25397f');
  ground.addColorStop(1, '#162354');
  c.fillStyle = ground;
  c.fill();
  c.strokeStyle = '#73a2ff66';
  c.lineWidth = 2;
  c.stroke();

  const sx = w / 360;
  const sy = h / 170;

  function pad(cx, cy, rx, ry, built) {
    c.beginPath();
    c.ellipse(cx * sx, cy * sy, rx * sx, ry * sy, 0, 0, Math.PI * 2);
    c.fillStyle = built ? '#101b47' : '#1b2b6388';
    c.fill();
    c.strokeStyle = built ? '#5be6ff88' : '#7a94d855';
    c.lineWidth = 1.5;
    c.stroke();
  }

  function rect(x, y, rw, rh, fill, stroke) {
    c.fillStyle = fill;
    c.fillRect(x * sx, y * sy, rw * sx, rh * sy);
    if (stroke) {
      c.strokeStyle = stroke;
      c.lineWidth = 1.5;
      c.strokeRect(x * sx, y * sy, rw * sx, rh * sy);
    }
  }

  // 1. Radar (far left)
  const radar = baseState.radar || 0;
  pad(46, 128, 26, 9, radar > 0);
  if (radar > 0) {
    rect(42, 102 - radar * 4, 8, 26 + radar * 4, '#6d87d8', '#152052');
    c.save();
    c.translate(46 * sx, (98 - radar * 4) * sy);
    c.rotate(-0.45);
    c.beginPath();
    c.arc(0, 0, (12 + radar * 3) * sx, Math.PI * 0.15, Math.PI * 0.85);
    c.strokeStyle = '#9ceeff';
    c.lineWidth = 4;
    c.stroke();
    c.restore();
    if (radar >= 2) {
      c.strokeStyle = '#4ef5ff88';
      c.lineWidth = 1.5;
      for (let i = 1; i <= radar - 1; i++) {
        c.beginPath();
        c.arc(52 * sx, (86 - radar * 4) * sy, (7 + i * 7) * sx, -1.2, -0.3);
        c.stroke();
      }
    }
  }

  // 2. Solar Reactor (mid-left)
  const reactor = baseState.reactor || 0;
  pad(108, 134, 30, 10, reactor > 0);
  if (reactor > 0) {
    rect(94, 108, 28, 25, '#3b58b8', '#101944');
    // Glowing core
    const coreColor = reactor === 3 ? '#7ceb29' : reactor === 2 ? '#13dfef' : '#ffc01e';
    c.beginPath();
    c.arc(108 * sx, 118 * sy, (7 + reactor * 1.5) * sx, 0, Math.PI * 2);
    c.fillStyle = coreColor;
    c.fill();
    if (reactor >= 2) {
      // Solar wings
      rect(76, 112, 16, 8, '#13dfef', '#0c1d4c');
      rect(124, 112, 16, 8, '#13dfef', '#0c1d4c');
    }
    if (reactor >= 3) {
      c.strokeStyle = '#d4ff8b';
      c.lineWidth = 2;
      c.beginPath();
      c.ellipse(108 * sx, 104 * sy, 18 * sx, 5 * sy, 0, 0, Math.PI * 2);
      c.stroke();
    }
  }

  // 3. Command Spire (center hero building)
  const spire = baseState.spire || 0;
  pad(180, 126, 38, 12, spire > 0);
  if (spire > 0) {
    const hTower = 34 + spire * 15;
    rect(164, 126 - hTower, 32, hTower, '#4c6bd4', '#101845');
    rect(170, 126 - hTower + 6, 20, 8, '#ffda48', '#101845');
    if (spire >= 2) {
      rect(172, 126 - hTower - 12, 16, 12, '#7d98f2', '#101845');
      rect(170, 126 - hTower + 20, 20, 6, '#3bf2ff');
    }
    if (spire >= 3) {
      // Beacon antenna + glowing holo cube
      rect(178, 126 - hTower - 28, 4, 16, '#dbe9ff');
      c.beginPath();
      c.arc(180 * sx, (126 - hTower - 30) * sy, 6 * sx, 0, Math.PI * 2);
      c.fillStyle = '#ff4488';
      c.fill();
      c.strokeStyle = '#fff5aa';
      c.lineWidth = 2;
      c.stroke();
    }
  } else {
    // Unbuilt blueprint outline
    c.strokeStyle = '#89b4ff55';
    c.setLineDash([4, 4]);
    c.strokeRect(166 * sx, 92 * sy, 28 * sx, 34 * sy);
    c.setLineDash([]);
  }

  // 4. Crystal Dome (mid-right)
  const dome = baseState.dome || 0;
  pad(250, 134, 30, 10, dome > 0);
  if (dome > 0) {
    c.beginPath();
    c.arc(250 * sx, 132 * sy, (16 + dome * 3) * sx, Math.PI, 0);
    c.fillStyle = '#6cf4ff44';
    c.fill();
    c.strokeStyle = '#9cfaff';
    c.lineWidth = 2;
    c.stroke();
    const crystalColors = ['#ff327b', '#7ceb29', '#aa59ff'];
    for (let i = 0; i < dome; i++) {
      const cx = (240 + i * 10) * sx;
      c.beginPath();
      c.moveTo(cx, 132 * sy);
      c.lineTo(cx + 4 * sx, (118 - i * 3) * sy);
      c.lineTo(cx + 8 * sx, 132 * sy);
      c.closePath();
      c.fillStyle = crystalColors[i % 3];
      c.fill();
    }
  }

  // 5. Conveyor Hangar (front-center-left)
  const hangar = baseState.hangar || 0;
  pad(146, 150, 28, 8, hangar > 0);
  if (hangar > 0) {
    rect(128, 134, 36, 16, '#394f9e', '#0d153d');
    rect(134, 140, 24, 10, '#121c4a');
    const dots = ['#ff327b', '#ffc01e', '#13dfef'];
    for (let i = 0; i < hangar; i++) {
      c.beginPath();
      c.arc((139 + i * 7) * sx, 145 * sy, 2.6 * sx, 0, Math.PI * 2);
      c.fillStyle = dots[i];
      c.fill();
    }
  }

  // 6. Launchpad & Rocket (far right)
  const padLvl = baseState.pad || 0;
  pad(314, 130, 28, 10, padLvl > 0);
  if (padLvl > 0) {
    rect(298, 124, 32, 7, '#586eb8', '#0d153d');
    if (padLvl >= 2) {
      // Rocket body
      c.beginPath();
      c.moveTo(314 * sx, (92 - (padLvl - 2) * 14) * sy);
      c.lineTo(323 * sx, 114 * sy);
      c.lineTo(323 * sx, 124 * sy);
      c.lineTo(305 * sx, 124 * sy);
      c.lineTo(305 * sx, 114 * sy);
      c.closePath();
      c.fillStyle = '#f2fcff';
      c.fill();
      c.strokeStyle = '#1b265c';
      c.lineWidth = 1.5;
      c.stroke();
      // Nose cone
      c.beginPath();
      c.moveTo(314 * sx, (92 - (padLvl - 2) * 14) * sy);
      c.lineTo(320 * sx, (105 - (padLvl - 2) * 8) * sy);
      c.lineTo(308 * sx, (105 - (padLvl - 2) * 8) * sy);
      c.closePath();
      c.fillStyle = '#ff3864';
      c.fill();
    }
    if (padLvl >= 3) {
      // Thruster flame glow
      c.beginPath();
      c.moveTo(309 * sx, 125 * sy);
      c.lineTo(314 * sx, 136 * sy);
      c.lineTo(319 * sx, 125 * sy);
      c.closePath();
      c.fillStyle = '#ffe442';
      c.fill();
    }
  }
}

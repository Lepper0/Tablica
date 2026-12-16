// Animowane efekty tła: śnieg, liście, płatki, gwiazdy, bańki, deszcz, świetliki, nietoperze, konfetti, lampki.
// Jeden canvas pod kartami, wstrzymywany w ukrytej karcie i przy „ograniczonym ruchu”.

export const FX_TYPES = [
  { id: 'none', name: 'Brak', emoji: '∅' },
  { id: 'snow', name: 'Śnieg', emoji: '❄️' },
  { id: 'xmas', name: 'Lampki i śnieg', emoji: '🎄' },
  { id: 'leaves', name: 'Liście', emoji: '🍂' },
  { id: 'petals', name: 'Płatki wiśni', emoji: '🌸' },
  { id: 'stars', name: 'Gwiazdy', emoji: '✨' },
  { id: 'bubbles', name: 'Bańki', emoji: '🫧' },
  { id: 'rain', name: 'Deszcz', emoji: '🌧️' },
  { id: 'fireflies', name: 'Świetliki', emoji: '🪲' },
  { id: 'halloween', name: 'Nietoperze', emoji: '🦇' },
  { id: 'confetti', name: 'Konfetti', emoji: '🎉' },
];

let canvas = null;
let ctx = null;
let W = 0;
let H = 0;
let DPR = 1;
let type = 'none';
let density = 50;
let mouseOn = true;
let parts = [];
let extras = {};
let raf = 0;
let last = 0;
const mouse = { x: -1e4, y: -1e4 };
const reduce = matchMedia('(prefers-reduced-motion: reduce)');

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[(Math.random() * arr.length) | 0];

function ensureCanvas() {
  if (canvas) return;
  canvas = document.getElementById('fx');
  if (!canvas) {
    canvas = document.createElement('canvas');
    canvas.id = 'fx';
    document.body.prepend(canvas);
  }
  ctx = canvas.getContext('2d');
  addEventListener('resize', resize);
  addEventListener('mousemove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; }, { passive: true });
  document.addEventListener('mouseleave', () => { mouse.x = mouse.y = -1e4; });
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));
  resize();
}

function resize() {
  if (!canvas) return;
  DPR = Math.min(2, devicePixelRatio || 1);
  W = innerWidth;
  H = innerHeight;
  canvas.width = W * DPR;
  canvas.height = H * DPR;
  canvas.style.width = W + 'px';
  canvas.style.height = H + 'px';
  ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
  if (type !== 'none') seed();
}

/** Włącza efekt. type: id z FX_TYPES; density: 0–100. */
export function setFx(cfg, { enabled = true } = {}) {
  const t = enabled && !reduce.matches ? cfg?.type || 'none' : 'none';
  const d = cfg?.density ?? 50;
  mouseOn = cfg?.mouse !== false;
  if (t === type && d === density) return;
  type = t;
  density = d;
  if (type === 'none') {
    stop();
    parts = [];
    if (canvas) {
      ctx.clearRect(0, 0, W, H);
      canvas.hidden = true;
    }
    return;
  }
  ensureCanvas();
  canvas.hidden = false;
  canvas.dataset.fx = type;
  seed();
  start();
}

function count(base) {
  const area = (W * H) / (1440 * 900);
  return Math.round(base * area * (0.25 + (density / 100) * 1.5));
}

/* ---------------- Tworzenie cząsteczek ---------------- */

const LEAF = ['#c2410c', '#ea580c', '#d97706', '#b45309', '#a16207', '#dc2626', '#92400e'];
const PETAL = ['#fbcfe8', '#f9a8d4', '#fce7f3', '#f472b6', '#fdf2f8'];
const CONF = ['#ef4444', '#f59e0b', '#10b981', '#3b82f6', '#8b5cf6', '#ec4899', '#eab308', '#06b6d4'];
const BULBS = ['#ef4444', '#facc15', '#22c55e', '#3b82f6', '#f97316', '#e879f9'];

function make(t, initial) {
  const y0 = initial ? rnd(-H * 0.1, H) : -20;
  switch (t) {
    case 'snow':
    case 'xmas': {
      const z = Math.random();
      return { x: rnd(0, W), y: y0, r: 0.8 + z * 3.2, vy: 0.25 + z * 1.1, vx: 0, ph: rnd(0, 6.28), sw: rnd(0.3, 1.2), a: 0.35 + z * 0.6 };
    }
    case 'leaves':
      return { x: rnd(0, W), y: y0, s: rnd(7, 14), vy: rnd(0.5, 1.3), vx: rnd(-0.3, 0.6), rot: rnd(0, 6.28), vr: rnd(-0.03, 0.03), ph: rnd(0, 6.28), c: pick(LEAF), flip: rnd(0, 6.28) };
    case 'petals':
      return { x: rnd(-W * 0.2, W), y: y0, s: rnd(4, 8), vy: rnd(0.4, 1), vx: rnd(0.3, 0.9), rot: rnd(0, 6.28), vr: rnd(-0.04, 0.04), ph: rnd(0, 6.28), c: pick(PETAL), flip: rnd(0, 6.28) };
    case 'stars':
      return { x: rnd(0, W), y: rnd(0, H), r: rnd(0.4, 1.6), tw: rnd(0.005, 0.03), ph: rnd(0, 6.28), a: rnd(0.3, 1) };
    case 'bubbles':
      return { x: rnd(0, W), y: initial ? rnd(0, H + 40) : H + 30, r: rnd(3, 14), vy: rnd(0.3, 1.1), ph: rnd(0, 6.28), sw: rnd(0.3, 1) };
    case 'rain': {
      const z = Math.random();
      return { x: rnd(-100, W + 100), y: initial ? rnd(-H, H) : rnd(-60, -10), len: 10 + z * 18, vy: 9 + z * 9, a: 0.12 + z * 0.3 };
    }
    case 'fireflies':
      return { x: rnd(0, W), y: rnd(H * 0.2, H), vx: rnd(-0.3, 0.3), vy: rnd(-0.3, 0.3), ph: rnd(0, 6.28), sp: rnd(0.01, 0.04), r: rnd(1.5, 3) };
    case 'halloween':
      return Math.random() < 0.35
        ? { bat: true, x: initial ? rnd(0, W) : -40, y: rnd(H * 0.08, H * 0.6), s: rnd(14, 28), vx: rnd(0.8, 2), ph: rnd(0, 6.28), fl: rnd(0.15, 0.3), bob: rnd(0.5, 1.5) }
        : { x: rnd(0, W), y: initial ? rnd(0, H) : H + 10, r: rnd(0.8, 2.2), vy: -rnd(0.2, 0.7), ph: rnd(0, 6.28), a: rnd(0.3, 0.9) };
    case 'confetti':
      return { x: rnd(0, W), y: y0, w: rnd(5, 9), hh: rnd(8, 14), vy: rnd(1, 2.4), vx: rnd(-0.5, 0.5), rot: rnd(0, 6.28), vr: rnd(-0.12, 0.12), flip: rnd(0, 6.28), c: pick(CONF) };
    default:
      return null;
  }
}

function seed() {
  const base = { snow: 160, xmas: 120, leaves: 34, petals: 60, stars: 220, bubbles: 40, rain: 220, fireflies: 45, halloween: 70, confetti: 110 }[type] || 0;
  const n = count(base);
  parts = Array.from({ length: n }, () => make(type, true)).filter(Boolean);
  extras = { shooting: null, nextShoot: performance.now() + rnd(1500, 5000), t: 0 };
}

/* ---------------- Pętla ---------------- */

function start() {
  if (raf || type === 'none' || document.hidden) return;
  last = performance.now();
  raf = requestAnimationFrame(loop);
}

function stop() {
  cancelAnimationFrame(raf);
  raf = 0;
}

function repel(p, radius = 110, force = 2.2) {
  if (!mouseOn) return;
  const dx = p.x - mouse.x;
  const dy = p.y - mouse.y;
  const d2 = dx * dx + dy * dy;
  if (d2 < radius * radius && d2 > 1) {
    const d = Math.sqrt(d2);
    const f = (1 - d / radius) * force;
    p.x += (dx / d) * f;
    p.y += (dy / d) * f;
  }
}

function loop(now) {
  const dt = Math.min(3, (now - last) / 16.67);
  last = now;
  extras.t = (extras.t || 0) + dt;
  ctx.clearRect(0, 0, W, H);
  const draw = DRAW[type];
  if (draw) draw(dt, now);
  raf = requestAnimationFrame(loop);
}

/* ---------------- Rysowanie ---------------- */

function drawSnow(dt) {
  for (const p of parts) {
    p.ph += 0.01 * dt;
    p.y += p.vy * dt;
    p.x += Math.sin(p.ph) * p.sw * 0.4 * dt;
    repel(p);
    if (p.y > H + 10) Object.assign(p, make(type, false));
    if (p.x < -10) p.x = W + 10;
    if (p.x > W + 10) p.x = -10;
    ctx.globalAlpha = p.a;
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, 6.283);
    ctx.fill();
    if (p.r > 3) {
      ctx.globalAlpha = p.a * 0.25;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * 2.2, 0, 6.283);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function drawLights() {
  // girlanda lampek w poprzek górnej krawędzi
  const t = extras.t;
  const top = 64;
  const n = Math.max(8, Math.round(W / 70));
  ctx.strokeStyle = 'rgba(40,50,40,.9)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let i = 0; i <= n; i++) {
    const x = (i / n) * W;
    const y = top + Math.sin((i / n) * Math.PI * 4) * 10 + 14;
    if (!i) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.stroke();
  for (let i = 0; i < n; i++) {
    const x = ((i + 0.5) / n) * W;
    const y = top + Math.sin(((i + 0.5) / n) * Math.PI * 4) * 10 + 20;
    const c = BULBS[i % BULBS.length];
    const on = 0.55 + 0.45 * Math.sin(t * 0.05 + i * 1.7);
    const g = ctx.createRadialGradient(x, y, 0, x, y, 16);
    g.addColorStop(0, c);
    g.addColorStop(1, 'transparent');
    ctx.globalAlpha = on * 0.55;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, 16, 0, 6.283);
    ctx.fill();
    ctx.globalAlpha = 0.5 + on * 0.5;
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.ellipse(x, y, 3.2, 4.6, 0, 0, 6.283);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawLeafShape(p, petal) {
  ctx.save();
  ctx.translate(p.x, p.y);
  ctx.rotate(p.rot);
  ctx.scale(1, Math.abs(Math.cos(p.flip)) * 0.8 + 0.2); // obrót „w powietrzu”
  ctx.fillStyle = p.c;
  ctx.beginPath();
  if (petal) {
    ctx.moveTo(0, -p.s);
    ctx.bezierCurveTo(p.s * 0.9, -p.s * 0.6, p.s * 0.7, p.s * 0.8, 0, p.s);
    ctx.bezierCurveTo(-p.s * 0.7, p.s * 0.8, -p.s * 0.9, -p.s * 0.6, 0, -p.s);
  } else {
    ctx.moveTo(0, -p.s);
    ctx.quadraticCurveTo(p.s * 0.8, 0, 0, p.s);
    ctx.quadraticCurveTo(-p.s * 0.8, 0, 0, -p.s);
  }
  ctx.fill();
  if (!petal) {
    ctx.strokeStyle = 'rgba(0,0,0,.25)';
    ctx.lineWidth = 0.8;
    ctx.beginPath();
    ctx.moveTo(0, -p.s * 0.9);
    ctx.lineTo(0, p.s * 1.15);
    ctx.stroke();
  }
  ctx.restore();
}

function drawFalling(petal) {
  return (dt) => {
    for (const p of parts) {
      p.ph += 0.02 * dt;
      p.flip += 0.03 * dt;
      p.rot += p.vr * dt;
      p.y += p.vy * dt;
      p.x += (p.vx + Math.sin(p.ph) * 0.7) * dt;
      repel(p, 100, 2.6);
      if (p.y > H + 20 || p.x > W + 40) Object.assign(p, make(type, false));
      ctx.globalAlpha = petal ? 0.85 : 0.9;
      drawLeafShape(p, petal);
    }
    ctx.globalAlpha = 1;
  };
}

function drawStars(dt, now) {
  for (const p of parts) {
    p.ph += p.tw * dt;
    const a = p.a * (0.55 + 0.45 * Math.sin(p.ph));
    ctx.globalAlpha = a;
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, 6.283);
    ctx.fill();
    if (p.r > 1.3) {
      ctx.globalAlpha = a * 0.5;
      ctx.fillRect(p.x - p.r * 3, p.y - 0.4, p.r * 6, 0.8);
      ctx.fillRect(p.x - 0.4, p.y - p.r * 3, 0.8, p.r * 6);
    }
  }
  // spadające gwiazdy
  if (!extras.shooting && now > extras.nextShoot) {
    const fromLeft = Math.random() < 0.5;
    extras.shooting = { x: fromLeft ? rnd(0, W * 0.5) : rnd(W * 0.5, W), y: rnd(0, H * 0.35), vx: (fromLeft ? 1 : -1) * rnd(9, 14), vy: rnd(3, 6), life: 1 };
  }
  const s = extras.shooting;
  if (s) {
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    s.life -= 0.018 * dt;
    const g = ctx.createLinearGradient(s.x, s.y, s.x - s.vx * 9, s.y - s.vy * 9);
    g.addColorStop(0, `rgba(255,255,255,${Math.max(0, s.life)})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.globalAlpha = 1;
    ctx.strokeStyle = g;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(s.x, s.y);
    ctx.lineTo(s.x - s.vx * 9, s.y - s.vy * 9);
    ctx.stroke();
    if (s.life <= 0 || s.x < -200 || s.x > W + 200 || s.y > H) {
      extras.shooting = null;
      extras.nextShoot = now + rnd(2500, 8000);
    }
  }
  ctx.globalAlpha = 1;
}

function drawBubbles(dt) {
  for (const p of parts) {
    p.ph += 0.02 * dt;
    p.y -= p.vy * dt;
    p.x += Math.sin(p.ph) * p.sw * 0.5 * dt;
    repel(p, 120, 3);
    if (p.y < -30) Object.assign(p, make(type, false));
    ctx.globalAlpha = 0.5;
    ctx.strokeStyle = 'rgba(200,240,255,.8)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r, 0, 6.283);
    ctx.stroke();
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = '#bae6fd';
    ctx.fill();
    ctx.globalAlpha = 0.7;
    ctx.fillStyle = '#fff';
    ctx.beginPath();
    ctx.arc(p.x - p.r * 0.35, p.y - p.r * 0.35, p.r * 0.22, 0, 6.283);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}

function drawRain(dt) {
  ctx.lineWidth = 1;
  ctx.strokeStyle = '#a5b4fc';
  for (const p of parts) {
    p.y += p.vy * dt;
    p.x -= p.vy * 0.18 * dt;
    if (p.y > H + 20) Object.assign(p, make(type, false));
    ctx.globalAlpha = p.a;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + p.len * 0.18, p.y - p.len);
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function drawFireflies(dt) {
  for (const p of parts) {
    p.ph += p.sp * dt;
    p.vx += rnd(-0.03, 0.03) * dt;
    p.vy += rnd(-0.03, 0.03) * dt;
    p.vx = Math.max(-0.6, Math.min(0.6, p.vx));
    p.vy = Math.max(-0.6, Math.min(0.6, p.vy));
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    repel(p, 90, 1.5);
    if (p.x < -20) p.x = W + 20;
    if (p.x > W + 20) p.x = -20;
    if (p.y < -20) p.y = H + 20;
    if (p.y > H + 20) p.y = -20;
    const glow = Math.max(0, Math.sin(p.ph));
    const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 6);
    g.addColorStop(0, `rgba(217,249,157,${0.9 * glow})`);
    g.addColorStop(1, 'rgba(163,230,53,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r * 6, 0, 6.283);
    ctx.fill();
    ctx.globalAlpha = 0.3 + glow * 0.7;
    ctx.fillStyle = '#ecfccb';
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.r * 0.6, 0, 6.283);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

function drawBat(p) {
  const s = p.s;
  const flap = Math.sin(p.ph) * 0.7; // machanie skrzydłami
  ctx.save();
  ctx.translate(p.x, p.y);
  // ciemna sylwetka z pomarańczową poświatą – widoczna także na czarnym tle
  ctx.shadowColor = 'rgba(251,146,60,.75)';
  ctx.shadowBlur = 14;
  ctx.fillStyle = '#1c1026';
  ctx.beginPath();
  // lewe skrzydło
  ctx.moveTo(0, 0);
  ctx.quadraticCurveTo(-s * 0.5, -s * (0.4 + flap * 0.6), -s, -s * flap * 0.4);
  ctx.quadraticCurveTo(-s * 0.8, s * 0.05, -s * 0.65, s * 0.2);
  ctx.quadraticCurveTo(-s * 0.45, s * 0.05, -s * 0.3, s * 0.25);
  ctx.quadraticCurveTo(-s * 0.15, s * 0.05, 0, s * 0.2);
  // prawe skrzydło
  ctx.quadraticCurveTo(s * 0.15, s * 0.05, s * 0.3, s * 0.25);
  ctx.quadraticCurveTo(s * 0.45, s * 0.05, s * 0.65, s * 0.2);
  ctx.quadraticCurveTo(s * 0.8, s * 0.05, s, -s * flap * 0.4);
  ctx.quadraticCurveTo(s * 0.5, -s * (0.4 + flap * 0.6), 0, 0);
  ctx.fill();
  // głowa z uszami
  ctx.beginPath();
  ctx.moveTo(-s * 0.12, -s * 0.05);
  ctx.lineTo(-s * 0.1, -s * 0.28);
  ctx.lineTo(-s * 0.03, -s * 0.12);
  ctx.lineTo(s * 0.03, -s * 0.12);
  ctx.lineTo(s * 0.1, -s * 0.28);
  ctx.lineTo(s * 0.12, -s * 0.05);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = '#fdba74';
  ctx.fillRect(-s * 0.07, -s * 0.11, s * 0.04, s * 0.03);
  ctx.fillRect(s * 0.03, -s * 0.11, s * 0.04, s * 0.03);
  ctx.restore();
}

function drawWeb() {
  // pajęczyna w lewym górnym rogu (prawy często zasłania panel boczny)
  const cx = 0;
  const cy = 0;
  const R = Math.min(230, W * 0.18);
  ctx.strokeStyle = 'rgba(255,255,255,.2)';
  ctx.lineWidth = 1;
  const spokes = 7;
  for (let i = 0; i <= spokes; i++) {
    const a = (i / spokes) * (Math.PI / 2);
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * R, cy + Math.sin(a) * R);
    ctx.stroke();
  }
  for (let k = 1; k <= 5; k++) {
    const r = (k / 5) * R;
    ctx.beginPath();
    for (let i = 0; i <= spokes; i++) {
      const a = (i / spokes) * (Math.PI / 2);
      const x = cx + Math.cos(a) * r;
      const y = cy + Math.sin(a) * r;
      if (!i) ctx.moveTo(x, y);
      else {
        const pa = ((i - 0.5) / spokes) * (Math.PI / 2);
        ctx.quadraticCurveTo(cx + Math.cos(pa) * r * 0.86, cy + Math.sin(pa) * r * 0.86, x, y);
      }
    }
    ctx.stroke();
  }
  // pająk na nitce
  const sy = R * 0.75 + Math.sin(extras.t * 0.02) * 22;
  const sx = R * 0.35;
  ctx.beginPath();
  ctx.moveTo(sx, 0);
  ctx.lineTo(sx, sy);
  ctx.stroke();
  ctx.shadowColor = 'rgba(251,146,60,.6)';
  ctx.shadowBlur = 10;
  ctx.fillStyle = '#1c1026';
  ctx.beginPath();
  ctx.arc(sx, sy + 6, 6, 0, 6.283);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = 'rgba(60,40,70,.95)';
  for (let i = 0; i < 4; i++) {
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(sx, sy + 4 + i * 2);
      ctx.quadraticCurveTo(sx + side * 9, sy - 2 + i * 4, sx + side * 12, sy + 6 + i * 4);
      ctx.stroke();
    }
  }
}

function drawHalloween(dt) {
  drawWeb();
  for (const p of parts) {
    if (p.bat) {
      p.ph += p.fl * dt * 2;
      p.x += p.vx * dt;
      p.y += Math.sin(p.ph * 0.15) * p.bob * 0.5 * dt;
      repel(p, 130, 3.5);
      if (p.x > W + 50) Object.assign(p, make(type, false), { bat: true, x: -40 });
      ctx.globalAlpha = 0.95;
      drawBat(p);
    } else {
      p.ph += 0.03 * dt;
      p.y += p.vy * dt;
      p.x += Math.sin(p.ph) * 0.3 * dt;
      if (p.y < -10) Object.assign(p, { y: H + 10, x: rnd(0, W) });
      const a = p.a * (0.6 + 0.4 * Math.sin(p.ph * 2));
      const g = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.r * 4);
      g.addColorStop(0, `rgba(251,146,60,${a})`);
      g.addColorStop(1, 'rgba(234,88,12,0)');
      ctx.globalAlpha = 1;
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * 4, 0, 6.283);
      ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
}

function drawConfetti(dt) {
  for (const p of parts) {
    p.y += p.vy * dt;
    p.x += (p.vx + Math.sin(p.flip) * 0.4) * dt;
    p.rot += p.vr * dt;
    p.flip += 0.08 * dt;
    repel(p, 100, 2.5);
    if (p.y > H + 20) Object.assign(p, make(type, false));
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(p.rot);
    ctx.scale(Math.cos(p.flip), 1);
    ctx.globalAlpha = 0.9;
    ctx.fillStyle = p.c;
    ctx.fillRect(-p.w / 2, -p.hh / 2, p.w, p.hh);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
}

const DRAW = {
  snow: drawSnow,
  xmas: (dt) => { drawSnow(dt); drawLights(); },
  leaves: drawFalling(false),
  petals: drawFalling(true),
  stars: drawStars,
  bubbles: drawBubbles,
  rain: drawRain,
  fireflies: drawFireflies,
  halloween: drawHalloween,
  confetti: drawConfetti,
};

/** Mała miniatura efektu na kanwie (do kafelków w ustawieniach) – statyczna klatka. */
export function fxEmoji(id) {
  return FX_TYPES.find((f) => f.id === id)?.emoji || '';
}

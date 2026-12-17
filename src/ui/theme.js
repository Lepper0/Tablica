// Motyw, kolor akcentu i tło.

import { S, ws, commit } from '../lib/store.js';
import { setFx } from './fx.js';
import { usedPhotoIds } from './widgets2.js';

/* Motywy specjalne: gotowe zestawy – motyw, akcent, tło i animowany efekt. season = miesiące (0–11), kiedy pasują najbardziej. */
export const SPECIAL_THEMES = [
  { id: 'minimal', name: 'Minimalistyczny', emoji: '◯', desc: 'Jasne, jednolite tło i grafitowy akcent', theme: 'light', accent: '#475569', bg: { preset: 'grid', grid: 'none', intensity: 0, folderAlpha: 0 }, fx: 'none' },
  { id: 'focus', name: 'Produktywny', emoji: '🎯', desc: 'Granat, delikatne kropki i błękitne zaznaczenia', theme: 'dark', accent: '#60a5fa', bg: { preset: 'spot', tint: '#2563eb', grid: 'dots', intensity: 20, folderAlpha: 0 }, fx: 'none' },
  { id: 'amoled', name: 'AMOLED', emoji: '🌑', desc: 'Czarne tło i miętowy akcent', theme: 'black', accent: '#34d399', bg: { preset: 'grid', color: '#000000', grid: 'none', intensity: 0, folderAlpha: 0 }, fx: 'none' },
  { id: 'glass', name: 'Glass', emoji: '💎', desc: 'Prześwitujące karty na tle zorzy', theme: 'dark', accent: '#a78bfa', bg: { preset: 'aurora', tint: '#8b5cf6', grid: 'none', intensity: 75, folderAlpha: 36 }, fx: 'none' },
  { id: 'snow', name: 'Śnieżny', desc: 'Padający śnieg i chłodny błękit', season: [11, 0, 1], theme: 'dark', accent: '#60a5fa', bg: { preset: 'dusk', tint: '#3b82f6', grid: 'none', intensity: 45 }, fx: 'snow' },
  { id: 'xmas', name: 'Święta', desc: 'Migające lampki i śnieg', season: [11], theme: 'dark', accent: '#ef4444', bg: { preset: 'spot', tint: '#16a34a', grid: 'dots', intensity: 45 }, fx: 'xmas' },
  { id: 'halloween', name: 'Halloween', desc: 'Nietoperze, pajęczyna i żar', season: [9], theme: 'black', accent: '#f97316', bg: { preset: 'orb', tint: '#ea580c', grid: 'none', intensity: 55 }, fx: 'halloween' },
  { id: 'autumn', name: 'Jesień', desc: 'Spadające liście w ciepłych barwach', season: [8, 9, 10], theme: 'dark', accent: '#ea580c', bg: { preset: 'dusk', tint: '#b45309', grid: 'none', intensity: 45 }, fx: 'leaves' },
  { id: 'sakura', name: 'Wiosna', desc: 'Płatki wiśni na jasnym tle', season: [2, 3, 4], theme: 'light', accent: '#ec4899', bg: { preset: 'mesh', tint: '#f472b6', grid: 'none', intensity: 35 }, fx: 'petals' },
  { id: 'ocean', name: 'Ocean', desc: 'Bańki unoszące się z głębin', season: [5, 6, 7], theme: 'dark', accent: '#06b6d4', bg: { preset: 'horizon', tint: '#0891b2', grid: 'none', intensity: 55 }, fx: 'bubbles' },
  { id: 'space', name: 'Kosmos', desc: 'Migoczące gwiazdy i spadające meteory', theme: 'black', accent: '#8b5cf6', bg: { preset: 'aurora', tint: '#7c3aed', grid: 'none', intensity: 35 }, fx: 'stars' },
  { id: 'forest', name: 'Nocny las', desc: 'Świetliki w ciemności', theme: 'black', accent: '#84cc16', bg: { preset: 'spot', tint: '#3f6212', grid: 'none', intensity: 50 }, fx: 'fireflies' },
  { id: 'rain', name: 'Deszczowy', desc: 'Spokojny deszcz za oknem', theme: 'dark', accent: '#94a3b8', bg: { preset: 'beams', tint: '#475569', grid: 'none', intensity: 35 }, fx: 'rain' },
  { id: 'synthwave', name: 'Synthwave', desc: 'Neonowy horyzont lat 80.', theme: 'black', accent: '#f472b6', bg: { preset: 'horizon', tint: '#ec4899', grid: 'lines', intensity: 75 }, fx: 'stars' },
  { id: 'party', name: 'Impreza', desc: 'Konfetti na każdą okazję', theme: 'dark', accent: '#eab308', bg: { preset: 'mesh', tint: '#a855f7', grid: 'none', intensity: 45 }, fx: 'confetti' },
];

export const inSeason = (t, month = new Date().getMonth()) => !!t.season?.includes(month);

/** Włącza motyw specjalny (zapamiętuje poprzedni wygląd, żeby dało się wrócić). */
export function applySpecial(id) {
  const w = ws();
  const t = SPECIAL_THEMES.find((x) => x.id === id);
  if (!t) return;
  if (!w.special) w.lookBackup = JSON.parse(JSON.stringify({ theme: w.theme, accent: w.accent, bg: w.bg, fx: w.fx }));
  preview = null;
  Object.assign(w, specialLook(w, t));
  commit('workspaces');
}

/** Wyłącza motyw specjalny i przywraca wcześniejszy wygląd. */
export function clearSpecial() {
  const w = ws();
  if (w.lookBackup) Object.assign(w, w.lookBackup);
  w.special = '';
  delete w.lookBackup;
  commit('workspaces');
}

export const BG_PRESETS = [
  { id: 'grid', name: 'Siatka' },
  { id: 'aurora', name: 'Zorza' },
  { id: 'dusk', name: 'Zmierzch' },
  { id: 'horizon', name: 'Horyzont' },
  { id: 'beams', name: 'Smugi' },
  { id: 'orb', name: 'Kula' },
  { id: 'mesh', name: 'Siatka barw' },
  { id: 'spot', name: 'Reflektor' },
  { id: 'plain', name: 'Gładkie' },
  { id: 'gradient', name: 'Gradient' },
];

// drobny szum (SVG) – „ziarno” nakładane na tło
const NOISE = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="3" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 .5  0 0 0 0 .5  0 0 0 0 .5  0 0 0 .55 0"/></filter><rect width="100%" height="100%" filter="url(#n)"/></svg>');

export const FONTS = {
  sans: '',
  mono: 'var(--mono)',
  serif: 'ui-serif, "Iowan Old Style", "Palatino Linotype", Georgia, "Times New Roman", serif',
};

const media = matchMedia('(prefers-color-scheme: dark)');
let parallaxOn = false;
let lastLook = null;
let themeTimer = null;

function hexToRgb(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function resolvedTheme(w = ws()) {
  const t = w?.theme || 'system';
  return t === 'system' ? (media.matches ? 'dark' : 'light') : t;
}

/** Adres obrazka tła: obrazki są trzymane osobno (S.images), w ustawieniach jest tylko odnośnik „img:id”. */
export function bgImageUrl(bg) {
  const v = bg?.image || '';
  if (v.startsWith('img:')) return S.images?.[v.slice(4)] || '';
  return v;
}

/** Zapisuje nowy obrazek tła dla przestrzeni i usuwa nieużywane. */
export function setBgImage(w, dataUrl) {
  const id = Math.random().toString(36).slice(2, 10);
  S.images = { ...(S.images || {}), [id]: dataUrl };
  w.bg.image = 'img:' + id;
  pruneImages();
  commit(['images', 'workspaces']);
}

/** Usuwa obrazki, do których nic już nie odsyła (żadna przestrzeń ani zapamiętany wygląd). */
export function pruneImages() {
  const used = usedPhotoIds();
  for (const w of S.workspaces) {
    for (const v of [w.bg?.image, w.lookBackup?.bg?.image]) if (v && v.startsWith('img:')) used.add(v.slice(4));
  }
  let removed = false;
  for (const id of Object.keys(S.images || {})) {
    if (!used.has(id)) {
      delete S.images[id];
      removed = true;
    }
  }
  return removed;
}

/** Tło jako element (używane też w miniaturkach w ustawieniach). */
export function bgLayers(target, bg, accent, theme) {
  const tint = bg.tint || accent;
  const rgb = hexToRgb(tint) || [99, 102, 241];
  target.dataset.preset = bg.preset;
  target.dataset.grid = bg.grid;
  target.dataset.theme = theme;
  target.style.setProperty('--tint', rgb.join(','));
  target.style.setProperty('--int', String((bg.intensity ?? 40) / 100));
  const img = bgImageUrl(bg);
  const grad = !img && !bg.color && bg.preset === 'gradient'
    ? `linear-gradient(${bg.gAngle ?? 135}deg, ${bg.gA || tint}, ${bg.gB || (theme === 'light' ? '#f5f3ff' : '#0b0d14')})` : '';
  const layers = [bg.grain ? `url("${NOISE}")` : '', img ? `url("${img}")` : grad].filter(Boolean);
  target.style.backgroundImage = layers.join(', ');
  target.style.backgroundSize = bg.grain ? '160px 160px, cover' : '';
  target.style.backgroundRepeat = bg.grain ? 'repeat, no-repeat' : '';
  target.style.backgroundColor = bg.color || '';
  target.classList.toggle('has-image', !!img);
  target.classList.toggle('has-color', (!!bg.color || !!grad) && !img);
  target.style.setProperty('--bgblur', (bg.blur || 0) + 'px');
}

function specialLook(w, t) {
  return {
    special: t.id, theme: t.theme, accent: t.accent,
    bg: { ...w.bg, on: true, image: '', color: '', blur: 0, ...t.bg },
    fx: { ...w.fx, type: t.fx },
  };
}

// Podgląd zmienia wyłącznie warstwę wizualną. Dane zapisuje dopiero kliknięcie.
let preview = null;
export function endPreview() {
  if (!preview) return;
  preview = null;
  applyTheme();
}

export function previewEvents(t) {
  const start = () => {
    preview = t;
    applyTheme();
  };
  return { onMouseenter: start, onMouseleave: endPreview, onFocus: start, onBlur: endPreview };
}

export function applyTheme() {
  const current = ws();
  const w = preview && current ? { ...current, ...specialLook(current, preview) } : current;
  if (!w) return;
  const root = document.documentElement;
  const theme = resolvedTheme(w);
  // płynna zmiana kolorów przy przełączaniu motywu / akcentu (tylko wtedy, nie przy każdym odświeżeniu)
  const look = theme + w.accent + JSON.stringify(w.bg) + (w.font || '');
  if (lastLook && look !== lastLook && S.global.animations) {
    root.classList.add('theme-anim');
    clearTimeout(themeTimer);
    themeTimer = setTimeout(() => root.classList.remove('theme-anim'), 650);
  }
  lastLook = look;
  root.dataset.theme = theme;
  if (FONTS[w.font]) root.style.setProperty('--font', FONTS[w.font]);
  else root.style.removeProperty('--font');
  const rgb = hexToRgb(w.accent) || [99, 102, 241];
  root.style.setProperty('--accent', w.accent);
  root.style.setProperty('--accent-rgb', rgb.join(','));
  // czytelny tekst na akcencie
  const lum = (0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2]) / 255;
  root.style.setProperty('--on-accent', lum > 0.7 ? '#111' : '#fff');
  root.style.setProperty('--folder-alpha', String(1 - (w.bg.folderAlpha || 0) / 100));
  root.classList.toggle('no-anim', !S.global.animations);
  root.classList.toggle('folder-caps', !!S.global.folderCaps);
  root.classList.toggle('lanes-wrap', S.global.narrowLanes === 'wrap');
  root.classList.toggle('privacy', !!S.global.privacy);

  const bgEl = document.getElementById('bg');
  bgEl.hidden = !w.bg.on;
  if (w.bg.on) bgLayers(bgEl, w.bg, w.accent, theme);
  parallaxOn = !!(w.bg.on && w.bg.parallax) && !matchMedia('(prefers-reduced-motion: reduce)').matches;
  setFx(w.fx, { enabled: S.global.animations !== false });
  if (!parallaxOn) bgEl.style.transform = '';
}

media.addEventListener('change', applyTheme);

/* Paralaksa z wygładzaniem: tło „dogania” kursor zamiast skakać za nim. */
const target = { x: 0, y: 0 };
const cur = { x: 0, y: 0 };
let raf = 0;
function step() {
  cur.x += (target.x - cur.x) * 0.08;
  cur.y += (target.y - cur.y) * 0.08;
  const bgEl = document.getElementById('bg');
  if (parallaxOn && bgEl) bgEl.style.transform = `translate3d(${cur.x.toFixed(2)}px, ${cur.y.toFixed(2)}px, 0) scale(1.05)`;
  raf = Math.abs(target.x - cur.x) + Math.abs(target.y - cur.y) > 0.05 ? requestAnimationFrame(step) : 0;
}
addEventListener('mousemove', (e) => {
  if (!parallaxOn) return;
  target.x = (e.clientX / innerWidth - 0.5) * -22;
  target.y = (e.clientY / innerHeight - 0.5) * -22;
  if (!raf) raf = requestAnimationFrame(step);
});
document.addEventListener('mouseleave', () => {
  target.x = 0;
  target.y = 0;
  if (parallaxOn && !raf) raf = requestAnimationFrame(step);
});

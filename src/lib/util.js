// Drobne narzędzia wspólne dla całej aplikacji.

export const uid = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

export function debounce(fn, ms = 200) {
  let t;
  return (...a) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...a), ms);
  };
}

export const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);

/** Głębokie scalenie: obiekty łączone rekurencyjnie, tablice zastępowane. */
export function deepMerge(target, src) {
  if (!isObj(src)) return target;
  for (const [k, v] of Object.entries(src)) {
    if (isObj(v) && isObj(target[k])) deepMerge(target[k], v);
    else target[k] = v;
  }
  return target;
}

export const clone = (v) => (v === undefined ? v : JSON.parse(JSON.stringify(v)));

export function domain(url) {
  try {
    const u = new URL(url);
    return u.hostname.replace(/^www\./, '') || u.protocol.replace(':', '');
  } catch {
    return '';
  }
}

export function favicon(url, size = 32) {
  const base = globalThis.chrome?.runtime?.getURL ? chrome.runtime.getURL('/_favicon/') : '/_favicon/';
  return base + '?pageUrl=' + encodeURIComponent(url) + '&size=' + size;
}

// Parametry śledzące usuwane z linków.
const TRACKING = [
  /^utm_/i,
  /^(fbclid|gclid|dclid|gbraid|wbraid|msclkid|mc_cid|mc_eid|igshid|igsh|yclid|_hsenc|_hsmi|mkt_tok|vero_id|vero_conv|oly_anon_id|oly_enc_id|rb_clickid|s_cid|ref_src|ref_url|spm|scm|trk|trkCampaign|ttclid|twclid|li_fat_id|wickedid|_openstat|__twitter_impression|epik|pk_campaign|pk_kwd|pk_source|pk_medium|hsa_[a-z]+)$/i,
];

export function cleanUrl(url) {
  try {
    const u = new URL(url);
    let changed = false;
    for (const k of [...u.searchParams.keys()]) {
      if (TRACKING.some((r) => r.test(k))) {
        u.searchParams.delete(k);
        changed = true;
      }
    }
    if (!changed) return url;
    let s = u.toString();
    if (!u.search) s = s.replace(/\?(?=#|$)/, '');
    return s;
  } catch {
    return url;
  }
}

/** Usuwa licznik nieprzeczytanych „(504) ” i dopisek z nazwą strony „ - YouTube”. */
export function shortenTitle(title, url) {
  if (!title) return title;
  let t = title.replace(/^\(\d+\+?\)\s*/, '').replace(/^\[\d+\]\s*/, '').trim();
  const host = domain(url).toLowerCase();
  const hostCore = host.split('.').filter((p) => !['com', 'org', 'net', 'pl', 'co', 'io', 'www', 'app', 'dev', 'uk', 'de'].includes(p));
  const norm = (s) => s.toLowerCase().replace(/[^a-z0-9ąćęłńóśźż]/g, '');
  for (let i = 0; i < 2; i++) {
    const m = t.match(/^(.*?\S)\s+[-|–—·•:»]\s+([^-|–—·•:»]{1,40})$/);
    if (!m) break;
    const site = norm(m[2]);
    if (site && hostCore.some((h) => { const hh = norm(h); return hh && (site.includes(hh) || hh.includes(site)); })) t = m[1].trim();
    else break;
  }
  return t || title;
}

export function normalizeUrl(u) {
  u = (u || '').trim();
  if (!u) return u;
  if (/^[a-z][a-z0-9+.-]*:/i.test(u)) return u;
  return 'https://' + u;
}

/** Klucz porównania przy szukaniu duplikatów. */
export function urlKey(url) {
  try {
    const u = new URL(cleanUrl(url));
    u.hash = '';
    let s = u.host.replace(/^www\./, '') + u.pathname.replace(/\/+$/, '') + u.search;
    return s.toLowerCase();
  } catch {
    return (url || '').toLowerCase();
  }
}

const rtf = new Intl.RelativeTimeFormat('pl', { numeric: 'auto' });
export function relTime(ts) {
  const diff = ts - Date.now();
  const abs = Math.abs(diff);
  const units = [
    ['year', 31536e6], ['month', 2592e6], ['week', 6048e5], ['day', 864e5], ['hour', 36e5], ['minute', 6e4],
  ];
  for (const [u, ms] of units) if (abs >= ms) return rtf.format(Math.round(diff / ms), u);
  return rtf.format(Math.round(diff / 1000), 'second');
}

export const fmtDateTime = (ts) =>
  new Date(ts).toLocaleString('pl-PL', { dateStyle: 'medium', timeStyle: 'short' });

export function toLocalInput(d) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function plural(n, one, few, many) {
  if (n === 1) return `${n} ${one}`;
  const d = n % 10, dd = n % 100;
  if (d >= 2 && d <= 4 && (dd < 12 || dd > 14)) return `${n} ${few}`;
  return `${n} ${many}`;
}
export const nItems = (n) => plural(n, 'element', 'elementy', 'elementów');
export const nTabs = (n) => plural(n, 'karta', 'karty', 'kart');

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export function download(filename, text, type = 'application/json') {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

/** Zmniejsza obrazek do kwadratu/limitu i zwraca dataURL. */
export function imageToDataUrl(file, max = 128, square = true) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      let w = img.width, h = img.height;
      const scale = Math.min(1, max / Math.max(w, h));
      const c = document.createElement('canvas');
      if (square) {
        const s = Math.round(Math.min(max, Math.max(w, h) * scale));
        c.width = c.height = s;
        const ctx = c.getContext('2d');
        const r = Math.min(s / w, s / h);
        ctx.drawImage(img, (s - w * r) / 2, (s - h * r) / 2, w * r, h * r);
      } else {
        c.width = Math.round(w * scale);
        c.height = Math.round(h * scale);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      }
      resolve(c.toDataURL(square ? 'image/png' : 'image/jpeg', 0.88));
      URL.revokeObjectURL(img.src);
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

export function pickFile(accept) {
  return new Promise((resolve) => {
    const i = document.createElement('input');
    i.type = 'file';
    i.accept = accept;
    i.onchange = () => resolve(i.files[0] || null);
    i.click();
  });
}

export const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Proste IndexedDB „klucz → wartość” (do uchwytu folderu kopii).
function idb() {
  return new Promise((res, rej) => {
    const r = indexedDB.open('tablica', 1);
    r.onupgradeneeded = () => r.result.createObjectStore('kv');
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
export async function idbGet(key) {
  const db = await idb();
  return new Promise((res) => {
    const q = db.transaction('kv').objectStore('kv').get(key);
    q.onsuccess = () => res(q.result);
    q.onerror = () => res(undefined);
  });
}
export async function idbSet(key, val) {
  const db = await idb();
  return new Promise((res) => {
    const tx = db.transaction('kv', 'readwrite');
    tx.objectStore('kv').put(val, key);
    tx.oncomplete = () => res();
    tx.onerror = () => res();
  });
}
export async function idbDel(key) {
  const db = await idb();
  return new Promise((res) => {
    const tx = db.transaction('kv', 'readwrite');
    tx.objectStore('kv').delete(key);
    tx.oncomplete = () => res();
  });
}

/** Krótki sygnał dźwiękowy (bez plików audio). */
export function beep(times = 3) {
  try {
    const ctx = new AudioContext();
    for (let i = 0; i < times; i++) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = 'sine';
      o.frequency.value = 880;
      const t0 = ctx.currentTime + i * 0.35;
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(0.25, t0 + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.25);
      o.connect(g).connect(ctx.destination);
      o.start(t0);
      o.stop(t0 + 0.3);
    }
    setTimeout(() => ctx.close(), times * 400 + 200);
  } catch { /* brak audio */ }
}

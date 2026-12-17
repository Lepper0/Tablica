// Kod przenosin: wszystkie dane Tablicy (i opcjonalnie zakładki) w jednym tekście do skopiowania.
// Bez serwera – kod zawiera dane, skompresowane (gzip, z sumą kontrolną) i opcjonalnie
// zaszyfrowane hasłem (PBKDF2 + AES-GCM). Przy wczytaniu zakładki są dopasowywane po folderze
// i adresie, a wszystkie odwołania do zakładek przepisywane na numery z tego komputera.

import { S, STORAGE_KEYS } from './store.js';
import * as bm from './bm.js';

const PREFIX = 'TABLICA1-';
const FLAG_PASSWORD = 1;
const ITERATIONS = 250000;

export class TransferError extends Error {}

/* ---------------- Bajty <-> tekst ---------------- */

const toB64 = (u8) => {
  let s = '';
  for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const fromB64 = (str) => {
  const s = atob(str.replace(/-/g, '+').replace(/_/g, '/'));
  const u8 = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) u8[i] = s.charCodeAt(i);
  return u8;
};

async function pipe(u8, stream) {
  return new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(stream)).arrayBuffer());
}

async function keyFrom(password, salt) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

/* ---------------- Co trafia do kodu ---------------- */

const isImg = (v) => typeof v === 'string' && v.startsWith('data:');

/** Zmniejsza obrazek do najwyżej max px (dłuższy bok) i zapisuje jako JPEG – żeby kod nie miał megabajtów. */
async function shrinkImage(dataUrl, max = 1920, quality = 0.72) {
  if (dataUrl.length < 400_000) return dataUrl; // już mały
  try {
    const bmp = await createImageBitmap(await (await fetch(dataUrl)).blob());
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = new OffscreenCanvas(Math.round(bmp.width * k), Math.round(bmp.height * k));
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await c.convertToBlob({ type: 'image/jpeg', quality });
    return await new Promise((res, rej) => {
      const r = new FileReader();
      r.onload = () => res(r.result);
      r.onerror = rej;
      r.readAsDataURL(blob);
    });
  } catch {
    return dataUrl;
  }
}

/** Drzewo zakładek jako płaska lista [id, parentId, tytuł, adres?] w kolejności przeglądarki. */
function treeList() {
  const out = [];
  bm.walk(bm.B.root, (n) => out.push(n.url ? [n.id, n.parentId, n.title, n.url] : [n.id, n.parentId, n.title]));
  return out;
}

/**
 * Zbiera dane do kodu. opts.bookmarks – czy wczytanie może tworzyć brakujące zakładki
 * (drzewo jest w kodzie zawsze, bo służy też do dopasowania układu do zakładek drugiego komputera).
 */
export async function collect({ bookmarks = true, iconImages = true, bgImages = true } = {}) {
  const raw = await chrome.storage.local.get(STORAGE_KEYS.filter((k) => !['images', 'trash'].includes(k)));
  const data = JSON.parse(JSON.stringify(raw));
  const { images: stored = {} } = await chrome.storage.local.get('images');
  const images = {};
  let droppedImages = 0;
  // obrazki tła są w osobnym magazynie (MB) – do kodu trafiają zmniejszone (albo wcale, gdy wyłączone)
  for (const w of data.workspaces || []) {
    for (const bg of [w.bg, w.lookBackup?.bg]) {
      if (!bg?.image) continue;
      const ref = bg.image.startsWith('img:') ? bg.image.slice(4) : null;
      const src = ref ? stored[ref] : isImg(bg.image) ? bg.image : null;
      if (!bgImages || !src) { bg.image = ''; droppedImages++; continue; }
      const id = ref || Math.random().toString(36).slice(2, 10);
      images[id] ||= await shrinkImage(src);
      bg.image = 'img:' + id;
    }
    if (!iconImages) {
      const lanes = [...(w.lanes || []), ...Object.values(w.rootLayouts || {}).flatMap((l) => l?.lanes || [])];
      for (const l of lanes) if (isImg(l.icon)) { l.icon = ''; droppedImages++; }
    }
  }
  if (!iconImages) for (const m of Object.values(data.meta || {})) if (isImg(m.icon)) { delete m.icon; droppedImages++; }
  return {
    app: 'tablica',
    v: 1,
    at: Date.now(),
    ver: chrome.runtime.getManifest().version,
    bookmarks,
    tree: treeList(),
    data,
    images,
    droppedImages,
  };
}

/* ---------------- Kod ---------------- */

export async function encode(payload, password = '') {
  const gz = await pipe(new TextEncoder().encode(JSON.stringify(payload)), new CompressionStream('gzip'));
  let body = gz;
  let flags = 0;
  if (password) {
    flags |= FLAG_PASSWORD;
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const enc = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyFrom(password, salt), gz));
    body = new Uint8Array(28 + enc.length);
    body.set(salt, 0);
    body.set(iv, 16);
    body.set(enc, 28);
  }
  const out = new Uint8Array(1 + body.length);
  out[0] = flags;
  out.set(body, 1);
  return PREFIX + toB64(out);
}

function unwrap(code) {
  const clean = String(code || '').replace(/\s+/g, '');
  if (!clean.startsWith(PREFIX)) throw new TransferError('To nie jest kod Tablicy (powinien zaczynać się od „TABLICA1-”).');
  let bytes;
  try {
    bytes = fromB64(clean.slice(PREFIX.length));
  } catch {
    throw new TransferError('Kod zawiera niedozwolone znaki – skopiuj go jeszcze raz w całości.');
  }
  if (bytes.length < 20) throw new TransferError('Kod jest za krótki – skopiuj go jeszcze raz w całości.');
  return bytes;
}

export const needsPassword = (code) => {
  try {
    return (unwrap(code)[0] & FLAG_PASSWORD) !== 0;
  } catch {
    return false;
  }
};

export async function decode(code, password = '') {
  const bytes = unwrap(code);
  let gz = bytes.subarray(1);
  if (bytes[0] & FLAG_PASSWORD) {
    if (!password) throw new TransferError('Ten kod jest zabezpieczony hasłem – wpisz je.');
    try {
      gz = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: gz.subarray(16, 28) }, await keyFrom(password, gz.subarray(0, 16)), gz.subarray(28)));
    } catch {
      throw new TransferError('Złe hasło albo niepełny kod.');
    }
  }
  let payload;
  try {
    payload = JSON.parse(new TextDecoder().decode(await pipe(gz, new DecompressionStream('gzip'))));
  } catch {
    throw new TransferError('Kod jest niepełny albo uszkodzony – skopiuj go jeszcze raz w całości.');
  }
  if (payload?.app !== 'tablica' || !payload.data) throw new TransferError('Ten kod nie zawiera danych Tablicy.');
  return payload;
}

/** Podsumowanie do podglądu przed wczytaniem. */
export function summary(p) {
  const d = p.data;
  const nodes = p.tree || [];
  return {
    at: p.at,
    ver: p.ver,
    bookmarks: nodes.filter((n) => n[3]).length,
    folders: nodes.filter((n) => !n[3] && n[1] !== '0').length,
    workspaces: (d.workspaces || []).length,
    notes: (d.workspaces || []).flatMap((w) => w.widgets || []).filter((x) => x.type === 'notes' && x.text).length,
    tags: (d.tags || []).length,
    reminders: (d.reminders || []).filter((r) => !r.done).length,
    sessions: (d.sessions || []).length,
    droppedImages: p.droppedImages || 0,
    bgImages: Object.keys(p.images || {}).length,
    withBookmarks: p.bookmarks !== false,
  };
}

/* ---------------- Dopasowanie zakładek ---------------- */

/**
 * Dopasowuje drzewo z kodu do zakładek tego komputera: foldery po nazwie w tym samym miejscu,
 * zakładki po adresie. create – tworzy brakujące; exact – dodatkowo układa kolejność jak w kodzie
 * i przenosi do kosza Tablicy zakładki, których w kodzie nie ma. Zwraca mapę stary id → nowy id.
 */
export async function matchTree(tree, { create = true, exact = false, onStep = () => {} } = {}) {
  const map = new Map([['0', '0']]);
  const kids = new Map();
  for (const n of tree) {
    if (!kids.has(n[1])) kids.set(n[1], []);
    kids.get(n[1]).push(n);
  }
  let created = 0;
  const extra = [];
  const total = tree.length;
  let done = 0;

  await bm.batch(async () => {
    async function visit(oldParent, localParent) {
      const list = kids.get(oldParent) || [];
      const local = (await chrome.bookmarks.getChildren(localParent)).slice();
      const used = new Set();
      const take = (pred) => {
        const hit = local.find((c) => !used.has(c.id) && pred(c));
        if (hit) used.add(hit.id);
        return hit;
      };
      const order = [];
      for (const [oid, , title, url] of list) {
        let hit;
        if (localParent === '0') {
          // foldery najwyższego poziomu (pasek, inne, mobilne) – ten sam numer albo ta sama nazwa
          hit = take((c) => c.id === oid) || take((c) => c.title === title);
          if (!hit) { done++; continue; }
        } else if (url) {
          hit = take((c) => c.url === url && c.title === title) || take((c) => c.url === url);
        } else {
          hit = take((c) => !c.url && c.title === title);
        }
        if (!hit && create) {
          hit = await chrome.bookmarks.create({ parentId: localParent, title, ...(url ? { url } : {}) });
          created++;
        }
        done++;
        if (done % 25 === 0) onStep(`Zakładki… ${done}/${total}`);
        if (!hit) continue;
        map.set(oid, hit.id);
        order.push(hit.id);
        if (!url) await visit(oid, hit.id);
      }
      if (exact && localParent !== '0') {
        for (const c of local) if (!used.has(c.id)) extra.push(c.id);
        for (let i = 0; i < order.length; i++) await chrome.bookmarks.move(order[i], { parentId: localParent, index: i }).catch(() => {});
      }
    }
    await visit('0', '0');
  });
  let trashed = 0;
  if (extra.length) {
    trashed = extra.length;
    await bm.trashNodes(extra);
  }
  return { map, created, trashed };
}

/* ---------------- Przepisanie numerów zakładek ---------------- */

const VIRTUAL_KEYS = new Set(['all', 'root', 'favorites', 'recent', 'visited']);

/** Przepisuje wszystkie odwołania do zakładek w danych Tablicy według mapy (nieznane znikają). */
export function remapData(data, map) {
  const id = (x) => (VIRTUAL_KEYS.has(x) || String(x).startsWith('w:') ? x : map.get(x));
  const ids = (arr) => (arr || []).map(id).filter(Boolean);
  const keys = (obj, fn = id) => {
    const out = {};
    for (const [k, v] of Object.entries(obj || {})) {
      const nk = fn(k);
      if (nk) out[nk] = v;
    }
    return out;
  };
  const sectionKey = (k) => (k.startsWith('grp:') ? (id(k.slice(4)) ? 'grp:' + id(k.slice(4)) : null) : id(k));
  const lanes = (ls) => ls && ls.map((l) => ({ ...l, items: ids(l.items), ...(l.group ? { group: id(l.group) } : {}) })).filter((l) => !('group' in l) || l.group);
  const layout = (lay) => lay && lay.map((col) => col.map(sectionKey).filter(Boolean));

  const d = { ...data };
  d.meta = keys(data.meta);
  d.visits = keys(data.visits);
  if (data.global) d.global = { ...data.global, pinned: ids(data.global.pinned) };
  d.reminders = (data.reminders || []).map((r) => ({ ...r, bookmarkId: r.bookmarkId ? id(r.bookmarkId) || null : null }));
  d.workspaces = (data.workspaces || []).map((w) => {
    const nw = { ...w };
    nw.rootId = id(w.rootId) || '1';
    if (w.groups) nw.groups = ids(w.groups);
    nw.lanes = lanes(w.lanes);
    nw.layout = layout(w.layout);
    nw.collapsed = keys(w.collapsed, sectionKey);
    nw.openSubs = keys(w.openSubs);
    nw.widgets = (w.widgets || []).map((wd) => (wd.group ? { ...wd, group: id(wd.group) || undefined } : wd));
    nw.rootLayouts = {};
    for (const [k, v] of Object.entries(w.rootLayouts || {})) {
      const nk = id(k);
      if (nk) nw.rootLayouts[nk] = { lanes: lanes(v?.lanes), layout: layout(v?.layout) };
    }
    return nw;
  });
  return d;
}

/* ---------------- Wczytanie ---------------- */

/**
 * Wczytuje kod na tym komputerze. mode: 'merge' (dołącz do moich zakładek) | 'exact' (zrób tak samo)
 * | 'settings' (tylko ustawienia, bez tworzenia zakładek). Przed zmianą robi zrzut do „Kopia zapasowa”.
 */
export async function applyPayload(p, { mode = 'merge', onStep = () => {} } = {}) {
  onStep('Zrzut obecnych ustawień…');
  const { snapshots = [] } = await chrome.storage.local.get('snapshots');
  const before = await chrome.storage.local.get(STORAGE_KEYS.filter((k) => k !== 'images'));
  snapshots.unshift({ at: Date.now(), data: before, label: 'przed wczytaniem kodu' });
  await chrome.storage.local.set({ snapshots: snapshots.slice(0, 7) });

  onStep('Dopasowywanie zakładek…');
  await bm.refresh();
  const canCreate = mode !== 'settings' && p.bookmarks !== false;
  const { map, created, trashed } = await matchTree(p.tree || [], { create: canCreate, exact: canCreate && mode === 'exact', onStep });

  onStep('Zapisywanie ustawień…');
  const data = remapData(p.data, map);
  // obrazki tła: te z kodu dochodzą do magazynu, a obrazki tego komputera zostają
  const { images = {} } = await chrome.storage.local.get('images');
  const keep = { images: { ...images, ...(p.images || {}) }, trash: S.trash };
  await chrome.storage.local.remove(STORAGE_KEYS.filter((k) => !(k in keep)));
  await chrome.storage.local.set({ ...data, ...keep });
  const now = Date.now();
  for (const r of data.reminders || []) if (!r.done && r.when) chrome.alarms.create('rem:' + r.id, { when: Math.max(r.when, now + 2000) });
  return { created, trashed, mapped: map.size - 1 };
}

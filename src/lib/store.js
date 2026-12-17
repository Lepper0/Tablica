// Stan aplikacji trzymany w chrome.storage.local.
// Zakładki NIE są tutaj – to prawdziwe zakładki przeglądarki (patrz bm.js).

import { uid, deepMerge, clone } from './util.js';

export const ACCENTS = ['#3b82f6', '#6366f1', '#10b981', '#f59e0b', '#f43f5e', '#8b5cf6'];
export const FOLDER_COLORS = ['#dc2626', '#ea580c', '#ca8a04', '#65a30d', '#16a34a', '#0d9488', '#2563eb', '#7c3aed', '#db2777', '#92400e', '#64748b'];

export const DEFAULT_GLOBAL = {
  version: 2,
  activeWs: null,
  workspacesOn: false,
  wsSwitcher: true,
  pinnedOn: true,
  pinned: [],            // id zakładek przypiętych na pasku
  toolbar: 'floating',   // off | top | bottom | floating  (mały pasek: przypomnienia, sesje, kosz, ustawienia)
  headerHidden: [],
  toolbarAutoHide: false,
  folderCaps: false,
  newTab: false,
  groupTabs: false,
  tooltips: true,
  animations: true,
  notifications: true,
  sound: true,
  clock24: true,
  privacy: false,        // rozmycie tytułów
  sidebar: { open: true, tab: 'widgets', width: 320 },
  tidy: { saveShorten: false, saveClean: false },
  greeting: true,
  narrowLanes: 'keep',   // mniejszy ekran: keep – kolumny zostają (węższe / przewijanie w bok), wrap – zawijanie do kolejnych rzędów
  userName: '',
  // duży zegar: strefa ('' = lokalna), co pokazać, rozmiar, kolor
  clock: { tz: '', time: true, date: true, seconds: false, shortDate: false, size: 'medium', color: '', accentText: false },
  showHidden: false,     // pokazuj ukryte elementy (przyciemnione)
  // wsPlace / pinPlace: off | toolbar | header – ustawiane przy starcie (migracja ze starych przełączników)
  trash: { days: 7, max: 50 },
  backup: { daily: true, lastExport: 0, lastMirror: 0, mirror: false },
  updates: { auto: true },
  newTabPage: 'tablica',  // tablica | browser – zwykła nowa karta (tylko Chrome)  // codzienne sprawdzanie nowej wersji na GitHubie
  tagFilter: null,
  colorFilter: null,     // kolor zakładki (hex) – pokaż tylko zakładki w tym kolorze
  favFilter: false,      // pokaż tylko ulubione
};

export const WS_DEFAULTS = {
  id: '',
  name: 'Główna',
  icon: '🏠',
  rootId: '1',
  // wygląd
  theme: 'system',        // system | light | dark | black
  accent: '#6366f1',
  bg: {
    on: true,
    preset: 'grid',       // patrz theme.js
    image: '',            // dataURL własnego obrazka
    color: '',            // jednolity kolor
    intensity: 40,
    tint: '',
    grid: 'lines',        // none | lines | dots | crosses
    folderAlpha: 0,
    parallax: false,
    blur: 0,
    gA: '',               // gradient: kolor początkowy ('' = akcent)
    gB: '',               // gradient: kolor końcowy
    gAngle: 135,
    grain: false,         // ziarno (wygładza przejścia kolorów)
  },
  font: 'sans',           // sans | mono | serif
  // widok
  view: 'board',          // board | centered | gallery
  board: { style: 'lanes', rowStyle: 'standard', captions: false, clock: true, width: 'wide', cols: 4 },
  centered: { width: 'auto', perRow: 0, clock: true, captions: false, rowStyle: 'standard' },
  gallery: { layout: 'grid', colsGrid: 5, colsList: 2, captions: false, clock: false },
  sort: { mode: 'manual', dir: 'asc' },
  content: { favorites: true, recent: false, mostVisited: false, empty: false },
  layout: null,           // [[klucz sekcji, ...], ...] – rozkład kart folderów (styl „karty”)
  lanes: null,            // [{ id, name, icon, color, items: [id zakładki/folderu lub klucz wirtualny] }] – styl „kolumny”
  groups: null,           // przy rootId 'all': wybrane foldery – każdy to osobna sekcja tablicy
  groupCols: null,        // liczba kolumn ostatnio zastosowana do sekcji
  rootLayouts: {},        // id folderu głównego -> { lanes, layout } – zapamiętany układ innych folderów głównych
  collapsed: {},          // klucz sekcji -> true
  openSubs: {},           // id podfolderu -> true (rozwinięty w kolumnie)
  widgets: null,
  fx: { type: 'none', density: 50, mouse: true },   // animowany efekt na tle (śnieg, liście…)
  special: '',            // wybrany motyw specjalny (podświetlenie w ustawieniach)          // ustawiane przy tworzeniu
};

export function defaultWidgets() {
  return [
    { id: uid(), type: 'reminders' },
    { id: uid(), type: 'notes', title: 'Notatki', text: '' },
  ];
}

/** Kopia kolumn bez przypisania do sekcji (układ pojedynczego folderu). */
export const plainLanes = (lanes) => (lanes ? JSON.parse(JSON.stringify(lanes)).map(({ group, ...l }) => l) : null);

/**
 * Zmienia folder główny przestrzeni, zapamiętując układ kolumn starego i przywracając układ nowego.
 * Folder ma jeden wspólny układ: ten sam, gdy jest jedynym folderem tablicy i gdy jest sekcją wśród kilku.
 */
export function setRoot(w, id) {
  if (!id || w.rootId === id) return;
  w.rootLayouts ||= {};
  const old = w.rootId;
  w.rootLayouts[old] = { lanes: w.lanes || null, layout: w.layout || null };
  if (old === 'all') {
    // sekcje -> układy pojedynczych folderów
    for (const g of new Set((w.lanes || []).map((l) => l.group).filter(Boolean))) {
      w.rootLayouts[g] = { ...(w.rootLayouts[g] || {}), lanes: plainLanes(w.lanes.filter((l) => l.group === g)) };
    }
  } else if (w.rootLayouts.all?.lanes) {
    // układ tego folderu jest teraz nowszy niż jego sekcja – sekcja zbuduje się z niego od nowa
    w.rootLayouts.all.lanes = w.rootLayouts.all.lanes.filter((l) => l.group !== old);
  }
  const saved = w.rootLayouts[id] || {};
  w.lanes = saved.lanes || null;
  w.layout = saved.layout || null;
  delete w.rootLayouts[id];
  w.rootId = id;
}

/** Ustawia jeden folder główny albo kilka (wtedy każdy jest osobną sekcją tablicy). */
export function setRoots(w, ids) {
  if (!ids?.length) return;
  if (ids.length === 1) return setRoot(w, ids[0]);
  setRoot(w, 'all');
  w.groups = [...ids];
}

export function makeWs(over = {}) {
  const w = deepMerge(clone(WS_DEFAULTS), over);
  w.id = over.id || uid();
  if (!w.widgets) w.widgets = defaultWidgets();
  return w;
}

const KEYS = ['global', 'workspaces', 'meta', 'tags', 'reminders', 'sessions', 'trash', 'visits', 'images', 'calendars'];
const EMPTY = { meta: {}, tags: [], reminders: [], sessions: [], trash: [], visits: {}, images: {}, calendars: [] };

export const S = {
  global: clone(DEFAULT_GLOBAL),
  workspaces: [],
  meta: {},        // id zakładki/folderu -> { tags:[], comment, icon, color, name }
  tags: [],        // [{id, name, color}]
  reminders: [],   // [{id, title, url, bookmarkId, when, repeat, done, firedAt}]
  sessions: [],    // [{id, name, created, windows:[[{title,url,pinned}]]}]
  trash: [],       // [{id, at, kind, title, ...}]
  visits: {},      // id zakładki -> liczba otwarć
  images: {},      // id -> dataURL obrazka tła (osobno, żeby zmiana ustawień nie przepisywała megabajtów)
  calendars: [],   // [{ id, name, color, visible, importedAt, fileName, events: [...] }] – zaimportowane pliki .ics
};

const listeners = new Set();
export const subscribe = (fn) => (listeners.add(fn), () => listeners.delete(fn));
function emit(keys) {
  for (const fn of listeners) fn(keys);
}

// Każda karta podpisuje swoje zapisy. Przeglądarka odsyła zmiany także karcie, która je zapisała –
// takie „echo” trzeba pominąć, inaczej spóźnione echo starszego zapisu cofałoby nowsze zmiany.
const TAB_ID = Math.random().toString(36).slice(2) + Date.now().toString(36);
let seq = 0;

function hydrate(k, v) {
  if (k === 'global') return deepMerge(clone(DEFAULT_GLOBAL), v || {});
  if (k === 'workspaces') return (v || []).map((w) => makeWs(w));
  return v ?? clone(EMPTY[k]);
}

export async function load() {
  const d = await chrome.storage.local.get(KEYS);
  for (const k of KEYS) S[k] = hydrate(k, d[k]);
}

export async function save(...keys) {
  const o = { __writer: { id: TAB_ID, n: ++seq } };
  for (const k of keys) o[k] = S[k];
  try {
    await chrome.storage.local.set(o);
  } catch (e) {
    console.error('Zapis nie powiódł się', e);
  }
}

/** Zapisz i odśwież widok. */
export function commit(keys, { render = true } = {}) {
  keys = [].concat(keys);
  save(...keys);
  if (render) emit(keys);
}

export function notify(keys) {
  emit([].concat(keys));
}

// Zmiany z innych kart / z tła.
if (globalThis.chrome?.storage?.onChanged) {
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== 'local') return;
    if (ch.__writer?.newValue?.id === TAB_ID) return; // nasz własny zapis – mamy już te dane
    const changed = [];
    for (const k of KEYS) {
      if (!ch[k]) continue;
      S[k] = hydrate(k, ch[k].newValue);
      changed.push(k);
    }
    if (changed.length) emit(changed);
  });
}

/** Aktualna przestrzeń robocza (gdy przestrzenie są wyłączone – zawsze pierwsza). */
export function ws() {
  if (!S.workspaces.length) return null;
  if (!S.global.workspacesOn) return S.workspaces[0];
  return S.workspaces.find((w) => w.id === S.global.activeWs) || S.workspaces[0];
}

export function getMeta(id) {
  return S.meta[id] || {};
}

export function setMeta(id, patch, opts) {
  const m = { ...(S.meta[id] || {}), ...patch };
  for (const [k, v] of Object.entries(m)) {
    if (v == null || v === '' || (Array.isArray(v) && !v.length)) delete m[k];
  }
  if (Object.keys(m).length) S.meta[id] = m;
  else delete S.meta[id];
  commit('meta', opts);
}

export function tagById(id) {
  return S.tags.find((t) => t.id === id);
}

export const STORAGE_KEYS = KEYS;

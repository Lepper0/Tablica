// Widoki: Tablica (kolumny folderów), Wyśrodkowany (kafelki), Galeria (karty).

import { h } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { S, ws, commit, getMeta, setMeta, FOLDER_COLORS } from '../lib/store.js';
import * as bm from '../lib/bm.js';
import { ui, rerender, markAnim, applyAnim } from '../app.js';
import { emptyArt } from './art.js';
import { renderLanes, autoArrangeLanes } from './lanes.js';
import { popover, toast, colorDots, stepper, seg, toggle } from './kit.js';
import { bookmarkRow, folderRow, card, tile, sortNodes, matches, filterActive, nodeIcon, openAllIn, itemMenu, isHidden } from './items.js';
import { newBookmarkDialog, newFolderDialog, nodeIconPicker, deleteWithUndo } from './dialogs.js';
import { sortFolder } from './tidy.js';

/* ---------------- Zegar ---------------- */

const ccfg = () => S.global.clock || {};

export function clock() {
  const c = ccfg();
  return h('div', {
    class: ['big-clock', 'size-' + (c.size || 'medium'), c.accentText && 'accent-text', c.color && 'tinted'],
    style: c.color ? { '--clock-color': c.color } : null,
  },
  h('div', { class: 'big-greet' }),
  h('div', { class: 'big-time', 'aria-live': 'off' }),
  h('div', { class: 'big-date' }));
}

/** Który przełącznik „Zegar i data” dotyczy bieżącego widoku. */
function viewClockCfg(w) {
  return w.view === 'board' ? w.board : w.view === 'centered' ? w.centered : w.gallery;
}

const zoneCity = (tz) => tz.split('/').pop().replace(/_/g, ' ');

/** Przycisk „⋯” w prawym górnym rogu – ustawienia zegara. */
export function clockButton() {
  return h('button', { class: 'icon-btn boxed clock-opts', 'data-tip': 'Zegar i data', onClick: (e) => clockPopover(e.currentTarget) }, icon('moreH', 18));
}

export function clockPopover(anchor) {
  const box = h('div', { class: 'pop-pad clock-pop' });
  const zones = Intl.supportedValuesOf ? Intl.supportedValuesOf('timeZone') : [];
  const POPULAR = ['Europe/London', 'Europe/Berlin', 'Europe/Kyiv', 'America/New_York', 'America/Chicago', 'America/Los_Angeles', 'Asia/Tokyo', 'Asia/Shanghai', 'Asia/Dubai', 'Australia/Sydney'];
  function paint() {
    const c = S.global.clock;
    const w = ws();
    const save = () => { commit('global'); paint(); };
    const tzSel = h('select', { class: 'input sm tz-select', onChange: (e) => { c.tz = e.target.value; save(); } },
      h('option', { value: '' }, 'Czas lokalny'),
      h('optgroup', { label: 'Popularne' }, POPULAR.filter((z) => zones.includes(z) || !zones.length).map((z) => h('option', { value: z }, zoneCity(z)))),
      h('optgroup', { label: 'Wszystkie strefy' }, zones.map((z) => h('option', { value: z }, z.replace(/_/g, ' ')))));
    tzSel.value = c.tz || '';
    const show = (key, ic, label) => h('button', {
      class: ['seg-btn', c[key] && 'active'],
      onClick: () => {
        c[key] = !c[key];
        if (!c.time && !c.date) c[key === 'date' ? 'time' : 'date'] = true; // coś musi zostać
        if (key === 'seconds' && c.seconds) c.time = true;
        save();
      },
    }, icon(ic, 15), h('span', null, label));
    box.replaceChildren(
      h('div', { class: 'pop-line' }, h('div', null, 'Strefa czasowa'), tzSel),
      h('div', { class: 'pop-line' }, h('div', null, 'Zegar 24-godzinny'), toggle(S.global.clock24, (v) => { S.global.clock24 = v; save(); })),
      h('div', { class: 'cm-label' }, 'Pokaż'),
      h('div', { class: 'seg wide multi' }, show('time', 'clock', 'Godzina'), show('date', 'calendar', 'Data'), show('seconds', 'timer', 'Sekundy')),
      h('div', { class: 'pop-line' }, h('div', null, 'Skrócona data'), toggle(c.shortDate, (v) => { c.shortDate = v; save(); })),
      h('div', { class: 'pop-line' }, h('div', null, 'Powitanie'), toggle(S.global.greeting, (v) => { S.global.greeting = v; save(); })),
      h('div', { class: 'cm-label' }, 'Rozmiar'),
      seg([{ value: 'small', label: 'Mały' }, { value: 'medium', label: 'Średni' }, { value: 'large', label: 'Duży' }], c.size || 'medium', (v) => { c.size = v; save(); }, { wide: true }),
      h('div', { class: 'cm-label' }, 'Kolor'),
      colorDots(FOLDER_COLORS, c.color || '', (v) => { c.color = v; save(); }, { none: true, custom: true }),
      h('div', { class: 'pop-line' }, h('div', null, 'Data w kolorze akcentu'), toggle(c.accentText, (v) => { c.accentText = v; save(); })),
      h('div', { class: 'cm-sep' }),
      h('div', { class: 'pop-line' }, h('div', null, h('strong', null, 'Zegar i data'), h('div', { class: 'set-desc' }, 'W tym widoku')), toggle(viewClockCfg(w).clock, (v) => { viewClockCfg(w).clock = v; commit('workspaces'); })));
  }
  paint();
  return popover(anchor, box, { placement: 'bottom-end' });
}

function greeting(hour) {
  if (hour < 5) return 'Dobrej nocy';
  if (hour < 12) return 'Dzień dobry';
  if (hour < 18) return 'Miłego popołudnia';
  if (hour < 22) return 'Dobry wieczór';
  return 'Dobrej nocy';
}

let lastDigits = '';

export function tickClocks() {
  const c = ccfg();
  const now = new Date();
  const tz = c.tz || undefined;
  let date = '';
  let hourHere = now.getHours();
  try {
    date = now.toLocaleDateString('pl-PL', c.shortDate ? { weekday: 'short', day: 'numeric', month: 'short', timeZone: tz } : { weekday: 'long', day: 'numeric', month: 'long', timeZone: tz });
    if (tz) {
      date += ' · ' + zoneCity(tz);
      hourHere = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: tz }).format(now)) % 24;
    }
  } catch {
    date = now.toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' });
  }
  let parts;
  try {
    parts = new Intl.DateTimeFormat('pl-PL', { hour: '2-digit', minute: '2-digit', second: c.seconds ? '2-digit' : undefined, hour12: !S.global.clock24, timeZone: tz }).formatToParts(now);
  } catch {
    parts = new Intl.DateTimeFormat('pl-PL', { hour: '2-digit', minute: '2-digit', hour12: !S.global.clock24 }).formatToParts(now);
  }
  const hh = parts.find((p) => p.type === 'hour')?.value || '';
  const mm = parts.find((p) => p.type === 'minute')?.value || '';
  const ss = c.seconds ? parts.find((p) => p.type === 'second')?.value || '' : '';
  const ap = parts.find((p) => p.type === 'dayPeriod')?.value || '';
  const digits = hh + ':' + mm + (ss ? ':' + ss : '');
  // które cyfry zmieniły się od ostatniego tyknięcia – tylko one się „przewijają”
  const changed = lastDigits && lastDigits.length === digits.length && lastDigits !== digits ? [...digits].map((ch, i) => ch !== lastDigits[i]) : [];
  const greet = S.global.greeting ? greeting(hourHere) + (S.global.userName ? ', ' + S.global.userName : '') : '';
  for (const el of document.querySelectorAll('.big-clock')) {
    const g = el.querySelector('.big-greet');
    if (g.textContent !== greet) g.textContent = greet;
    g.hidden = !greet;
    const d = el.querySelector('.big-date');
    if (d.textContent !== date) d.textContent = date;
    d.hidden = c.date === false;
    const t = el.querySelector('.big-time');
    t.hidden = c.time === false;
    if (t.dataset.v === digits + ap) continue;
    t.dataset.v = digits + ap;
    let colons = 0;
    t.replaceChildren(
      ...[...digits].map((ch, i) => {
        if (ch === ':') return h('span', { class: ['colon', colons++ && 'sec-colon'] }, ':');
        return h('span', { class: ['dg', changed[i] && 'flip', i > 5 && 'sec'] }, ch);
      }),
      ap ? h('small', null, ap) : null);
  }
  lastDigits = digits;
}

/* ---------------- Sekcje tablicy ---------------- */

export const VIRTUAL = {
  favorites: { title: 'Ulubione', icon: 'star', field: 'favorites' },
  recent: { title: 'Ostatnio dodane', icon: 'history', field: 'recent' },
  visited: { title: 'Najczęściej odwiedzane', icon: 'flame', field: 'mostVisited' },
};

export function virtualItems(key) {
  const all = bm.allBookmarks().filter((b) => !isHidden(b.id));
  if (key === 'favorites') return all.filter((b) => getMeta(b.id).fav).sort((a, b) => getMeta(a.id).fav - getMeta(b.id).fav);
  if (key === 'recent') return [...all].sort((a, b) => (b.dateAdded || 0) - (a.dateAdded || 0)).slice(0, 15);
  if (key === 'visited') return all.filter((b) => S.visits[b.id]).sort((a, b) => S.visits[b.id] - S.visits[a.id]).slice(0, 15);
  return [];
}

function computeSections(w) {
  const root = bm.get(w.rootId);
  if (!root) return [];
  const out = [];
  out.push({ key: 'root', node: root, folderId: root.id, title: bm.folderTitle(root), looseOnly: true, items: (root.children || []).filter((c) => c.url && !isHidden(c.id)) });
  if (w.content.favorites) {
    const fav = virtualItems('favorites');
    if (fav.length) out.push({ key: 'favorites', virtual: true, ...VIRTUAL.favorites, items: fav });
  }
  if (w.content.recent) out.push({ key: 'recent', virtual: true, ...VIRTUAL.recent, items: virtualItems('recent') });
  if (w.content.mostVisited) out.push({ key: 'visited', virtual: true, ...VIRTUAL.visited, items: virtualItems('visited') });
  for (const f of (root.children || []).filter((c) => !c.url && !isHidden(c.id))) {
    out.push({ key: f.id, node: f, folderId: f.id, title: bm.folderTitle(f), items: f.children || [] });
  }
  return out;
}

function weight(sec) {
  return 2 + (sec.items?.length || 0);
}

/** Rozkłada sekcje na N kolumn (do najkrótszej kolumny, w kolejności zakładek). */
export function arrange(sections, n) {
  const cols = Array.from({ length: n }, () => []);
  const heights = Array(n).fill(0);
  for (const s of sections) {
    let i = heights.indexOf(Math.min(...heights));
    cols[i].push(s.key);
    heights[i] += weight(s);
  }
  return cols;
}

function reconcile(w, sections) {
  const n = w.board.cols;
  const keys = new Set(sections.map((s) => s.key));
  let cols = w.layout;
  let changed = false;
  if (!Array.isArray(cols) || cols.length !== n) {
    const order = Array.isArray(cols) ? cols.flat() : [];
    const sorted = [...sections].sort((a, b) => {
      const ia = order.indexOf(a.key), ib = order.indexOf(b.key);
      return (ia < 0 ? 1e9 : ia) - (ib < 0 ? 1e9 : ib);
    });
    cols = arrange(sorted, n);
    changed = true;
  } else {
    cols = cols.map((c) => c.filter((k) => keys.has(k)));
    const placed = new Set(cols.flat());
    for (const s of sections) {
      if (placed.has(s.key)) continue;
      const h2 = cols.map((c) => c.reduce((a, k) => a + weight(sections.find((x) => x.key === k) || { items: [] }), 0));
      cols[h2.indexOf(Math.min(...h2))].push(s.key);
      changed = true;
    }
    if (cols.flat().length !== w.layout.flat().length) changed = true;
  }
  if (changed) {
    w.layout = cols;
    commit('workspaces', { render: false });
  }
  return cols;
}

export function autoArrange() {
  const w = ws();
  if ((w.board.style || 'lanes') === 'lanes') return autoArrangeLanes(w);
  w.layout = arrange(computeSections(w), w.board.cols);
  commit('workspaces');
  toast('Ułożono kolumny według kolejności zakładek', { icon: 'columns' });
}

function sectionView(sec, w) {
  const meta = sec.node ? getMeta(sec.node.id) : {};
  const collapsed = !!w.collapsed[sec.key] && !filterActive();
  const captions = w.board.captions;
  let items = sec.items;
  if (filterActive()) {
    items = sec.looseOnly || sec.virtual ? items.filter(matches) : bm.bookmarksIn(sec.node).filter(matches);
  } else if (!sec.virtual) {
    items = sortNodes(items);
  }
  const count = sec.looseOnly || sec.virtual ? items.filter((i) => i.url).length : bm.countIn(sec.node);
  const headIcon = sec.virtual ? icon(sec.icon, 15) : meta.icon ? nodeIcon(sec.node, 15) : icon('folder', 15, 'folder-ico');

  const head = h('header', {
    class: 'sec-head',
    draggable: 'true',
    'data-drag-section': sec.key,
    'data-drop': sec.virtual ? null : 'folder',
    'data-folder-id': sec.folderId,
    onDblclick: (e) => { if (!e.target.closest('button')) toggleCollapse(sec.key); },
    onContextmenu: (e) => { e.preventDefault(); sectionMenu(sec, { x: e.clientX, y: e.clientY }); },
  },
  headIcon,
  h('span', { class: 'sec-title', title: sec.title }, sec.title),
  h('span', { class: 'count' }, String(count)),
  h('button', { class: 'icon-btn sm hover-only', 'data-tip': collapsed ? 'Rozwiń' : 'Zwiń', onClick: () => toggleCollapse(sec.key) }, icon(collapsed ? 'chevronDown' : 'chevronUp', 14)),
  h('button', { class: 'icon-btn sm hover-only', 'data-tip': 'Opcje kolumny', onClick: (e) => sectionMenu(sec, e.currentTarget) }, icon('moreH', 15)));

  const body = collapsed ? null : applyAnim(h('div', {
    class: 'sec-body',
    'data-drop': sec.virtual ? null : 'folder',
    'data-folder-id': sec.folderId,
  },
  items.length
    ? items.map((n) => (n.url ? bookmarkRow(n, { captions, showPath: filterActive() && !sec.looseOnly }) : folderRow(n, { captions })))
    : h('div', { class: 'empty-sm' }, sec.virtual ? 'Na razie pusto' : 'Przeciągnij tu zakładki')), 'sec:' + sec.key, 'expand', 340);

  return h('section', {
    class: ['section', collapsed && 'collapsed', meta.color && 'colored'],
    'data-section': sec.key,
    style: meta.color ? { '--sec-color': meta.color } : null,
  }, head, body);
}

function toggleCollapse(key) {
  const w = ws();
  if (w.collapsed[key]) {
    delete w.collapsed[key];
    markAnim('sec:' + key);
  } else w.collapsed[key] = true;
  commit('workspaces');
}

export function renderBoard(w) {
  if ((w.board.style || 'lanes') === 'lanes') return renderLanes(w);
  const sections = computeSections(w);
  const cols = reconcile(w, sections);
  const byKey = new Map(sections.map((s) => [s.key, s]));
  const visible = (s) => {
    if (filterActive()) return true;
    if (s.virtual) return true;
    if (w.content.empty) return true;
    return s.looseOnly ? s.items.length > 0 : (s.items.length > 0);
  };
  let any = false;
  const grid = h('div', { class: 'board-cols', style: { '--cols': cols.length } },
    cols.map((keys, ci) =>
      h('div', { class: 'board-col', 'data-drop': 'col', 'data-col': ci },
        keys.map((k) => {
          const s = byKey.get(k);
          if (!s || !visible(s)) return null;
          const v = sectionView(s, w);
          if (filterActive() && !v.querySelector('.row')) return null;
          any = true;
          return v;
        }))));
  if (!any) return emptyState(w);
  return grid;
}

export function emptySearch() {
  const q = ui.query.trim();
  return emptyArt('search', 'Nic tu nie pasuje', q ? `Enter wyszuka „${q}” w sieci. Ctrl/⌘+K przeszuka też foldery i polecenia.` : 'Żadna zakładka nie ma tego tagu.',
    q ? h('button', { class: 'btn', onClick: () => bm.openUrl('https://search.brave.com/search?q=' + encodeURIComponent(q), S.global.newTab ? 'tab' : 'current') }, icon('globe', 15), 'Szukaj w sieci') : null);
}

export function emptyState(w) {
  if (filterActive()) return emptySearch();
  return emptyArt('board', 'Tu jeszcze nic nie ma', 'Dodaj zakładkę, wklej link (Ctrl/⌘+V) albo przeciągnij go z innej karty.',
    [h('button', { class: 'btn primary', onClick: () => newBookmarkDialog(w.rootId) }, icon('plus', 15), 'Nowa zakładka'),
      h('button', { class: 'btn', onClick: () => newFolderDialog(w.rootId) }, icon('folderPlus', 15), 'Nowy folder')]);
}

/* ---------------- Menu kolumny ---------------- */

function sectionMenu(sec, anchor) {
  const w = ws();
  const real = !!sec.node && !sec.looseOnly;
  const meta = sec.node ? getMeta(sec.node.id) : {};
  let p;
  const nameInput = h('input', { class: 'input', value: sec.title, placeholder: 'Nazwa kolumny', disabled: !real });
  nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') { saveName(); p.close(); } });
  function saveName() {
    const v = nameInput.value.trim();
    if (real && v && v !== sec.node.title) chrome.bookmarks.update(sec.node.id, { title: v });
  }
  const colIdx = (w.layout || []).findIndex((c) => c.includes(sec.key));
  const moveTo = (delta) => {
    const ci = colIdx + delta;
    if (ci < 0 || ci >= w.layout.length) return;
    w.layout = w.layout.map((c) => c.filter((k) => k !== sec.key));
    w.layout[ci].push(sec.key);
    commit('workspaces');
  };
  const addColumn = async (side) => {
    p.close();
    const f = await newFolderDialog(w.rootId, { title: 'Nowa kolumna' });
    if (!f) return;
    const cols = w.layout.map((c) => [...c]);
    const ci = colIdx < 0 ? 0 : colIdx;
    const target = side === 'left' ? ci - 1 : ci + 1;
    if (target >= 0 && target < cols.length) cols[target].push(f.id);
    else {
      const i = cols[ci].indexOf(sec.key);
      cols[ci].splice(side === 'left' ? i : i + 1, 0, f.id);
    }
    w.layout = cols;
    commit('workspaces');
  };
  const content = h('div', { class: 'col-menu' },
    h('div', { class: 'row-gap' },
      nameInput,
      h('button', { class: 'icon-btn boxed', 'data-tip': 'Ikona', disabled: !sec.node, onClick: () => { p.close(); nodeIconPicker(sec.node.id); } },
        meta.icon ? nodeIcon(sec.node, 18) : icon('smile', 18))),
    h('div', { class: 'cm-label' }, 'Zarządzaj'),
    h('div', { class: 'cm-grid' },
      sec.node ? h('button', { class: 'btn', onClick: () => { p.close(); openAllIn(sec.folderId); } }, icon('external', 15), 'Otwórz wszystkie') : null,
      sec.node ? h('button', { class: 'btn', onClick: () => { p.close(); newFolderDialog(sec.folderId); } }, icon('folderPlus', 15), 'Nowy folder') : null,
      sec.node ? h('button', { class: 'btn', onClick: () => { p.close(); newBookmarkDialog(sec.folderId); } }, icon('bookmarkPlus', 15), 'Nowa zakładka') : null,
      sec.node ? h('button', { class: 'btn', onClick: () => { p.close(); sortFolder(sec.folderId, 'name'); } }, icon('sort', 15), 'Sortuj A→Z') : null),
    sec.node ? [
      h('div', { class: 'cm-label' }, 'Kolor kolumny'),
      colorDots(FOLDER_COLORS, meta.color || '', (c) => setMeta(sec.node.id, { color: c }), { none: true, custom: true }),
    ] : null,
    h('div', { class: 'cm-cols' },
      h('div', null, h('div', { class: 'cm-label' }, 'Przesuń'),
        h('div', { class: 'seg' },
          h('button', { class: 'seg-btn', disabled: colIdx <= 0, onClick: () => moveTo(-1), 'data-tip': 'Do kolumny po lewej' }, icon('chevronLeft', 15)),
          h('button', { class: 'seg-btn', disabled: colIdx < 0 || colIdx >= (w.layout?.length || 1) - 1, onClick: () => moveTo(1), 'data-tip': 'Do kolumny po prawej' }, icon('chevronRight', 15)))),
      h('div', null, h('div', { class: 'cm-label' }, 'Dodaj kolumnę'),
        h('div', { class: 'seg' },
          h('button', { class: 'seg-btn', onClick: () => addColumn('left') }, icon('plus', 14), 'Lewo'),
          h('button', { class: 'seg-btn', onClick: () => addColumn('right') }, icon('plus', 14), 'Prawo')))),
    h('div', { class: 'cm-sep' }),
    sec.virtual
      ? h('button', { class: 'btn danger wide', onClick: () => { p.close(); w.content[VIRTUAL[sec.key].field] = false; commit('workspaces'); } }, icon('eyeOff', 15), 'Ukryj tę kolumnę')
      : h('button', { class: 'btn danger wide', disabled: !real, onClick: () => { p.close(); deleteWithUndo([sec.node.id]); } }, icon('trash', 15), h('span', { style: { flex: 1, textAlign: 'left' } }, 'Usuń'), h('kbd', null, 'Del')));
  p = popover(anchor, content, { placement: 'bottom-end', onClose: saveName });
}

/* ---------------- Galeria i widok wyśrodkowany ---------------- */

function currentFolder(w) {
  let f = ui.folder[w.id];
  if (VIRTUAL[f]) return f;
  if (!f || !bm.get(f)) f = w.rootId;
  return f;
}

export function openFolder(id) {
  const w = ws();
  ui.folder[w.id] = id;
  rerender();
  document.getElementById('stage')?.scrollTo({ top: 0 });
}

function crumbs(w, cur) {
  const list = [];
  if (VIRTUAL[cur]) {
    list.push(bm.get(w.rootId));
  } else {
    const rel = cur === w.rootId ? [] : bm.relPath(cur, w.rootId);
    list.push(...(rel ? [bm.get(w.rootId), ...rel] : bm.pathTo(cur)));
  }
  const out = [];
  list.forEach((n, i) => {
    if (i) out.push(icon('chevronRight', 14, 'crumb-sep'));
    out.push(h('button', {
      class: ['crumb', i === list.length - 1 && !VIRTUAL[cur] && 'active'],
      'data-drop': 'folder',
      'data-folder-id': n.id,
      onClick: () => openFolder(n.id),
    }, i === 0 ? icon('home', 14) : null, i === 0 && n.id === w.rootId ? 'Start' : bm.folderTitle(n)));
  });
  if (VIRTUAL[cur]) out.push(icon('chevronRight', 14, 'crumb-sep'), h('span', { class: 'crumb active' }, VIRTUAL[cur].title));
  return out;
}

function virtualCard(key, mode, opts) {
  const v = VIRTUAL[key];
  const items = virtualItems(key);
  const open = () => openFolder(key);
  if (mode === 'centered') {
    return h('div', { class: 'tile folder virtual', onClick: open }, h('div', { class: 'tile-icon' }, icon(v.icon, 22)), h('span', { class: 'label' }, v.title));
  }
  return h('div', { class: ['card', 'folder', 'virtual', opts.list && 'list'], onClick: open },
    opts.list ? null : h('div', { class: 'card-preview' }, items.slice(0, 8).map((k) => h('span', { class: 'mini' }, nodeIcon(k, 16)))),
    h('div', { class: 'card-foot' }, icon(v.icon, 15), h('span', { class: 'row-text' }, h('span', { class: 'label' }, v.title))));
}

export function renderGallery(w, mode) {
  const cur = currentFolder(w);
  const isVirtual = !!VIRTUAL[cur];
  const cfg = mode === 'gallery' ? w.gallery : w.centered;
  const list = mode === 'gallery' && cfg.layout === 'list';
  // szukanie tylko w tym folderze (razem z podfolderami)
  const fq = !isVirtual && ui.folderQuery?.id === cur ? ui.folderQuery.q.trim().toLowerCase() : '';
  let nodes;
  if (fq) {
    const words = fq.split(/\s+/);
    nodes = [];
    bm.walk(bm.get(cur), (n) => {
      if (isHidden(n.id) && !S.global.showHidden) return;
      const hay = ((n.url ? n.title + ' ' + n.url : bm.folderTitle(n)) || '').toLowerCase();
      if (words.every((x) => hay.includes(x))) nodes.push(n);
    });
  } else if (filterActive()) {
    nodes = isVirtual ? virtualItems(cur).filter(matches) : bm.bookmarksIn(bm.get(cur)).filter(matches);
  } else if (isVirtual) {
    nodes = virtualItems(cur);
  } else {
    nodes = sortNodes(bm.get(cur)?.children || []);
    if (!w.content.empty) nodes = nodes.filter((n) => n.url || bm.countIn(n) > 0 || (n.children || []).length);
  }
  const opts = { captions: cfg.captions, list, onOpenFolder: openFolder };
  const make = (n) => (mode === 'centered' ? tile(n, opts) : card(n, opts));
  const atRoot = cur === w.rootId && !filterActive() && !fq;

  const items = [];
  if (atRoot) {
    if (w.content.favorites && virtualItems('favorites').length) items.push(virtualCard('favorites', mode, opts));
    if (w.content.recent) items.push(virtualCard('recent', mode, opts));
    if (w.content.mostVisited) items.push(virtualCard('visited', mode, opts));
  }
  items.push(...nodes.map(make));

  const cols = mode === 'gallery' ? (list ? cfg.colsList : cfg.colsGrid) : cfg.perRow;
  const gridStyle = cols ? { '--cols': cols } : null;
  const gridCls = mode === 'gallery' ? ['gal-grid', list && 'list', 'fixed'] : ['tiles', cols ? 'fixed' : 'auto'];
  const grid = h('div', {
    class: gridCls,
    style: gridStyle,
    'data-drop': isVirtual || filterActive() ? null : 'folder',
    'data-folder-id': isVirtual ? null : cur,
  }, items.length ? items : null);
  const empty = items.length ? null : fq ? emptyArt('search', 'Nic tu nie pasuje', 'W tym folderze i jego podfolderach nie ma takiej zakładki.')
    : filterActive() ? emptySearch()
    : emptyArt('folder', 'Pusty folder', 'Przeciągnij tu linki, wklej adres (Ctrl/⌘+V) albo dodaj zakładkę.',
      isVirtual ? null : h('button', { class: 'btn primary', onClick: () => newBookmarkDialog(cur) }, icon('plus', 15), 'Nowa zakładka'));

  // pozostałe główne foldery przeglądarki pod kreską (np. „Inne zakładki”)
  let others = null;
  if (atRoot && mode === 'gallery') {
    const extra = w.rootId === bm.ALL ? [] : (bm.B.root.children || []).filter((r) => r.id !== w.rootId && !bm.isInside(w.rootId, r.id) && bm.countIn(r) > 0);
    if (extra.length) others = [h('div', { class: 'gal-divider' }), h('div', { class: ['gal-grid', list && 'list', 'fixed'], style: gridStyle }, extra.map(make))];
  }

  const head = mode === 'gallery' || cur !== w.rootId
    ? h('div', { class: 'gal-head' },
        h('div', { class: 'crumbs' }, crumbs(w, cur)),
        h('div', { class: 'gal-tools' },
          !isVirtual && !filterActive() ? folderSearch(cur) : null,
          mode === 'gallery' ? seg([{ value: 'grid', icon: 'grid', tip: 'Siatka' }, { value: 'list', icon: 'list', tip: 'Lista' }], cfg.layout, (v) => { cfg.layout = v; commit('workspaces'); }, { size: 'sm' }) : null,
          mode === 'gallery' ? h('button', { class: 'icon-btn', 'data-tip': 'Liczba kolumn', onClick: (e) => colsPopover(e.currentTarget, w, list) }, icon('columns', 16)) : null,
          !isVirtual ? h('button', { class: 'icon-btn', 'data-tip': 'Opcje folderu', onClick: (e) => itemMenu(bm.get(cur), e.currentTarget) }, icon('moreV', 16)) : null))
    : null;

  const emptyBox = empty ? h('div', { class: 'gal-empty', 'data-drop': isVirtual || filterActive() ? null : 'folder', 'data-folder-id': isVirtual ? null : cur }, empty) : null;
  return h('div', { class: ['gallery', mode] }, head, emptyBox || grid, others);
}

/** Pole „Szukaj w tym folderze” w nagłówku galerii; zachowuje kursor po odświeżeniu widoku. */
function folderSearch(cur) {
  const q = ui.folderQuery?.id === cur ? ui.folderQuery.q : '';
  const input = h('input', {
    class: 'input sm gal-search',
    type: 'search',
    placeholder: 'Szukaj w tym folderze',
    value: q,
    spellcheck: 'false',
    onInput: (e) => { ui.folderQuery = { id: cur, q: e.target.value, focus: true }; rerender(); },
    onKeydown: (e) => { if (e.key === 'Escape' && e.target.value) { e.stopPropagation(); ui.folderQuery = null; rerender(); } },
    onBlur: () => { if (ui.folderQuery) ui.folderQuery.focus = false; },
  });
  if (ui.folderQuery?.focus && ui.folderQuery.id === cur) setTimeout(() => { input.focus(); input.setSelectionRange(q.length, q.length); }, 0);
  return h('label', { class: 'gal-search-box' }, icon('search', 14), input);
}

function colsPopover(anchor, w, list) {
  const key = list ? 'colsList' : 'colsGrid';
  popover(anchor, h('div', { class: 'pop-pad' },
    h('div', { class: 'cm-label' }, list ? 'Kolumny listy' : 'Kolumny siatki'),
    stepper(w.gallery[key], 1, 10, (v) => { w.gallery[key] = v; commit('workspaces'); })), { placement: 'bottom-end' });
}

export { bm };

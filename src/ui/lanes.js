// Tablica w stylu „kolumny”: każda luźna zakładka i każdy folder z folderu głównego stoi
// w dowolnej kolumnie. Kolumny (nazwa, ikona, kolor, kolejność) to tylko układ zapisany w Tablicy –
// prawdziwe zakładki zmieniają się dopiero, gdy coś wkładasz do folderu albo z niego wyjmujesz.

import { h } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { S, ws, commit, getMeta, FOLDER_COLORS, plainLanes } from '../lib/store.js';
import * as bm from '../lib/bm.js';
import { uid, nItems } from '../lib/util.js';
import { ui, markAnim, markAnims, applyAnim, undoable } from '../app.js';
import { popover, colorDots, toast, modal, stepper } from './kit.js';
import { bookmarkRow, folderRow, sortNodes, matches, filterActive, nodeIcon, itemMenu, isHidden, toggleSelect, common, hl } from './items.js';
import { newBookmarkDialog, newFolderDialog, deleteWithUndo, iconPicker } from './dialogs.js';
import { VIRTUAL, virtualItems, emptySearch, emptyState, openFolder } from './views.js';
import { widgetCard, addWidget } from './sidebar.js';

const VKEYS = ['favorites', 'recent', 'visited'];
/** Elementy kolumn, które nie są zakładkami: bloki wirtualne i widżety na tablicy („w:<id>”). */
const isV = (k) => VKEYS.includes(k) || (typeof k === 'string' && k.startsWith('w:'));
const isW = (k) => typeof k === 'string' && k.startsWith('w:');

/** Widżety przypięte do tablicy; przy sekcjach – tylko te z danej sekcji (domyślnie pierwszej). */
function boardWidgetKeys(w, g, groups) {
  return (w.widgets || [])
    .filter((wd) => wd.place === 'board' && (!groups || ((wd.group && groups.includes(wd.group)) ? wd.group : groups[0]) === g))
    .map((wd) => 'w:' + wd.id);
}

export const lanesOn = (w = ws()) => w.view === 'board' && (w.board.style || 'lanes') === 'lanes';

function newLane() {
  return { id: uid(), name: '', icon: '', color: '', items: [] };
}

function weightOf(n, w) {
  if (!n) return 2;
  if (n.url) return 1;
  return 1.4 + (w.collapsed[n.id] ? 0 : Math.min(14, (n.children || []).length));
}

/** Rozkłada elementy po kolumnach po kolei, tak żeby kolumny miały podobną wysokość. */
function distribute(lanes, ids, w) {
  for (const l of lanes) l.items = [];
  const weights = ids.map((id) => (isV(id) ? 4 : weightOf(bm.get(id), w)));
  const total = weights.reduce((a, b) => a + b, 0);
  const target = total / lanes.length;
  let li = 0;
  let acc = 0;
  ids.forEach((id, i) => {
    if (acc >= target * 0.92 && li < lanes.length - 1) {
      li++;
      acc = 0;
    }
    lanes[li].items.push(id);
    acc += weights[i];
  });
}

function wantedVirtual(w) {
  return {
    favorites: w.content.favorites && virtualItems('favorites').length > 0,
    recent: !!w.content.recent,
    visited: !!w.content.mostVisited,
  };
}

/** Czyści kolumny z elementów, których już nie ma, i dokłada nowe obok sąsiadów z przeglądarki. */
function fitLanes(lanes, kids, want, virt, seen, w) {
  let changed = false;
  for (const l of lanes) {
    l.items ||= [];
    const before = l.items.length;
    l.items = l.items.filter((id) => want.has(id) && !seen.has(id) && seen.add(id));
    if (l.items.length !== before) changed = true;
  }
  for (const k of virt) {
    if (!seen.has(k)) {
      lanes[0].items.unshift(k);
      seen.add(k);
      changed = true;
    }
  }
  // nowe zakładki/foldery: obok poprzedniego (albo następnego) sąsiada z przeglądarki
  kids.forEach((id, i) => {
    if (seen.has(id)) return;
    let placed = false;
    for (let j = i - 1; j >= 0 && !placed; j--) {
      for (const l of lanes) {
        const p = l.items.indexOf(kids[j]);
        if (p >= 0) { l.items.splice(p + 1, 0, id); placed = true; break; }
      }
    }
    for (let j = i + 1; j < kids.length && !placed; j++) {
      for (const l of lanes) {
        const p = l.items.indexOf(kids[j]);
        if (p >= 0) { l.items.splice(p, 0, id); placed = true; break; }
      }
    }
    if (!placed) {
      const hs = lanes.map((l) => l.items.reduce((a, x) => a + (isV(x) ? 4 : weightOf(bm.get(x), w)), 0));
      lanes[hs.indexOf(Math.min(...hs))].items.push(id);
    }
    seen.add(id);
    changed = true;
  });
  return changed;
}

/** Kolumna, w której nie widać żadnej zakładki, folderu ani bloku (ukryte elementy się nie liczą). */
export const laneEmpty = (lane) => !lane.items.some((id) => isV(id) || (bm.get(id) && !isHidden(id)));

/**
 * Dopasowuje liczbę kolumn do n. Przy zmniejszaniu znikają tylko puste kolumny (od prawej);
 * kolumny z zakładkami zostają – nic nie jest scalane.
 */
function fitCount(lanes, n, make) {
  if (lanes.length < n) {
    while (lanes.length < n) lanes.push(make());
    return true;
  }
  let changed = false;
  for (let i = lanes.length - 1; i >= 0 && lanes.length > n; i--) {
    if (!laneEmpty(lanes[i])) continue;
    const [gone] = lanes.splice(i, 1);
    if (gone.items.length) lanes[Math.max(0, i - 1)].items.push(...gone.items); // tylko ukryte elementy
    changed = true;
  }
  return changed;
}

/** Liczba kolumn jednej sekcji (przy kilku folderach). Zmniejsza tylko, gdy są puste kolumny do usunięcia. */
export function setGroupCols(w, g, n) {
  n = Math.max(1, Math.min(8, n));
  const lanes = reconcileLanes(w);
  const idx = lanes.map((_, i) => i).filter((i) => lanes[i].group === g);
  if (!idx.length || n === idx.length) return true;
  if (n > idx.length) {
    const add = Array.from({ length: n - idx.length }, () => ({ ...newLane(), group: g }));
    lanes.splice(idx[idx.length - 1] + 1, 0, ...add);
    add.forEach((l) => markAnim('lane:' + l.id));
  } else {
    const need = idx.length - n;
    const gone = idx.filter((i) => laneEmpty(lanes[i])).reverse().slice(0, need); // puste, od prawej
    if (gone.length < need) {
      toast(`Nie można zmniejszyć – w sekcji „${bm.folderTitle(bm.get(g))}” nie ma pustej kolumny. Opróżnij jedną kolumnę albo usuń ją z menu ⋯ nad kolumną.`, { icon: 'columns', timeout: 5000 });
      return false;
    }
    const hidden = [];
    for (const i of gone) hidden.push(...lanes.splice(i, 1)[0].items); // gone malejąco – indeksy się nie przesuwają
    if (hidden.length) lanes.find((l) => l.group === g).items.push(...hidden);
  }
  w.lanes = lanes;
  commit('workspaces');
  return true;
}

/**
 * Zmiana ustawienia „Kolumny”. Zmniejszyć można tylko wtedy, gdy są puste kolumny do usunięcia
 * (w każdej sekcji); inaczej zwraca false i nic nie zmienia.
 */
export function setBoardCols(w, n) {
  if ((w.board.style || 'lanes') !== 'lanes') {
    w.board.cols = n;
    return true;
  }
  const lanes = reconcileLanes(w);
  const groups = laneGroups(w);
  const sets = groups ? groups.map((g) => [g, lanes.filter((l) => l.group === g)]) : [[null, lanes]];
  for (const [g, gl] of sets) {
    const need = gl.length - n;
    if (need > 0 && gl.filter(laneEmpty).length < need) {
      const where = g ? ` w sekcji „${bm.folderTitle(bm.get(g))}”` : '';
      toast(`Nie można zmniejszyć – nie ma pustej kolumny${where}. Opróżnij jedną kolumnę albo usuń ją z menu ⋯ nad kolumną.`, { icon: 'columns', timeout: 5000 });
      return false;
    }
  }
  w.board.cols = n;
  return true;
}

/** Sekcje tablicy (id folderów), gdy przestrzeń pokazuje kilka folderów naraz; inaczej null. */
export const laneGroups = (w = ws()) => (w.rootId === bm.ALL ? bm.groupsOf(w) : null);

/** Prawdziwy folder, do którego należą elementy kolumny. */
export const laneHome = (lane, w = ws()) => lane?.group || w.rootId;

/** Pilnuje, żeby układ zgadzał się z zakładkami: usuwa zniknięte, dokłada nowe obok sąsiadów. */
export function reconcileLanes(w) {
  const groups = laneGroups(w);
  if (groups) return reconcileGrouped(w, groups);
  const root = bm.get(w.rootId);
  if (!root) return [];
  const kids = (root.children || []).map((c) => c.id);
  const vOn = wantedVirtual(w);
  const virt = [...VKEYS.filter((k) => vOn[k]), ...boardWidgetKeys(w)];
  const want = new Set([...kids, ...virt]);
  const n = Math.max(1, Math.min(8, w.board.cols || 4));
  let lanes = Array.isArray(w.lanes) && w.lanes.length && !w.lanes.some((l) => l.group) ? w.lanes : null;
  let changed = false;
  if (!lanes) {
    lanes = Array.from({ length: n }, newLane);
    distribute(lanes, [...virt, ...kids], w);
    changed = true;
  }
  changed = fitLanes(lanes, kids, want, virt, new Set(), w) || changed;
  changed = fitCount(lanes, n, newLane) || changed; // liczba kolumn = ustawienie „Kolumny”
  if (lanes.length !== n) { w.board.cols = lanes.length; changed = true; } // nie było pustych kolumn do usunięcia
  if (changed) {
    w.lanes = lanes;
    commit('workspaces', { render: false });
  }
  return lanes;
}

/** Kilka folderów naraz: każdy folder ma własne kolumny (lane.group = id folderu), ułożone sekcja po sekcji. */
function reconcileGrouped(w, groups) {
  const n = Math.max(1, Math.min(8, w.board.cols || 4));
  const vOn = wantedVirtual(w);
  let lanes = Array.isArray(w.lanes) ? w.lanes : [];
  let changed = false;
  if (lanes.some((l) => !l.group)) { lanes = []; changed = true; }
  const colsChanged = w.groupCols !== n;
  // odznaczona sekcja: jej układ zostaje jako układ tego folderu i wróci po ponownym zaznaczeniu
  w.rootLayouts ||= {};
  delete w.groupStash;
  for (const g of new Set(lanes.map((l) => l.group))) {
    if (groups.includes(g)) continue;
    w.rootLayouts[g] = { ...(w.rootLayouts[g] || {}), lanes: plainLanes(lanes.filter((l) => l.group === g)) };
    changed = true;
  }
  const seen = new Set();
  const out = [];
  groups.forEach((g, gi) => {
    const kids = (bm.get(g)?.children || []).map((c) => c.id);
    const virt = [...(gi === 0 ? VKEYS.filter((k) => vOn[k]) : []), ...boardWidgetKeys(w, g, groups)];
    const want = new Set([...kids, ...virt]);
    const make = () => ({ ...newLane(), group: g });
    let gl = lanes.filter((l) => l.group === g);
    const own = w.rootLayouts[g]?.lanes;
    if (!gl.length && own?.length) {
      // nowa sekcja przejmuje układ, który folder ma jako jedyny folder tablicy
      gl = plainLanes(own).map((l) => ({ ...l, group: g }));
      changed = true;
    }
    if (!gl.length) {
      gl = Array.from({ length: n }, make);
      distribute(gl, [...virt, ...kids], w);
      changed = true;
    }
    changed = fitLanes(gl, kids, want, virt, seen, w) || changed;
    if (colsChanged) fitCount(gl, n, make);
    out.push(...gl);
  });
  if (colsChanged) { w.groupCols = n; changed = true; }
  if (out.length !== lanes.length || out.some((l, i) => l !== lanes[i])) changed = true;
  if (changed) {
    w.lanes = out;
    commit('workspaces', { render: false });
  }
  return out;
}

export function autoArrangeLanes(w) {
  const lanes = reconcileLanes(w);
  const vOn = wantedVirtual(w);
  const groups = laneGroups(w);
  if (groups) {
    groups.forEach((g, gi) => distribute(lanes.filter((l) => l.group === g), [...(gi === 0 ? VKEYS.filter((k) => vOn[k]) : []), ...boardWidgetKeys(w, g, groups), ...(bm.get(g)?.children || []).map((c) => c.id)], w));
  } else {
    distribute(lanes, [...VKEYS.filter((k) => vOn[k]), ...boardWidgetKeys(w), ...(bm.get(w.rootId)?.children || []).map((c) => c.id)], w);
  }
  w.lanes = lanes;
  commit('workspaces');
  toast('Ułożono kolumny według kolejności zakładek', { icon: 'columns' });
}

/** Gdzie leży element najwyższego poziomu: { li, pos } albo null. */
export function laneOf(id, w = ws()) {
  const lanes = w.lanes || [];
  for (let li = 0; li < lanes.length; li++) {
    const pos = lanes[li].items.indexOf(id);
    if (pos >= 0) return { li, pos };
  }
  return null;
}

/** Kolumna, w której stoi element albo jego folder nadrzędny (dla zakładek w folderach). */
export function topLaneOf(id, w = ws()) {
  const top = bm.relPath(id, w.rootId)?.[0];
  return top ? laneOf(top.id, w) : null;
}

/**
 * Wstawia elementy do kolumny li na pozycję pos (Infinity = na koniec).
 * Elementy spoza folderu głównego są do niego przenoszone (prawdziwe przeniesienie zakładki).
 * Zwraca akcję „Cofnij”.
 */
export async function placeInLane(ids, li, pos = Infinity, { silent = false } = {}) {
  const w = ws();
  // świeżo utworzone zakładki mogą jeszcze nie być w pamięci – inaczej układ by je zgubił
  if (ids.some((id) => !isV(id) && !bm.get(id))) await bm.refresh();
  const lanes = reconcileLanes(w);
  if (!lanes[li]) return null;
  const before = JSON.parse(JSON.stringify(lanes));
  const orig = ids.filter((id) => !isV(id) && bm.get(id)).map((id) => ({ id, parentId: bm.get(id).parentId, index: bm.get(id).index }));
  const target = lanes[li];
  let p = Math.min(pos, target.items.length);
  for (const id of ids) {
    const k = target.items.indexOf(id);
    if (k >= 0 && k < p) p--;
  }
  for (const l of lanes) l.items = l.items.filter((x) => !ids.includes(x));
  target.items.splice(p, 0, ...ids);
  // widżet przeniesiony do innej sekcji należy odtąd do niej
  for (const id of ids.filter(isW)) {
    const wd = w.widgets.find((x) => 'w:' + x.id === id);
    if (wd) { if (target.group) wd.group = target.group; else delete wd.group; }
  }
  w.lanes = lanes;
  const home = laneHome(target, w);
  const outside = orig.filter((o) => o.parentId !== home).map((o) => o.id);
  markAnims('flash:', ids);
  if (outside.length) {
    commit('workspaces', { render: false });
    await bm.moveMany(outside, { parentId: home });
  } else {
    commit('workspaces');
  }
  const undo = undoable('przeniesienie', async () => {
    w.lanes = before;
    commit('workspaces', { render: false });
    await bm.batch(async () => {
      for (const o of [...orig].sort((a, b) => a.index - b.index)) {
        if (o.parentId === home || !bm.get(o.parentId)) continue;
        try { await chrome.bookmarks.move(o.id, { parentId: o.parentId, index: o.index }); } catch { /* zniknęło */ }
      }
    });
    markAnims('flash:', ids);
    commit('workspaces');
  });
  if (!silent && outside.length) toast(target.group ? `Przeniesiono do „${bm.folderTitle(bm.get(home))}”` : `Wyjęto z folderu do kolumny ${li + 1}`, { icon: 'move', action: undo, timeout: 4000 });
  return undo;
}

/** Strzałki ↑↓←→ dla elementów w kolumnach. Zwraca true/false albo null, gdy element nie jest w układzie kolumn. */
export function laneCanArrange(node, dir, w = ws()) {
  if (!lanesOn(w) || !node) return null;
  const lanes = w.lanes || [];
  const at = laneOf(node.id, w);
  if (at) {
    if (dir === 'up') return at.pos > 0;
    if (dir === 'down') return at.pos < lanes[at.li].items.length - 1;
    if (dir === 'left') return at.li > 0;
    return at.li < lanes.length - 1;
  }
  if (dir === 'up' || dir === 'down') return null; // w folderze – zwykła kolejność folderu
  const top = topLaneOf(node.id, w);
  if (!top) return null;
  return dir === 'left' ? top.li > 0 : top.li < lanes.length - 1;
}

export async function laneArrange(id, dir, w = ws()) {
  const lanes = reconcileLanes(w);
  const at = laneOf(id, w);
  if (at) {
    if (dir === 'up' || dir === 'down') {
      const items = lanes[at.li].items;
      const j = at.pos + (dir === 'up' ? -1 : 1);
      if (j < 0 || j >= items.length) return false;
      [items[at.pos], items[j]] = [items[j], items[at.pos]];
      markAnim('flash:' + id);
      commit('workspaces');
      return true;
    }
    const li = at.li + (dir === 'left' ? -1 : 1);
    if (!lanes[li]) return false;
    const undo = await placeInLane([id], li, at.pos, { silent: true });
    toast(`Przeniesiono do kolumny ${li + 1}`, { icon: dir === 'left' ? 'arrowLeft' : 'arrowRight', action: undo, timeout: 2500 });
    return true;
  }
  const top = topLaneOf(id, w);
  if (!top) return false;
  const li = top.li + (dir === 'left' ? -1 : 1);
  if (!lanes[li]) return false;
  await placeInLane([id], li, Infinity);
  return true;
}

/**
 * Gdy kolumny nie mieszczą się na ekranie (tryb „Zachowaj kolumny”): owija siatkę, dodaje strzałki ‹ ›,
 * zanikanie przy krawędziach i przywraca poprzednie przewinięcie.
 */
export function laneScroller(grid, scrollLeft = 0) {
  if (grid.parentElement?.classList.contains('lanes-scroll')) return;
  const wrap = h('div', { class: 'lanes-scroll' });
  grid.replaceWith(wrap);
  const step = (dir) => {
    const lane = grid.querySelector('.lane');
    grid.scrollBy({ left: dir * ((lane?.offsetWidth || 200) + 16), behavior: 'smooth' });
  };
  const left = h('button', { class: 'lanes-arrow l', 'data-tip': 'Poprzednie kolumny', onClick: () => step(-1) }, icon('chevronLeft', 16));
  const right = h('button', { class: 'lanes-arrow r', 'data-tip': 'Kolejne kolumny (albo przewiń w bok; panel boczny B robi miejsce)', onClick: () => step(1) }, icon('chevronRight', 16));
  wrap.append(grid, left, right);
  const update = () => {
    const max = grid.scrollWidth - grid.clientWidth;
    wrap.classList.toggle('more-right', max > 4 && grid.scrollLeft < max - 4);
    wrap.classList.toggle('more-left', grid.scrollLeft > 4);
  };
  grid.addEventListener('scroll', update, { passive: true });
  // kółko myszy z Shift albo gładzik przewija w bok natywnie; tu tylko stan strzałek
  requestAnimationFrame(() => {
    if (scrollLeft) grid.scrollLeft = scrollLeft;
    update();
  });
  new ResizeObserver(update).observe(grid);
}

/* ---------------- Rysowanie ---------------- */

export function renderLanes(w) {
  const lanes = reconcileLanes(w);
  const groups = laneGroups(w);
  if (groups) return renderGroups(w, lanes, groups);
  const root = bm.get(w.rootId);
  if (!root) return emptyState(w);
  const filter = filterActive();
  let any = false;
  const grid = h('div', { class: ['lanes', S.global.showHidden && 'show-hidden'], style: { '--cols': lanes.length } },
    lanes.map((lane, li) => {
      const v = laneView(w, lane, li, lanes.length);
      if (v.querySelector('.row, .lane-folder')) any = true;
      return v;
    }));
  if (filter && !any) return emptySearch();
  if (!filter && !(root.children || []).length && !lanes.some((l) => l.items.length)) return emptyState(w);
  return grid;
}

/** Kilka folderów naraz: każdy z nagłówkiem i własnymi kolumnami, jeden pod drugim. */
function renderGroups(w, lanes, groups) {
  const filter = filterActive();
  let any = false;
  const sections = groups.map((g) => {
    const node = bm.get(g);
    if (!node) return null;
    const key = 'grp:' + g;
    const collapsed = !!w.collapsed[key] && !filter;
    const idx = lanes.map((_, i) => i).filter((i) => lanes[i].group === g);
    const toggle = () => {
      if (w.collapsed[key]) delete w.collapsed[key];
      else w.collapsed[key] = true;
      commit('workspaces');
    };
    const meta = getMeta(g);
    const head = h('div', {
      class: ['lane-group-head', collapsed && 'collapsed'],
      tabindex: 0,
      'data-drop': 'folder',
      'data-folder-id': g,
      'data-tip': collapsed ? 'Rozwiń sekcję' : 'Zwiń sekcję',
      onClick: toggle,
      onKeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } },
    },
    meta.icon ? nodeIcon(node, 16) : icon('folder', 16, 'folder-ico'),
    h('span', { class: 'lg-title' }, bm.folderTitle(node)),
    h('span', { class: 'count' }, String(bm.countIn(node))),
    h('span', {
      class: 'lg-cols',
      'data-tip': 'Kolumny w tej sekcji',
      onClick: (e) => e.stopPropagation(),
      onKeydown: (e) => e.stopPropagation(),
    }, h('span', { class: 'lg-cols-label' }, 'Kolumny'), stepper(idx.length, 1, 8, (v) => setGroupCols(w, g, v))),
    icon('chevronDown', 15, 'lf-chev'));
    let grid = null;
    if (!collapsed) {
      let hit = false;
      grid = h('div', { class: ['lanes', S.global.showHidden && 'show-hidden'], style: { '--cols': idx.length } },
        idx.map((li) => {
          const v = laneView(w, lanes[li], li, lanes.length);
          if (v.querySelector('.row, .lane-folder')) hit = true;
          return v;
        }));
      if (filter && !hit) return null;
      any ||= hit;
    } else if (filter) return null;
    return h('section', { class: 'lane-group', 'data-group': g }, head, grid);
  });
  if (filter && !any) return emptySearch();
  return h('div', { class: 'lane-groups' }, sections);
}

function sortedItems(w, items) {
  if (w.sort.mode === 'manual') return items;
  const virt = items.filter(isV);
  const nodes = sortNodes(items.filter((x) => !isV(x)).map((id) => bm.get(id)).filter(Boolean)).map((n) => n.id);
  return [...virt, ...nodes];
}

function laneView(w, lane, li, total) {
  const filter = filterActive();
  const captions = w.board.captions;
  const blocks = [];
  sortedItems(w, lane.items).forEach((id) => {
    const pos = lane.items.indexOf(id);
    if (isW(id)) {
      const wd = w.widgets.find((x) => 'w:' + x.id === id);
      if (wd && !filter) blocks.push(asLaneItem(widgetCard(wd, -1, { board: { li, pos } }), li, pos));
      return;
    }
    if (isV(id)) {
      const b = virtualBlock(w, id, li, pos);
      if (b) blocks.push(b);
      return;
    }
    const n = bm.get(id);
    if (!n || isHidden(id)) return;
    if (n.url) {
      if (filter && !matches(n)) return;
      blocks.push(laneBookmark(n, li, pos, captions));
    } else {
      const b = folderBlock(w, n, li, pos, captions);
      if (b) blocks.push(b);
    }
  });

  const pill = h('button', {
    class: ['lane-pill', (lane.name || lane.icon) && 'named'],
    draggable: 'true',
    'data-drag-lane': li,
    'data-tip': lane.name ? 'Opcje kolumny „' + lane.name + '”' : 'Opcje kolumny (nazwa, kolor, przesuwanie)',
    onClick: (e) => laneMenu(li, e.currentTarget),
    onContextmenu: (e) => { e.preventDefault(); laneMenu(li, e.currentTarget); },
  },
  lane.icon ? (lane.icon.startsWith('data:') ? h('img', { class: 'lane-ico', src: lane.icon, width: 14, height: 14 }) : h('span', { class: 'emoji' }, lane.icon)) : null,
  lane.name ? h('span', { class: 'lane-name' }, lane.name) : null,
  icon('moreH', 15));

  const body = h('div', { class: 'lane-body', 'data-drop': 'lane', 'data-lane': li },
    blocks.length ? blocks : filter ? null : h('div', { class: 'lane-empty' }, icon('plus', 14), 'Przeciągnij tu zakładki'));

  return h('div', {
    class: ['lane', lane.color && 'colored'],
    'data-lane-idx': li,
    style: lane.color ? { '--lane-color': lane.color } : null,
  }, h('div', { class: 'lane-head' }, pill), body, ...laneEdges(w, lane, li));
}

/** Paski po bokach kolumny (widoczne tylko w trakcie przeciągania): upuszczenie tworzy w tym miejscu nową kolumnę. */
function laneEdges(w, lane, li) {
  const lanes = w.lanes || [];
  const same = (i) => lanes[i] && lanes[i].group === lane.group;
  const edge = (side, at) => h('div', { class: ['lane-edge', side], 'data-drop': 'lanegap', 'data-gap-at': at, 'data-group': lane.group || '', 'data-tip': 'Upuść, żeby utworzyć nową kolumnę' });
  return [same(li - 1) ? null : edge('left', li), edge('right', li + 1)];
}

function asLaneItem(el, li, pos) {
  el.classList.add('lane-item');
  el.dataset.drop = 'laneitem';
  el.dataset.lane = li;
  el.dataset.pos = pos;
  return el;
}

function laneBookmark(n, li, pos, captions) {
  return asLaneItem(bookmarkRow(n, { captions }), li, pos);
}

function folderBlock(w, n, li, pos, captions) {
  const filter = filterActive();
  const collapsed = !!w.collapsed[n.id] && !filter;
  const meta = getMeta(n.id);
  let kids;
  if (filter) {
    kids = bm.bookmarksIn(n).filter(matches);
    // nazwa folderu pasuje do wyszukiwania – pokaż całą jego zawartość
    if (!kids.length && matches({ ...n, url: ' ', title: bm.folderTitle(n) })) kids = bm.bookmarksIn(n).filter((b) => !isHidden(b.id));
    if (!kids.length) return null;
  } else {
    kids = sortNodes(n.children || []);
  }
  const toggle = () => {
    if (w.collapsed[n.id]) {
      delete w.collapsed[n.id];
      markAnim('lf:' + n.id);
    } else w.collapsed[n.id] = true;
    commit('workspaces');
  };
  const head = h('div', {
    class: ['lane-folder', collapsed && 'collapsed'],
    tabindex: 0,
    'data-folder-id': n.id,
    onClick: (e) => {
      if (e.target.closest('button')) return;
      if (ui.selectMode) return toggleSelect(n.id);
      toggle();
    },
    onKeydown: (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggle(); } },
  },
  meta.icon ? nodeIcon(n, 15) : icon('folder', 15, 'folder-ico'),
  h('span', { class: 'lf-title', title: bm.folderTitle(n) }, hl(bm.folderTitle(n))),
  h('span', { class: 'count' }, String(bm.countIn(n))),
  h('span', { class: 'lf-tools' },
    h('button', { class: 'icon-btn sm', 'data-tip': 'Otwórz w galerii', onClick: () => { w.view = 'gallery'; commit('workspaces'); openFolder(n.id); } }, icon('grid', 14)),
    h('button', { class: 'icon-btn sm', 'data-tip': 'Opcje folderu', onClick: (e) => itemMenu(n, e.currentTarget) }, icon('moreV', 14))),
  icon('chevronDown', 14, 'lf-chev'));
  common(head, n);
  asLaneItem(head, li, pos);
  head.dataset.folder = '1';

  const body = collapsed ? null : applyAnim(h('div', { class: 'lane-folder-body', 'data-drop': 'folder', 'data-folder-id': n.id },
    kids.length
      ? kids.map((c) => (c.url ? bookmarkRow(c, { captions, showPath: filter && c.parentId !== n.id }) : folderRow(c, { captions })))
      : h('div', { class: 'empty-sm' }, 'Pusty folder – przeciągnij tu zakładki')), 'lf:' + n.id, 'expand', 340);

  return h('div', {
    class: ['lane-block', meta.color && 'colored'],
    'data-block': n.id,
    style: meta.color ? { '--sec-color': meta.color } : null,
  }, head, body);
}

function virtualBlock(w, key, li, pos) {
  const v = VIRTUAL[key];
  let items = virtualItems(key);
  if (filterActive()) items = items.filter(matches);
  if (filterActive() && !items.length) return null;
  const collapsed = !!w.collapsed[key] && !filterActive();
  const head = h('div', {
    class: ['lane-folder', 'virtual', collapsed && 'collapsed'],
    tabindex: 0,
    draggable: 'true',
    'data-drag-vkey': key,
    'data-drop': 'laneitem',
    'data-lane': li,
    'data-pos': pos,
    onClick: (e) => {
      if (e.target.closest('button')) return;
      if (w.collapsed[key]) delete w.collapsed[key];
      else w.collapsed[key] = true;
      commit('workspaces');
    },
  },
  icon(v.icon, 15, 'folder-ico'),
  h('span', { class: 'lf-title' }, v.title),
  h('span', { class: 'count' }, String(items.length)),
  h('span', { class: 'lf-tools' },
    h('button', { class: 'icon-btn sm', 'data-tip': 'Ukryj tę kolumnę wirtualną', onClick: () => { w.content[v.field] = false; commit('workspaces'); } }, icon('eyeOff', 14))),
  icon('chevronDown', 14, 'lf-chev'));
  const body = collapsed ? null : h('div', { class: 'lane-folder-body' },
    items.length ? items.map((n) => bookmarkRow(n, { captions: w.board.captions })) : h('div', { class: 'empty-sm' }, 'Na razie pusto'));
  return h('div', { class: 'lane-block virtual' }, head, body);
}

/* ---------------- Menu kolumny (pigułka „⋯”) ---------------- */

export function laneMenu(li, anchor) {
  const w = ws();
  const lanes = reconcileLanes(w);
  const lane = lanes[li];
  if (!lane) return;
  let p;
  const name = h('input', { class: 'input', value: lane.name || '', placeholder: 'Nazwa kolumny', maxlength: 40 });
  const saveName = () => {
    const v = name.value.trim();
    if (v !== (lane.name || '')) {
      lane.name = v;
      commit('workspaces');
    }
  };
  name.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') { saveName(); p.close(); }
    if (e.key === 'Escape') p.close();
  });
  const iconBtn = h('button', {
    class: 'icon-btn boxed',
    'data-tip': 'Ikona kolumny',
    onClick: () => {
      saveName();
      iconPicker({ current: lane.icon || '', onPick: (v) => { lane.icon = v || ''; commit('workspaces'); } });
    },
  }, lane.icon && !lane.icon.startsWith('data:') ? h('span', { class: 'emoji', style: { fontSize: '18px' } }, lane.icon) : icon('smile', 18));

  const realIds = lane.items.filter((x) => !isV(x) && bm.get(x));
  const sameGroup = (i) => lanes[i] && lanes[i].group === lane.group;
  const groupCount = lanes.filter((l) => l.group === lane.group).length;
  const urls = realIds.flatMap((id) => { const n = bm.get(id); return n.url ? [n.url] : bm.bookmarksIn(n).map((b) => b.url); });

  const box = h('div', { class: 'col-menu lane-menu' },
    h('div', { class: 'row-gap' }, name, iconBtn),
    h('div', { class: 'cm-sep' }),
    h('div', { class: 'cm-label' }, 'Zarządzaj'),
    h('div', { class: 'cm-grid' },
      h('button', { class: 'btn', disabled: !urls.length, onClick: async () => { p.close(); await bm.openMany(urls, { title: lane.name || 'Kolumna ' + (li + 1) }); } }, icon('external', 15), 'Otwórz wszystkie'),
      h('button', { class: 'btn', onClick: async () => { p.close(); const f = await newFolderDialog(laneHome(lane, w)); if (f && f.parentId === laneHome(lane, w)) placeInLane([f.id], li, Infinity, { silent: true }); } }, icon('folderPlus', 15), 'Nowy folder'),
      h('button', { class: 'btn', onClick: async () => { p.close(); const n = await newBookmarkDialog(laneHome(lane, w)); if (n && n.parentId === laneHome(lane, w)) placeInLane([n.id], li, Infinity, { silent: true }); } }, icon('bookmarkPlus', 15), 'Nowa zakładka'),
      h('button', { class: 'btn', onClick: () => { p.close(); addWidget('notes', { board: true, li }); } }, icon('note', 15), 'Nowa notatka')),
    h('div', { class: 'cm-sep' }),
    h('div', { class: 'cm-label' }, 'Kolor kolumny'),
    colorDots(FOLDER_COLORS, lane.color || '', (c) => { lane.color = c || ''; commit('workspaces'); }, { none: true, custom: true }),
    h('div', { class: 'cm-sep' }),
    h('div', { class: 'cm-cols' },
      h('div', null, h('div', { class: 'cm-label' }, 'Ułóż'),
        h('div', { class: 'seg' },
          h('button', { class: 'seg-btn', disabled: !sameGroup(li - 1), 'data-tip': 'Przesuń kolumnę w lewo', onClick: () => { saveName(); p.close(); moveLane(li, li - 1); } }, icon('chevronLeft', 15)),
          h('button', { class: 'seg-btn', disabled: !sameGroup(li + 1), 'data-tip': 'Przesuń kolumnę w prawo', onClick: () => { saveName(); p.close(); moveLane(li, li + 1); } }, icon('chevronRight', 15)))),
      h('div', null, h('div', { class: 'cm-label' }, 'Dodaj kolumnę'),
        h('div', { class: 'seg' },
          h('button', { class: 'seg-btn', disabled: groupCount >= 8, onClick: () => { saveName(); p.close(); addLane(li, lane.group); } }, icon('plus', 14), 'Lewo'),
          h('button', { class: 'seg-btn', disabled: groupCount >= 8, onClick: () => { saveName(); p.close(); addLane(li + 1, lane.group); } }, icon('plus', 14), 'Prawo')))),
    h('div', { class: 'ip-foot lane-foot' },
      h('button', { class: 'btn danger wide', disabled: groupCount <= 1, onClick: () => { saveName(); p.close(); deleteLane(li); } },
        icon('trash', 16), h('span', { class: 'grow', style: { textAlign: 'left' } }, 'Usuń kolumnę'), h('kbd', null, 'Del'))));
  box.addEventListener('keydown', (e) => {
    if (/INPUT/.test(e.target.tagName)) return;
    if (e.key === 'Delete' && groupCount > 1) { e.preventDefault(); e.stopPropagation(); p.close(); deleteLane(li); }
  });
  p = popover(anchor, box, { placement: 'bottom-center', onClose: saveName });
  return p;
}

export function moveLane(from, to) {
  const w = ws();
  const lanes = reconcileLanes(w);
  if (to < 0 || to >= lanes.length || from === to || lanes[from].group !== lanes[to].group) return;
  const [l] = lanes.splice(from, 1);
  lanes.splice(to, 0, l);
  w.lanes = lanes;
  markAnim('lane:' + l.id);
  commit('workspaces');
}

export function addLane(at, group) {
  const w = ws();
  const lanes = reconcileLanes(w);
  if (group === undefined) group = (lanes[at - 1] || lanes[at])?.group;
  if (lanes.filter((x) => x.group === group).length >= 8) return toast('Maksymalnie 8 kolumn.');
  const l = newLane();
  if (group) l.group = group;
  lanes.splice(at, 0, l);
  w.lanes = lanes;
  if (!group) w.board.cols = lanes.length;
  markAnim('lane:' + l.id);
  commit('workspaces');
}

/** Usuwa kolumnę: pustą od razu; z zawartością – pyta, czy przenieść ją do sąsiedniej kolumny, czy wyrzucić do kosza. */
export function deleteLane(li) {
  const w = ws();
  const lanes = reconcileLanes(w);
  const lane = lanes[li];
  const same = lanes.map((_, i) => i).filter((i) => lanes[i].group === lane?.group);
  if (!lane || same.length <= 1) return;
  const before = JSON.parse(JSON.stringify(lanes));
  const beforeCols = w.board.cols;
  const restore = () => { w.lanes = before; w.board.cols = beforeCols; commit('workspaces'); };
  const drop = () => {
    lanes.splice(li, 1);
    w.lanes = lanes;
    if (!lane.group) w.board.cols = lanes.length;
  };
  const real = lane.items.filter((x) => !isV(x) && bm.get(x));
  // indeks sąsiedniej kolumny z tej samej sekcji – już po usunięciu kolumny li
  const neighbourAfterDrop = () => { const nb = same[same.indexOf(li) - 1] ?? same[same.indexOf(li) + 1]; return nb > li ? nb - 1 : nb; };
  const label = lane.name ? `„${lane.name}”` : `nr ${li + 1}`;
  if (!real.length) {
    const virt = lane.items.filter(isV);
    drop();
    if (virt.length) lanes[neighbourAfterDrop()].items.push(...virt);
    commit('workspaces');
    toast(`Usunięto kolumnę ${label}`, { icon: 'trash', action: undoable('usunięcie kolumny', restore) });
    return;
  }
  const count = real.reduce((a, id) => a + (bm.get(id).url ? 1 : 1 + bm.countIn(bm.get(id))), 0);
  const m = modal({
    title: `Usunąć kolumnę ${label}?`,
    width: 460,
    body: h('p', { class: 'confirm-text' }, `W kolumnie jest ${nItems(real.length)} (razem ${count} zakładek i folderów). Możesz przenieść je do sąsiedniej kolumny albo usunąć razem z kolumną – trafią do kosza.`),
    footer: [
      h('button', { class: 'btn ghost', onClick: () => m.close() }, 'Anuluj'),
      h('button', { class: 'btn', onClick: () => {
        m.close();
        const items = lane.items;
        drop();
        const target = lanes[neighbourAfterDrop()];
        target.items.push(...items);
        markAnims('flash:', items);
        commit('workspaces');
        toast(`Zawartość przeniesiona do sąsiedniej kolumny`, { icon: 'columns', action: undoable('usunięcie kolumny', restore) });
      } }, icon('columns', 15), 'Przenieś zawartość'),
      h('button', { class: 'btn danger-solid', onClick: async () => {
        m.close();
        const virt = lane.items.filter(isV);
        drop();
        if (virt.length) lanes[neighbourAfterDrop()].items.push(...virt);
        commit('workspaces');
        await deleteWithUndo(real);
      } }, icon('trash', 15), 'Usuń z zawartością'),
    ],
  });
}

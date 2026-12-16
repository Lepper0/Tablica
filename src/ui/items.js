// Elementy zakładek: wiersze, karty, kafelki, menu i otwieranie.

import { h } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { S, ws, commit, getMeta, setMeta } from '../lib/store.js';
import * as bm from '../lib/bm.js';
import { domain, favicon, copyText, nItems } from '../lib/util.js';
import { ui, rerender, markAnim, applyAnim } from '../app.js';
import { openMenu, toast, confirmDialog } from './kit.js';
import {
  editNodeDialog, tagsDialog, commentDialog, nodeIconPicker, colorPicker, reminderDialog,
  moveDialog, deleteWithUndo, newBookmarkDialog, newFolderDialog, tagsOf, reminderFor,
} from './dialogs.js';
import { sortFolder } from './tidy.js';
import { itemPopover } from './itemPop.js';

/* ---------------- Filtrowanie i sortowanie ---------------- */

export function queryWords() {
  return ui.query.trim().toLowerCase().split(/\s+/).filter(Boolean);
}

export function filterActive() {
  const g = S.global;
  return queryWords().length > 0 || !!g.tagFilter || !!g.colorFilter || !!g.favFilter;
}

/** Ile filtrów (poza wyszukiwaniem) jest włączonych. */
export const activeFilterCount = () => [S.global.tagFilter, S.global.colorFilter, S.global.favFilter].filter(Boolean).length;

/** Wyłącza filtry tagu, koloru i ulubionych (wyszukiwanie zostaje). */
export function clearFilters() {
  S.global.tagFilter = null;
  S.global.colorFilter = null;
  S.global.favFilter = false;
  commit('global');
}

/** Nazwy kolorów (kolejność jak FOLDER_COLORS) – do filtra i palety. */
export const COLOR_NAMES = ['czerwony', 'pomarańczowy', 'żółty', 'limonkowy', 'zielony', 'morski', 'niebieski', 'fioletowy', 'różowy', 'brązowy', 'szary'];

/** Element schowany z tablicy (Ukryj / H). Pokazywany tylko, gdy włączono „Pokazuj ukryte”. */
export function isHidden(id) {
  return !S.global.showHidden && !!getMeta(id).hidden;
}

export function matches(node) {
  if (!node.url) return false;
  if (isHidden(node.id)) return false;
  const meta = getMeta(node.id);
  if (S.global.tagFilter && !(meta.tags || []).includes(S.global.tagFilter)) return false;
  if (S.global.colorFilter && (meta.color || '').toLowerCase() !== S.global.colorFilter.toLowerCase()) return false;
  if (S.global.favFilter && !meta.fav) return false;
  const words = queryWords();
  if (!words.length) return true;
  const tagNames = tagsOf(node.id).map((t) => '#' + t.name.toLowerCase()).join(' ');
  const hay = ((node.title || '') + ' ' + node.url + ' ' + (meta.comment || '') + ' ' + tagNames).toLowerCase();
  return words.every((w) => hay.includes(w));
}

/** Tekst z podświetlonymi fragmentami pasującymi do wyszukiwania. */
export function hl(text) {
  const words = queryWords().filter((w) => !w.startsWith('#'));
  if (!words.length || !text) return text;
  const esc = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).sort((a, b) => b.length - a.length);
  const re = new RegExp('(' + esc.join('|') + ')', 'gi');
  const parts = String(text).split(re);
  if (parts.length === 1) return text;
  return parts.map((p, i) => (i % 2 ? h('mark', null, p) : p));
}

export function sortNodes(list, sort = ws().sort) {
  list = list.filter((n) => !isHidden(n.id));
  if (sort.mode === 'manual') return list;
  const arr = [...list];
  const dir = sort.dir === 'desc' ? -1 : 1;
  arr.sort((a, b) => {
    if (!a.url !== !b.url) return a.url ? 1 : -1;
    if (sort.mode === 'date') return ((a.dateAdded || 0) - (b.dateAdded || 0)) * dir;
    return bm.folderTitle(a).localeCompare(bm.folderTitle(b), 'pl', { sensitivity: 'base', numeric: true }) * dir;
  });
  return arr;
}

/* ---------------- Ikony i odznaki ---------------- */

export function nodeIcon(node, size = 16) {
  const m = getMeta(node.id);
  if (m.icon) {
    if (m.icon.startsWith('data:')) return h('img', { class: 'fav custom', src: m.icon, width: size, height: size, alt: '' });
    return h('span', { class: 'fav emoji', style: { fontSize: Math.round(size * 0.95) + 'px' } }, m.icon);
  }
  if (!node.url) return icon('folder', size, 'fav folder-ico');
  return h('img', { class: 'fav', src: favicon(node.url, size > 16 ? 64 : 32), width: size, height: size, alt: '', loading: 'lazy', decoding: 'async', draggable: 'false', onError: (e) => e.currentTarget.replaceWith(letterIcon(node.url, size)) });
}

const LETTER_COLORS = ['#ef4444', '#f97316', '#eab308', '#22c55e', '#14b8a6', '#3b82f6', '#8b5cf6', '#ec4899', '#0ea5e9', '#64748b'];

/** Zastępcza ikona: pierwsza litera domeny na kolorowym tle. */
export function letterIcon(url, size = 16) {
  const d = domain(url) || '?';
  let hsh = 0;
  for (const ch of d) hsh = (hsh * 31 + ch.charCodeAt(0)) | 0;
  return h('span', { class: 'fav letter', style: { width: size + 'px', height: size + 'px', fontSize: Math.round(size * 0.62) + 'px', background: LETTER_COLORS[Math.abs(hsh) % LETTER_COLORS.length] } }, d[0].toUpperCase());
}

function badges(node) {
  const m = getMeta(node.id);
  const out = [];
  if (m.hidden) out.push(h('span', { class: 'badge', 'data-tip': 'Ukryty – widoczny, bo włączono „Pokazuj ukryte”' }, icon('eyeOff', 12)));
  if (m.fav) out.push(h('span', { class: 'badge fav', 'data-tip': 'Ulubione' }, icon('star', 12)));
  const tags = tagsOf(node.id);
  if (tags.length) out.push(h('span', { class: 'tag-dots', 'data-tip': tags.map((t) => '#' + t.name).join(' ') }, tags.slice(0, 4).map((t) => h('i', { style: { background: t.color } }))));
  if (m.comment) out.push(h('span', { class: 'badge', 'data-tip': m.comment }, icon('comment', 12)));
  const r = node.url && reminderFor(node.id);
  if (r) out.push(h('span', { class: 'badge accent', 'data-tip': 'Przypomnienie: ' + new Date(r.when).toLocaleString('pl-PL') }, icon('bell', 12)));
  if (node.url && ui.openIds.has(node.url)) out.push(h('span', { class: 'open-dot', 'data-tip': 'Otwarta w karcie' }));
  return out.length ? h('span', { class: 'badges' }, out) : null;
}

function caption(node) {
  if (node.url) return domain(node.url);
  return nItems(bm.countIn(node));
}

/* ---------------- Klikanie / otwieranie ---------------- */

export function toggleSelect(id) {
  if (ui.selection.has(id)) ui.selection.delete(id);
  else {
    ui.selection.add(id);
    markAnim('sel:' + id);
  }
  rerender();
}

function handleOpen(e, node) {
  if (ui.selectMode) {
    e.preventDefault();
    toggleSelect(node.id);
    return;
  }
  bm.recordVisit(node.id);
  const special = /^(chrome|brave|edge|about|file|javascript|view-source):/i.test(node.url);
  if (e.metaKey || e.ctrlKey || e.button === 1) {
    if (special) { e.preventDefault(); bm.openUrl(node.url, 'bg'); }
    return; // przeglądarka sama otworzy w tle
  }
  if (e.shiftKey) {
    e.preventDefault();
    bm.openUrl(node.url, 'window');
    return;
  }
  if (S.global.newTab) {
    e.preventDefault();
    bm.openUrl(node.url, 'tab');
    return;
  }
  if (special) {
    e.preventDefault();
    bm.openUrl(node.url, 'current');
  }
}

export function common(el, node, { orient = 'v' } = {}) {
  el.dataset.id = node.id;
  el.dataset.parent = node.parentId;
  el.dataset.index = node.index;
  el.dataset.drop = 'item';
  el.dataset.orient = orient;
  if (!node.url) el.dataset.folder = '1';
  if (!bm.isRootLevel(node)) {
    el.draggable = true;
    el.dataset.dragId = node.id;
  }
  if (ui.selection.has(node.id)) el.classList.add('selected');
  applyAnim(el, 'flash:' + node.id, 'flash', 1600);
  const m = getMeta(node.id);
  if (m.hidden) el.classList.add('is-hidden');
  if (m.color) {
    el.style.setProperty('--item-color', m.color);
    el.classList.add('tinted');
  }
  if (m.comment && !el.title) el.title = m.comment;
  el.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    e.stopPropagation();
    itemMenu(node, { x: e.clientX, y: e.clientY });
  });
  el.addEventListener('mouseenter', () => (ui.hoverId = node.id));
  el.addEventListener('focus', () => (ui.focusId = node.id));
  el.addEventListener('blur', () => { if (ui.focusId === node.id) setTimeout(() => { if (!document.activeElement?.closest?.('[data-id]')) ui.focusId = null; }); });
  el.addEventListener('mouseleave', () => { if (ui.hoverId === node.id) ui.hoverId = null; });
  return el;
}

function checkbox(node) {
  if (!ui.selectMode) return null;
  const on = ui.selection.has(node.id);
  const box = h('span', { class: ['cbox', on && 'on'] }, on ? icon('check', 12) : null);
  return on ? applyAnim(box, 'sel:' + node.id, 'pop', 300) : box;
}

function moreBtn(node) {
  return h('button', {
    class: 'more',
    'data-tip': 'Więcej',
    onClick: (e) => { e.preventDefault(); e.stopPropagation(); itemMenu(node, e.currentTarget); },
  }, icon('moreV', 15));
}

/* ---------------- Wiersz (tablica, drzewo) ---------------- */

export function bookmarkRow(node, { captions = false, showPath = false } = {}) {
  const a = h('a', {
    class: 'row bm',
    href: node.url,
    target: S.global.newTab ? '_blank' : null,
    onClick: (e) => handleOpen(e, node),
    onAuxclick: (e) => { if (e.button === 1) bm.recordVisit(node.id); },
  },
  checkbox(node),
  nodeIcon(node, 16),
  h('span', { class: 'row-text' },
    h('span', { class: 'label' }, hl(node.title || node.url)),
    captions || showPath ? h('span', { class: 'caption' }, showPath ? pathLabel(node) : hl(caption(node))) : null),
  badges(node),
  moreBtn(node));
  if (!S.global.tooltips) a.title = node.title + '\n' + node.url;
  return common(a, node);
}

function pathLabel(node) {
  return bm.pathTo(node.parentId).slice(1).map((n) => bm.folderTitle(n)).join(' › ') || domain(node.url);
}

export function folderRow(node, { captions = false, depth = 0 } = {}) {
  const w = ws();
  const open = !!w.openSubs[node.id];
  const toggleOpen = () => {
    if (w.openSubs[node.id]) delete w.openSubs[node.id];
    else {
      w.openSubs[node.id] = true;
      markAnim('sub:' + node.id);
    }
    commit('workspaces');
  };
  const row = h('div', {
    class: ['row', 'fold', open && 'open'],
    tabindex: 0,
    onClick: (e) => {
      if (ui.selectMode) return toggleSelect(node.id);
      if (e.target.closest('.more')) return;
      toggleOpen();
    },
    onKeydown: (e) => {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); toggleOpen(); }
      else if (e.key === 'ArrowRight' && !open) { e.preventDefault(); e.stopPropagation(); toggleOpen(); }
      else if (e.key === 'ArrowLeft' && open) { e.preventDefault(); e.stopPropagation(); toggleOpen(); }
    },
  },
  checkbox(node),
  icon('chevronRight', 14, 'chev'),
  nodeIcon(node, 16),
  h('span', { class: 'row-text' }, h('span', { class: 'label' }, hl(bm.folderTitle(node))), captions ? h('span', { class: 'caption' }, caption(node)) : null),
  h('span', { class: 'count' }, String(bm.countIn(node))),
  badges(node),
  moreBtn(node));
  common(row, node);
  const box = h('div', { class: 'fold-wrap' }, row);
  if (open) {
    const kids = sortNodes(node.children || []);
    box.appendChild(applyAnim(h('div', { class: 'sub', 'data-drop': 'folder', 'data-folder-id': node.id },
      kids.length ? kids.map((c) => (c.url ? bookmarkRow(c, { captions }) : folderRow(c, { captions, depth: depth + 1 }))) : h('div', { class: 'empty-sm' }, 'Pusty folder')), 'sub:' + node.id, 'expand', 320));
  }
  return box;
}

/* ---------------- Karta (galeria) ---------------- */

export function card(node, { captions = false, list = false, onOpenFolder } = {}) {
  const isF = !node.url;
  let el;
  if (isF) {
    const kids = (node.children || []).filter((c) => c.url).slice(0, list ? 0 : 8);
    const subs = (node.children || []).filter((c) => !c.url).length;
    el = h('div', {
      class: ['card', 'folder', list && 'list'],
      tabindex: 0,
      onClick: (e) => {
        if (e.target.closest('.more')) return;
        if (ui.selectMode) return toggleSelect(node.id);
        onOpenFolder?.(node.id);
      },
      onKeydown: (e) => { if (e.key === 'Enter') onOpenFolder?.(node.id); },
    },
    checkbox(node),
    list ? null : h('div', { class: 'card-preview' },
      kids.length ? kids.map((k) => h('span', { class: 'mini' }, nodeIcon(k, 16))) : h('span', { class: 'mini' }, icon('folder', 16)),
      subs && kids.length < 8 ? h('span', { class: 'mini more-n' }, icon('folder', 14)) : null),
    h('div', { class: 'card-foot' },
      list ? nodeIcon(node, 18) : (getMeta(node.id).icon ? nodeIcon(node, 15) : icon('folder', 15, 'folder-ico')),
      h('span', { class: 'row-text' }, h('span', { class: 'label' }, hl(bm.folderTitle(node))), captions ? h('span', { class: 'caption' }, caption(node)) : null),
      badges(node),
      moreBtn(node)));
  } else {
    el = h('a', {
      class: ['card', list && 'list'],
      href: node.url,
      target: S.global.newTab ? '_blank' : null,
      onClick: (e) => { if (e.target.closest('.more')) { e.preventDefault(); return; } handleOpen(e, node); },
      onAuxclick: (e) => { if (e.button === 1) bm.recordVisit(node.id); },
    },
    checkbox(node),
    list ? null : h('div', { class: 'card-icon' }, nodeIcon(node, 22)),
    h('div', { class: 'card-foot' },
      list ? nodeIcon(node, 18) : null,
      h('span', { class: 'row-text' }, h('span', { class: 'label' }, hl(node.title || node.url)), captions ? h('span', { class: 'caption' }, hl(caption(node))) : null),
      badges(node),
      moreBtn(node)));
  }
  return common(el, node, { orient: 'h' });
}

/* ---------------- Kafelek (widok wyśrodkowany) ---------------- */

export function tile(node, { captions = false, onOpenFolder } = {}) {
  const isF = !node.url;
  const inner = [
    checkbox(node),
    h('div', { class: 'tile-icon' }, isF && !getMeta(node.id).icon ? icon('folder', 22, 'folder-ico') : nodeIcon(node, 24)),
    h('span', { class: 'label' }, hl(isF ? bm.folderTitle(node) : node.title || domain(node.url))),
    captions ? h('span', { class: 'caption' }, caption(node)) : null,
    badges(node),
    moreBtn(node),
  ];
  const el = isF
    ? h('div', { class: 'tile folder', tabindex: 0, onClick: (e) => { if (e.target.closest('.more')) return; if (ui.selectMode) return toggleSelect(node.id); onOpenFolder?.(node.id); } }, inner)
    : h('a', { class: 'tile', href: node.url, target: S.global.newTab ? '_blank' : null, onClick: (e) => { if (e.target.closest('.more')) { e.preventDefault(); return; } handleOpen(e, node); } }, inner);
  return common(el, node, { orient: 'h' });
}

/* ---------------- Menu elementu ---------------- */

export async function openAllIn(folderId, { newWindow = false } = {}) {
  const n = bm.get(folderId);
  if (!n) return;
  const urls = (n.children || []).filter((c) => c.url).map((c) => c.url);
  const all = urls.length ? urls : bm.bookmarksIn(n).map((b) => b.url);
  if (!all.length) return toast('Ten folder jest pusty.');
  if (all.length > 20 && !(await confirmDialog({ title: 'Dużo kart', message: `Otworzyć ${all.length} kart?`, ok: 'Otwórz' }))) return;
  await bm.openMany(all, { title: bm.folderTitle(n), newWindow });
}

export function togglePin(id) {
  const p = S.global.pinned;
  if (p.includes(id)) S.global.pinned = p.filter((x) => x !== id);
  else p.push(id);
  commit('global');
}

export function itemMenu(node, anchor, opts = {}) {
  const id = node.id;
  const root = bm.isRootLevel(node);
  const sel = ui.selection.has(id) && ui.selection.size > 1 ? [...ui.selection] : [id];
  const multi = sel.length > 1;
  // pojedynczy element: okienko z edycją i wszystkimi opcjami; kilka zaznaczonych: zwykłe menu zbiorcze
  if (!multi) return itemPopover(node, anchor, opts);
  const pinned = S.global.pinned.includes(id);
  const items = node.url
    ? [
        { icon: 'external', label: 'Otwórz w nowej karcie', run: () => { bm.recordVisit(id); bm.openUrl(node.url, 'tab'); } },
        { icon: 'arrowDown', label: 'Otwórz w tle', run: () => bm.openUrl(node.url, 'bg') },
        { icon: 'windowNew', label: 'Otwórz w nowym oknie', run: () => bm.openUrl(node.url, 'window') },
        { icon: 'incognito', label: 'Otwórz w trybie prywatnym', run: () => bm.openUrl(node.url, 'incognito') },
        '-',
        { icon: 'edit', label: 'Edytuj…', run: () => editNodeDialog(id) },
        { icon: 'pin', label: pinned ? 'Odepnij z paska' : 'Przypnij do paska', run: () => togglePin(id) },
        { icon: 'tag', label: 'Tagi…', run: () => tagsDialog(sel) },
        { icon: 'comment', label: 'Komentarz…', run: () => commentDialog(id) },
        { icon: 'smile', label: 'Ikona…', run: () => nodeIconPicker(id) },
        { icon: 'bell', label: 'Przypomnij…', run: () => reminderDialog({ title: node.title, url: node.url, bookmarkId: id }) },
        { icon: 'copy', label: 'Kopiuj link', run: async () => { await copyText(node.url); toast('Skopiowano link', { icon: 'check' }); } },
        { icon: 'move', label: multi ? `Przenieś zaznaczone (${sel.length})…` : 'Przenieś do…', run: () => moveDialog(sel) },
        { icon: 'checkSquare', label: ui.selection.has(id) ? 'Odznacz' : 'Zaznacz', run: () => { ui.selectMode = true; toggleSelect(id); } },
        '-',
        { icon: 'trash', label: multi ? `Usuń zaznaczone (${sel.length})` : 'Usuń', kbd: 'Del', danger: true, run: () => deleteWithUndo(sel) },
      ]
    : [
        { icon: 'external', label: `Otwórz wszystkie (${bm.countIn(node)})`, run: () => openAllIn(id) },
        { icon: 'windowNew', label: 'Otwórz wszystkie w nowym oknie', run: () => openAllIn(id, { newWindow: true }) },
        '-',
        { icon: 'bookmarkPlus', label: 'Nowa zakładka tutaj…', run: () => newBookmarkDialog(id) },
        { icon: 'folderPlus', label: 'Nowy podfolder…', run: () => newFolderDialog(id) },
        '-',
        { icon: 'edit', label: 'Zmień nazwę…', disabled: root, run: () => editNodeDialog(id) },
        { icon: 'smile', label: 'Ikona…', run: () => nodeIconPicker(id) },
        { icon: 'palette', label: 'Kolor…', run: () => colorPicker(id) },
        { icon: 'tag', label: 'Tagi…', run: () => tagsDialog(sel) },
        { icon: 'comment', label: 'Komentarz…', run: () => commentDialog(id) },
        { icon: 'sort', label: 'Sortuj A→Z', run: () => sortFolder(id, 'name') },
        { icon: 'sort', label: 'Sortuj według strony', run: () => sortFolder(id, 'site') },
        { icon: 'sort', label: 'Sortuj według daty', run: () => sortFolder(id, 'date') },
        { icon: 'move', label: 'Przenieś do…', disabled: root, run: () => moveDialog(sel) },
        '-',
        { icon: 'trash', label: 'Usuń folder', kbd: 'Del', danger: true, disabled: root, run: () => deleteWithUndo(sel) },
      ];
  return openMenu(anchor, items, opts);
}

export function clearSelection() {
  ui.selection.clear();
  ui.selectMode = false;
  rerender();
}

export { setMeta };

/** Elementy (zakładki i foldery z całą zawartością) jako zagnieżdżona lista Markdown. */
export function treeText(nodes) {
  const lines = [];
  const walk = (n, depth) => {
    const pad = '  '.repeat(depth);
    if (n.url) lines.push(`${pad}- [${(n.title || n.url).replace(/[[\]]/g, '')}](${n.url})`);
    else {
      lines.push(`${pad}- **${bm.folderTitle(n)}**`);
      for (const c of n.children || []) if (!isHidden(c.id) || S.global.showHidden) walk(c, depth + 1);
    }
  };
  for (const n of nodes) walk(n, 0);
  return lines.join('\n');
}

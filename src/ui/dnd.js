// Przeciąganie: zakładki/foldery (prawdziwe przenoszenie), sekcje tablicy (układ), linki z zewnątrz.

import { $$, h } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { nodeIcon } from './items.js';
import { S, ws, commit } from '../lib/store.js';
import * as bm from '../lib/bm.js';
import { ui } from '../app.js';
import { toast } from './kit.js';
import { moveUndo } from './dialogs.js';
import { placeInLane, moveLane, addLane, reconcileLanes, laneHome } from './lanes.js';

let drag = null; // { type: 'node', ids } | { type: 'section', key }
let mark = null; // { el, pos }
let spring = null; // { el, t } – otwieranie zamkniętego folderu po przytrzymaniu nad nim

/** Klasa na <body> w trakcie przeciągania – pokazuje paski „nowa kolumna”. */
const dndOn = (on) => document.body.classList.toggle('dnd-on', on);

function cancelSpring() {
  if (spring) clearTimeout(spring.t);
  spring = null;
}

/** Przytrzymanie nad zwiniętym folderem w kolumnie otwiera go (po 0,7 s). */
function armSpring(t) {
  const el = t.el;
  if (t.pos !== 'into' || !el.dataset.folder) return cancelSpring();
  const id = el.dataset.folderId || el.dataset.id;
  const w = ws();
  const closedBlock = el.classList.contains('lane-folder') && el.classList.contains('collapsed');
  const closedSub = !el.classList.contains('lane-folder') && el.closest('.lane-folder-body') && !w.openSubs[id];
  if (!id || (!closedBlock && !closedSub)) return cancelSpring();
  if (spring?.el === el) return;
  cancelSpring();
  spring = {
    el,
    t: setTimeout(() => {
      spring = null;
      if (!drag && !document.body.classList.contains('dnd-on')) return;
      if (closedBlock) delete w.collapsed[id];
      else w.openSubs[id] = true;
      commit('workspaces');
    }, 700),
  };
}

function clearMark() {
  $$('.drop-before, .drop-after, .drop-into').forEach((el) => el.classList.remove('drop-before', 'drop-after', 'drop-into'));
  mark = null;
}

function setMark(el, pos) {
  if (mark && mark.el === el && mark.pos === pos) return;
  clearMark();
  el.classList.add('drop-' + pos);
  mark = { el, pos };
}

function external(e) {
  return !drag && [...e.dataTransfer.types].some((t) => t === 'text/uri-list' || t === 'text/x-moz-url');
}

function nodeTarget(e) {
  let t = e.target.closest?.('[data-drop]');
  // cała kolumna jest celem: pasek nad nią, odstępy i pusta przestrzeń pod zawartością
  if (!t) {
    const lane = e.target.closest?.('.lane');
    if (lane) t = lane.querySelector(':scope > .lane-body');
  }
  if (!t) return null;
  const kind = t.dataset.drop;
  if (drag?.type === 'vkey' && kind !== 'laneitem' && kind !== 'lane') return null;
  if (kind === 'item' || kind === 'laneitem') {
    const id = t.dataset.id;
    if (id && drag?.ids?.some((d) => d === id || bm.isInside(id, d))) return null;
    if (!id && drag?.ids?.includes(t.dataset.dragVkey)) return null;
    const r = t.getBoundingClientRect();
    const horiz = t.dataset.orient === 'h';
    const rel = horiz ? (e.clientX - r.left) / r.width : (e.clientY - r.top) / r.height;
    const isFolder = !!t.dataset.folder && drag?.type !== 'vkey';
    let pos;
    // folder: szeroka strefa „do środka”, wąskie paski przed/za
    if (isFolder) pos = rel < 0.18 ? 'before' : rel > 0.82 ? 'after' : 'into';
    else pos = rel < 0.5 ? 'before' : 'after';
    const n = id && bm.get(id);
    if (kind === 'item' && n && bm.isRootLevel(n) && pos !== 'into') pos = 'into';
    return { el: t, pos };
  }
  if (kind === 'lane') {
    // przerwa między elementami kolumny: wstaw przed najbliższym elementem poniżej kursora, inaczej na koniec
    for (const it of t.querySelectorAll(':scope > .lane-item, :scope > .lane-block > .lane-folder')) {
      const r = it.getBoundingClientRect();
      if (e.clientY < r.top + r.height / 2) return { el: it, pos: 'before' };
    }
    return { el: t, pos: 'into' };
  }
  if (kind === 'lanegap') {
    if (drag && drag.type !== 'node' && drag.type !== 'vkey') return null;
    return { el: t, pos: 'into' };
  }
  if (kind === 'folder' || kind === 'ws') {
    const fid = t.dataset.folderId;
    if (!fid) return null;
    if (drag?.ids?.some((d) => d === fid || bm.isInside(fid, d))) return null;
    return { el: t, pos: 'into' };
  }
  return null;
}

function sectionTarget(e) {
  const sec = e.target.closest?.('[data-section]');
  if (sec && sec.dataset.section !== drag.key) {
    const r = sec.getBoundingClientRect();
    return { el: sec, pos: e.clientY - r.top < r.height / 2 ? 'before' : 'after' };
  }
  const col = e.target.closest?.('[data-drop="col"]');
  if (col) return { el: col, pos: 'into' };
  return null;
}

function destination(t) {
  const el = t.el;
  if (el.dataset.drop === 'lanegap') return { newLane: Number(el.dataset.gapAt), group: el.dataset.group || undefined };
  if (el.dataset.drop === 'lane') return { lane: Number(el.dataset.lane), pos: Infinity };
  if (el.dataset.drop === 'laneitem' && t.pos !== 'into') return { lane: Number(el.dataset.lane), pos: Number(el.dataset.pos) + (t.pos === 'after' ? 1 : 0) };
  if (el.dataset.drop === 'laneitem') return { parentId: el.dataset.folderId || el.dataset.id };
  if (t.pos === 'into') return { parentId: el.dataset.folderId || el.dataset.id };
  const index = Number(el.dataset.index) + (t.pos === 'after' ? 1 : 0);
  return { parentId: el.dataset.parent, index };
}

function linksFrom(dt) {
  const raw = dt.getData('text/uri-list') || dt.getData('text/x-moz-url') || '';
  const urls = raw.split(/\r?\n/).filter((l) => l && !l.startsWith('#'));
  let title = '';
  const html = dt.getData('text/html');
  if (html) title = new DOMParser().parseFromString(html, 'text/html').body.textContent.trim().slice(0, 300);
  if (!title) {
    const plain = dt.getData('text/plain');
    if (plain && !/^https?:/i.test(plain)) title = plain.trim().slice(0, 300);
  }
  return urls.map((u, i) => ({ url: u, title: urls.length === 1 && title ? title : u }));
}

export function setupDnD() {
  document.addEventListener('dragstart', (e) => {
    const item = e.target.closest?.('[data-drag-id]');
    const sec = e.target.closest?.('[data-drag-section]');
    const lanePill = e.target.closest?.('[data-drag-lane]');
    const vkey = e.target.closest?.('[data-drag-vkey]');
    if (lanePill) {
      drag = { type: 'lane', from: Number(lanePill.dataset.dragLane) };
      lanePill.closest('.lane')?.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', '');
      ghostImage(e, icon('columns', 16), lanePill.textContent.trim() || 'Kolumna ' + (drag.from + 1), 1);
      return;
    }
    if (vkey) {
      dndOn(true);
      drag = { type: 'vkey', ids: [vkey.dataset.dragVkey] };
      vkey.closest('.lane-block')?.classList.add('dragging');
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', '');
      ghostImage(e, icon('star', 16), vkey.querySelector('.lf-title')?.textContent || '', 1);
      return;
    }
    if (item) {
      dndOn(true);
      const id = item.dataset.dragId;
      const ids = ui.selection.has(id) && ui.selection.size > 1 ? [...ui.selection] : [id];
      drag = { type: 'node', ids };
      item.classList.add('dragging');
      const n = bm.get(id);
      if (n?.url) {
        e.dataTransfer.setData('text/uri-list', n.url);
        e.dataTransfer.setData('text/plain', n.url);
      } else {
        e.dataTransfer.setData('text/plain', n?.title || '');
      }
      e.dataTransfer.effectAllowed = 'copyMove';
      if (ids.length > 1) ids.forEach((x) => document.querySelector(`[data-drag-id="${CSS.escape(x)}"]`)?.classList.add('dragging'));
      if (n) ghostImage(e, n.url ? nodeIcon(n, 16) : icon('folder', 16), bm.folderTitle(n) || n.url, ids.length);
    } else if (sec) {
      drag = { type: 'section', key: sec.dataset.dragSection };
      sec.closest('[data-section]')?.classList.add('dragging');
      ghostImage(e, icon('columns', 16), sec.querySelector('.sec-title')?.textContent || 'Kolumna', 1);
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', '');
    }
  });

  // zakończenie przeciągania także wtedy, gdy przeciągany element zniknął z DOM (np. po otwarciu folderu)
  const endDrag = () => {
    if (!drag && !document.body.classList.contains('dnd-on')) return;
    drag = null;
    cancelSpring();
    dndOn(false);
    stopScroll();
    clearMark();
    $$('.dragging').forEach((el) => el.classList.remove('dragging'));
  };
  document.addEventListener('mousemove', (e) => { if (!e.buttons && (drag || document.body.classList.contains('dnd-on'))) endDrag(); });
  document.addEventListener('dragenter', (e) => { if (external(e)) dndOn(true); });

  document.addEventListener('dragend', () => {
    dndOn(false);
    cancelSpring();
    drag = null;
    stopScroll();
    clearMark();
    $$('.dragging').forEach((el) => el.classList.remove('dragging'));
  });

  document.addEventListener('dragover', (e) => {
    if (!drag && !external(e)) return;
    edgeScroll(e);
    const t = drag?.type === 'section' ? sectionTarget(e) : drag?.type === 'lane' ? laneTarget(e) : nodeTarget(e);
    if (!t) {
      clearMark();
      cancelSpring();
      return;
    }
    e.preventDefault();
    e.dataTransfer.dropEffect = drag ? 'move' : 'copy';
    setMark(t.el, t.pos);
    if (drag?.type === 'node' || !drag) armSpring(t);
  });

  document.addEventListener('dragleave', (e) => {
    if (!e.relatedTarget || !document.contains(e.relatedTarget)) {
      clearMark();
      cancelSpring();
      if (!drag) dndOn(false);  // link z zewnątrz wyjechał poza okno
    }
  });

  document.addEventListener('drop', async (e) => {
    const t = mark;
    const d = drag;
    if (!t) return;
    e.preventDefault();
    clearMark();
    cancelSpring();
    dndOn(false);
    stopScroll();
    drag = null;

    if (d?.type === 'section') {
      moveSection(d.key, t);
      return;
    }
    if (d?.type === 'lane') {
      moveLane(d.from, Number(t.el.dataset.laneIdx));
      return;
    }
    const dest = destination(t);
    if (dest.newLane != null) {
      // upuszczenie na krawędź kolumny: nowa kolumna w tym miejscu
      const w = ws();
      const before = reconcileLanes(w).length;
      addLane(dest.newLane, dest.group);
      if (reconcileLanes(w).length === before) return;  // limit kolumn
      const lane = w.lanes[dest.newLane];
      let ids = d?.ids;
      if (!d) {
        const links = linksFrom(e.dataTransfer);
        if (!links.length) return;
        ids = [];
        await bm.batch(async () => {
          for (const l of links) ids.push((await bm.createBookmark({ parentId: laneHome(lane, w), title: l.title, url: l.url }, { applyTidy: true })).id);
        });
      }
      await placeInLane(ids, dest.newLane, 0, { silent: true });
      toast('Nowa kolumna', { icon: 'columns' });
      return;
    }
    if (dest.lane != null) {
      if (!d) {
        const links = linksFrom(e.dataTransfer);
        if (!links.length) return;
        if (links.length > 1 && t.el.dataset.drop === 'lane') {
          // kilka linków upuszczonych na pustą część kolumny: razem w nowym folderze
          const w = ws();
          const lane = reconcileLanes(w)[dest.lane];
          const d2 = new Date();
          let folder;
          await bm.batch(async () => {
            folder = await bm.createFolder(laneHome(lane, w), `Linki ${d2.toLocaleDateString('pl-PL')} ${d2.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })}`);
            for (const l of links) await bm.createBookmark({ parentId: folder.id, title: l.title, url: l.url }, { applyTidy: true });
          });
          await placeInLane([folder.id], dest.lane, Infinity, { silent: true });
          toast(`Dodano ${links.length} linków w nowym folderze`, { icon: 'folderPlus' });
          return;
        }
        const created = [];
        await bm.batch(async () => {
          for (const l of links) created.push(await bm.createBookmark({ parentId: ws().rootId, title: l.title, url: l.url }, { applyTidy: true }));
        });
        await placeInLane(created.map((c) => c.id), dest.lane, dest.pos, { silent: true });
        toast(links.length > 1 ? `Dodano ${links.length} zakładek` : 'Dodano zakładkę', { icon: 'check' });
        return;
      }
      await placeInLane(d.ids, dest.lane, dest.pos);
      return;
    }
    if (!dest.parentId) return;
    if (!d) {
      const links = linksFrom(e.dataTransfer);
      if (!links.length) return;
      await bm.batch(async () => {
        let idx = dest.index;
        for (const l of links) {
          await bm.createBookmark({ parentId: dest.parentId, title: l.title, url: l.url, index: idx }, { applyTidy: true });
          if (idx != null) idx++;
        }
      });
      toast(links.length > 1 ? `Dodano ${links.length} zakładek` : 'Dodano zakładkę', { icon: 'check' });
      return;
    }
    const before = d.ids.map((id) => bm.get(id)?.parentId);
    const undo = moveUndo(d.ids);
    await bm.moveMany(d.ids, dest);
    const changedFolder = before.some((p) => p !== dest.parentId);
    if (t.el.dataset.drop === 'ws') toast('Przeniesiono do innej przestrzeni', { icon: 'check', action: undo });
    else if (changedFolder) toast(`Przeniesiono do „${bm.folderTitle(bm.get(dest.parentId))}”`, { icon: 'move', action: undo, timeout: 4000 });
  });
}

function laneTarget(e) {
  const lane = e.target.closest?.('.lane');
  if (!lane || Number(lane.dataset.laneIdx) === drag.from) return null;
  return { el: lane, pos: 'into' };
}

function moveSection(key, t) {
  const w = ws();
  if (!w.layout) return;
  const cols = w.layout.map((c) => c.filter((k) => k !== key));
  if (t.pos === 'into') {
    const ci = Number(t.el.dataset.col);
    cols[ci].push(key);
  } else {
    const target = t.el.dataset.section;
    for (const c of cols) {
      const i = c.indexOf(target);
      if (i >= 0) {
        c.splice(t.pos === 'after' ? i + 1 : i, 0, key);
        break;
      }
    }
  }
  w.layout = cols;
  commit('workspaces');
}

/* ---------------- Obrazek przeciągania ---------------- */

function ghostImage(e, ico, title, count) {
  const ghost = h('div', { class: 'drag-ghost' },
    h('span', { class: 'dg-ico' }, ico),
    h('span', { class: 'dg-title' }, title),
    count > 1 ? h('span', { class: 'dg-count' }, String(count)) : null);
  document.body.appendChild(ghost);
  try {
    e.dataTransfer.setDragImage(ghost, 18, 18);
  } catch {
    /* niektóre przeglądarki nie pozwalają */
  }
  setTimeout(() => ghost.remove(), 0);
}

/* ---------------- Przewijanie przy krawędzi ---------------- */

let scrollRaf = 0;
let scrollV = 0;
let scrollEl = null;

function edgeScroll(e) {
  const el = e.target.closest?.('#stage, .side-body') || document.getElementById('stage');
  const r = el.getBoundingClientRect();
  const zone = 70;
  let v = 0;
  if (e.clientY < r.top + zone) v = -Math.ceil((r.top + zone - e.clientY) / 5);
  else if (e.clientY > r.bottom - zone) v = Math.ceil((e.clientY - (r.bottom - zone)) / 5);
  scrollV = v;
  scrollEl = el;
  if (v && !scrollRaf) {
    const tick = () => {
      if (!scrollV || !scrollEl) { scrollRaf = 0; return; }
      scrollEl.scrollTop += scrollV;
      scrollRaf = requestAnimationFrame(tick);
    };
    scrollRaf = requestAnimationFrame(tick);
  }
}

function stopScroll() {
  scrollV = 0;
  scrollEl = null;
}

export function isDragging() {
  return !!drag;
}

export { S };

// Start aplikacji, główne renderowanie, animacja wejścia, klawiatura i wklejanie linków.

import { h } from './lib/dom.js';
import { S, load, save, ws, commit, makeWs, setRoot, subscribe } from './lib/store.js';
import * as bm from './lib/bm.js';
import { debounce, beep, plural, domain } from './lib/util.js';
import { ui, setRenderer, rerender, animsOn, undoLast } from './app.js';
import { applyTheme, pruneImages } from './ui/theme.js';
import { setupTooltips, closeAllPopovers, closeTopModal, hasModal, toast } from './ui/kit.js';
import { setupDnD, isDragging } from './ui/dnd.js';
import { buildHeader, renderHeader, renderPinbar, renderMinibar, renderBulkbar, focusSearch, switchWs } from './ui/header.js';
import { renderBoard, renderGallery, clock, tickClocks, clockButton } from './ui/views.js';
import { renderSidebar, tickWidgets, setupSidebar, toggleSidebar, closeDrawer } from './ui/sidebar.js';
import { openSettings } from './ui/settings.js';
import { filterActive, clearSelection, itemMenu, activeFilterCount, clearFilters } from './ui/items.js';
import { newBookmarkDialog, deleteWithUndo, editNodeDialog } from './ui/dialogs.js';
import { autoMirror } from './ui/backup.js';
import { showWhatsNew, autoCheck } from './ui/updates.js';
import { maybeBrowserNewTab } from './lib/browser.js';
import { datesToast } from './ui/widgets2.js';
import { openPalette, currentTargetFolder } from './ui/palette.js';
import { laneScroller } from './ui/lanes.js';
import { arrangeItem, setHidden } from './ui/itemPop.js';

/* ---------------- Renderowanie ---------------- */

let lastScene = null;
let firstRender = true;

function sceneKey(w) {
  return [w.id, w.view, w.view === 'board' ? '' : ui.folder[w.id] || '', filterActive() ? 'f' : '', S.global.tagFilter || '', S.global.colorFilter || '', S.global.favFilter ? 'fav' : ''].join('|');
}

function render() {
  const w = ws();
  if (!w) return;
  if (isDragging()) {
    setTimeout(rerender, 250);
    return;
  }
  applyTheme();
  renderHeader();
  renderPinbar();
  renderMinibar();
  renderBulkbar();
  renderSidebar();

  const key = sceneKey(w);
  const sceneChanged = key !== lastScene;
  if (sceneChanged) {
    ui.sceneAt = performance.now();
    lastScene = key;
  }

  const stage = document.getElementById('stage');
  const scroll = stage.scrollTop;
  const laneScroll = sceneChanged ? [] : [...stage.querySelectorAll('.lanes')].map((g) => g.scrollLeft);
  const hadFocus = stage.contains(document.activeElement);
  const width = w.view === 'board' ? w.board.width : w.view === 'centered' ? w.centered.width : 'wide';
  const rowStyle = w.view === 'board' ? w.board.rowStyle : w.centered.rowStyle;
  stage.className = ['stage', 'view-' + w.view, 'rs-' + rowStyle, 'w-' + width, ui.selectMode && 'selecting', filterActive() && 'filtering'].filter(Boolean).join(' ');
  const showClock = (w.view === 'board' ? w.board.clock : w.view === 'centered' ? w.centered.clock : w.gallery.clock) && !filterActive();
  const content = w.view === 'board' ? renderBoard(w) : renderGallery(w, w.view);
  // pisanie w notatce na tablicy: po odświeżeniu wróć kursorem w to samo miejsce
  const typing = document.activeElement?.closest?.('#stage [data-widget]') && document.activeElement.matches('textarea, input:not([type=checkbox])') ? document.activeElement : null;
  const keep = typing && { id: typing.closest('[data-widget]').dataset.widget, tag: typing.tagName.toLowerCase(), a: typing.selectionStart, b: typing.selectionEnd };
  stage.replaceChildren(h('div', { class: 'stage-inner' }, filterActive() ? null : clockButton(), showClock ? clock() : null, content));
  if (keep) {
    const el = stage.querySelector(`[data-widget="${CSS.escape(keep.id)}"] ${keep.tag}`);
    if (el) { el.focus({ preventScroll: true }); try { el.setSelectionRange(keep.a, keep.b); } catch { /* np. pole liczbowe */ } }
  }
  tickClocks();
  stage.scrollTop = sceneChanged && !firstRender ? 0 : scroll;
  // kolumny przewijane w bok (mniejszy ekran): strzałki, zanikanie krawędzi i zachowana pozycja
  stage.querySelectorAll('.lanes').forEach((g, i) => laneScroller(g, laneScroll[i] || 0));
  applyEnter(stage);
  updateSearchCount(stage);

  // przywróć fokus klawiatury po przerysowaniu
  if (ui.focusId && (hadFocus || document.activeElement === document.body)) {
    stage.querySelector(`[data-id="${CSS.escape(ui.focusId)}"]`)?.focus({ preventScroll: true });
  }
  firstRender = false;
}

/** Kaskadowe wejście kolumn/kart po zmianie widoku – odporne na przerysowania w trakcie. */
function applyEnter(stage) {
  if (!animsOn()) return;
  const elapsed = performance.now() - ui.sceneAt;
  if (elapsed > 1400) return;
  const els = [...stage.querySelectorAll('.big-clock, .gal-head, .section, .card, .tile, .empty-state, .lane-head, .lane-group-head, .lane-body > .lane-item, .lane-block, .lane-empty')];
  const pos = els.map((el) => {
    const r = el.getBoundingClientRect();
    return { el, top: Math.round(r.top / 40), left: r.left };
  });
  pos.sort((a, b) => a.top - b.top || a.left - b.left);
  pos.forEach(({ el }, i) => {
    if (el.classList.contains('flash')) return;
    const delay = Math.min(i, 22) * 28;
    if (elapsed > delay + 520) return;
    el.classList.add('enter');
    el.style.animationDelay = delay - elapsed + 'ms';
  });
}

function updateSearchCount(stage) {
  const el = document.getElementById('searchCount');
  if (!el) return;
  const box = el.closest('.search-box');
  if (!filterActive() || !ui.query.trim()) {
    el.textContent = '';
    box.classList.remove('has-count', 'no-results');
    return;
  }
  const n = new Set([...stage.querySelectorAll('a.bm, a.card, a.tile')].map((a) => a.dataset.id)).size;
  if (n) stage.querySelector('a.bm, a.card, a.tile')?.classList.add('first-result');
  el.textContent = n ? plural(n, 'wynik', 'wyniki', 'wyników') : 'brak wyników';
  box.classList.add('has-count');
  box.classList.toggle('no-results', !n);
}

/* ---------------- Klawiatura ---------------- */

const NAV_SEL = '#stage a.row, #stage .row.fold, #stage .lane-folder[data-id], #stage .card, #stage .tile, #sidebar .tree .row';

/** Nawigacja strzałkami – wybiera najbliższy element w danym kierunku (działa w każdym widoku). */
function navigate(dir) {
  const items = [...document.querySelectorAll(NAV_SEL)].filter((el) => el.offsetParent);
  if (!items.length) return false;
  const cur = document.activeElement?.closest?.('[data-id]');
  if (!cur || !items.includes(cur)) {
    items[0].focus();
    items[0].scrollIntoView({ block: 'nearest' });
    return true;
  }
  const r = cur.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  let best = null;
  let bestScore = Infinity;
  for (const el of items) {
    if (el === cur) continue;
    const b = el.getBoundingClientRect();
    const dx = b.left + b.width / 2 - cx;
    const dy = b.top + b.height / 2 - cy;
    let main;
    let cross;
    if (dir === 'down') { if (dy <= 2) continue; main = dy; cross = Math.abs(dx); }
    else if (dir === 'up') { if (dy >= -2) continue; main = -dy; cross = Math.abs(dx); }
    else if (dir === 'right') { if (dx <= 2) continue; main = dx; cross = Math.abs(dy); }
    else { if (dx >= -2) continue; main = -dx; cross = Math.abs(dy); }
    const score = main + cross * 2.5;
    if (score < bestScore) {
      bestScore = score;
      best = el;
    }
  }
  if (best) {
    best.focus({ preventScroll: true });
    best.scrollIntoView({ block: 'nearest', behavior: animsOn() ? 'smooth' : 'auto' });
  }
  return true;
}

function onKey(e) {
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
  if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    openPalette();
    return;
  }
  if (e.key === 'Escape') {
    if (document.querySelector('.pop')) return closeAllPopovers();
    if (closeTopModal() || closeDrawer()) return;
    if (ui.selectMode) return clearSelection();
    if (ui.query) {
      ui.query = '';
      document.getElementById('search').value = '';
      return rerender();
    }
    if (activeFilterCount()) return clearFilters();
    if (document.activeElement?.closest?.('#stage')) document.activeElement.blur();
    return;
  }
  if (typing || hasModal()) return;
  if (e.altKey && /^Digit[1-9]$/.test(e.code)) {
    const w = S.workspaces[Number(e.code.slice(5)) - 1];
    if (w && S.global.workspacesOn) {
      e.preventDefault();
      switchWs(w.id);
    }
    return;
  }
  if (e.metaKey || e.ctrlKey) {
    if (e.key.toLowerCase() === 'z' && !e.shiftKey) {
      e.preventDefault();
      undoLast().then((u) => toast(u ? 'Cofnięto ' + u.label : 'Nie ma czego cofnąć', { icon: u ? 'rotate' : 'info', timeout: 2500 }));
      return;
    }
    if (e.key.toLowerCase() === 'a' && ui.selectMode) {
      e.preventDefault();
      document.querySelectorAll('#stage [data-drag-id]').forEach((el) => ui.selection.add(el.dataset.dragId));
      rerender();
    }
    return;
  }
  // menu elementu z klawiatury: M, klawisz menu albo Shift+F10
  if (e.key === 'ContextMenu' || (e.key === 'F10' && e.shiftKey) || (e.key.toLowerCase() === 'm' && !e.altKey)) {
    const el = document.activeElement?.closest?.('[data-id]');
    const n = el && bm.get(el.dataset.id);
    if (n) {
      e.preventDefault();
      itemMenu(n, el, { focus: true, placement: 'bottom-start' });
      return;
    }
  }
  const arrows = { ArrowDown: 'down', ArrowUp: 'up', ArrowLeft: 'left', ArrowRight: 'right' };
  // Alt+strzałki: przesuwanie elementu z fokusem
  if (arrows[e.key] && e.altKey) {
    const id = document.activeElement?.closest?.('#stage [data-id]')?.dataset.id;
    if (id) {
      e.preventDefault();
      arrangeItem(id, arrows[e.key]);
    }
    return;
  }
  if (arrows[e.key] && !e.altKey) {
    if (navigate(arrows[e.key])) e.preventDefault();
    return;
  }
  const k = e.key;
  const w = ws();
  const act = {
    f: focusSearch,
    '/': focusSearch,
    n: () => newBookmarkDialog(currentTargetFolder()),
    s: () => { ui.selectMode = !ui.selectMode; if (!ui.selectMode) ui.selection.clear(); rerender(); },
    v: () => { w.view = { board: 'centered', centered: 'gallery', gallery: 'board' }[w.view]; commit('workspaces'); },
    b: toggleSidebar,
    p: () => { S.global.privacy = !S.global.privacy; commit('global'); },
    e: () => { const id = document.activeElement?.closest?.('[data-id]')?.dataset.id || ui.hoverId; if (id) editNodeDialog(id); },
    h: () => {
      const focused = document.activeElement?.closest?.('#stage [data-id]')?.dataset.id;
      const ids = ui.selection.size ? [...ui.selection] : focused ? [focused] : ui.hoverId ? [ui.hoverId] : [];
      const ok = ids.filter((x) => bm.get(x) && !bm.isRootLevel(bm.get(x)));
      if (ok.length) setHidden(ok, true);
    },
    ',': () => openSettings(),
    '?': () => openSettings('shortcuts'),
    Delete: del,
    Backspace: del,
  }[k.length === 1 ? k.toLowerCase() : k];
  if (act) {
    e.preventDefault();
    act();
  }
}

function del() {
  const focused = document.activeElement?.closest?.('#stage [data-id], #sidebar [data-id]')?.dataset.id;
  const ids = ui.selection.size ? [...ui.selection] : focused ? [focused] : ui.hoverId ? [ui.hoverId] : [];
  if (!ids.length) return;
  // po usunięciu przejdź fokusem do sąsiada
  if (focused && !ui.selection.size) {
    const all = [...document.querySelectorAll(NAV_SEL)];
    const i = all.findIndex((el) => el.dataset.id === focused);
    const next = all[i + 1] || all[i - 1];
    ui.focusId = next?.dataset.id || null;
  }
  deleteWithUndo(ids).then(() => {
    ui.selection.clear();
    rerender();
  });
}

/* ---------------- Wklejanie linków (Ctrl/⌘+V gdziekolwiek na stronie) ---------------- */

async function onPaste(e) {
  const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
  if (typing || hasModal()) return;
  const text = (e.clipboardData?.getData('text/plain') || '').trim();
  const urls = text.split(/\s+/).filter((t) => /^https?:\/\/[^\s/]+\.[^\s]+/i.test(t)).slice(0, 50);
  if (!urls.length) return;
  e.preventDefault();
  const parentId = currentTargetFolder();
  const created = [];
  await bm.batch(async () => {
    for (const url of urls) created.push(await bm.createBookmark({ parentId, title: domain(url), url }, { applyTidy: true }));
  });
  const folder = bm.folderTitle(bm.get(parentId));
  const one = created.length === 1 ? created[0] : null;
  toast(one ? `Dodano ${domain(one.url)} do „${folder}”` : `Wklejono ${created.length} linków do „${folder}”`, {
    icon: 'check',
    action: one ? { label: 'Nadaj nazwę', run: () => editNodeDialog(one.id) } : null,
  });
}

/* ---------------- Otwarte karty ---------------- */

async function trackTabs() {
  if (!chrome.permissions || !(await chrome.permissions.contains({ permissions: ['tabs'] }))) {
    ui.openIds = new Set();
    return;
  }
  const refreshTabs = debounce(async () => {
    const tabs = await chrome.tabs.query({});
    ui.openIds = new Set(tabs.map((t) => t.url).filter(Boolean));
    rerender();
  }, 300);
  refreshTabs();
  if (!trackTabs.bound) {
    trackTabs.bound = true;
    chrome.tabs.onUpdated.addListener((id, info) => info.url && refreshTabs());
    chrome.tabs.onRemoved.addListener(refreshTabs);
    chrome.tabs.onCreated.addListener(refreshTabs);
  }
}

/* ---------------- Przypomnienia w otwartej karcie ---------------- */

const seenFired = new Set();
function checkFired() {
  for (const r of S.reminders) {
    if (r.firedAt && Date.now() - r.firedAt < 15000 && !seenFired.has(r.id + r.firedAt)) {
      seenFired.add(r.id + r.firedAt);
      if (S.global.sound) beep(3);
      toast(r.title, r.url ? { timeout: 0, icon: 'bell', action: { label: 'Otwórz', run: () => bm.openUrl(r.url, 'tab') } } : { timeout: 0, icon: 'bell' });
    }
  }
}

/* ---------------- Start ---------------- */

async function init() {
  await load();
  if (await maybeBrowserNewTab(S.global)) return;  // użytkownik woli zwykłą nową kartę (Chrome)
  await bm.refresh();
  const defaultRoot = bm.get('1') ? '1' : bm.B.root.children[0].id;
  if (!S.workspaces.length) {
    S.workspaces.push(makeWs({ name: 'Główna', icon: '🏠', rootId: defaultRoot }));
    S.global.activeWs = S.workspaces[0].id;
    await save('workspaces', 'global');
  }
  for (const w of S.workspaces) if (!bm.get(w.rootId)) setRoot(w, defaultRoot);
  for (const r of S.reminders) if (r.firedAt) seenFired.add(r.id + r.firedAt);
  bm.enforceTrashLimits();
  // migracja: obrazki tła wyjęte z ustawień przestrzeni do osobnego magazynu (szybsze zapisy)
  let movedImages = false;
  for (const w of S.workspaces) {
    for (const bg of [w.bg, w.lookBackup?.bg]) {
      if (bg?.image?.startsWith('data:')) {
        const id = Math.random().toString(36).slice(2, 10);
        S.images[id] = bg.image;
        bg.image = 'img:' + id;
        movedImages = true;
      }
    }
  }
  if (pruneImages() || movedImages) await save('images', 'workspaces');
  // migracja: dawne przełączniki → miejsce (wyłączone / w pasku / w nagłówku)
  const g = S.global;
  if (!g.wsPlace) g.wsPlace = g.workspacesOn ? (g.wsSwitcher === false ? 'toolbar' : 'header') : 'off';
  if (!g.pinPlace) g.pinPlace = g.pinnedOn === false ? 'off' : 'header';
  g.workspacesOn = g.wsPlace !== 'off';
  g.pinnedOn = g.pinPlace !== 'off';

  setupSidebar();
  buildHeader();
  setupTooltips();
  setupDnD();
  setRenderer(render);
  subscribe((keys) => {
    if (keys.includes('reminders')) checkFired();
    rerender();
  });
  bm.onTreeChange(rerender);
  document.addEventListener('keydown', onKey);
  document.addEventListener('paste', onPaste);
  const stageEl = document.getElementById('stage');
  stageEl.addEventListener('scroll', () => document.body.classList.toggle('scrolled', stageEl.scrollTop > 4), { passive: true });
  chrome.permissions?.onAdded?.addListener(trackTabs);
  chrome.permissions?.onRemoved?.addListener(trackTabs);

  render();
  requestAnimationFrame(() => document.body.classList.add('ready'));
  setInterval(() => {
    tickClocks();
    tickWidgets();
  }, 1000);
  trackTabs();
  autoMirror();
  showWhatsNew();
  setTimeout(datesToast, 1500);
  setTimeout(autoCheck, 3000);
}

init().catch((e) => {
  console.error(e);
  document.getElementById('stage').textContent = 'Błąd uruchamiania: ' + e.message;
});

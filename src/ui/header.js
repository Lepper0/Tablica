// Nagłówek, pasek przypiętych, mały pasek narzędzi, pasek zaznaczania.

import { h } from '../lib/dom.js';
import { openPalette } from './palette.js';
import { icon } from '../lib/icons.js';
import { S, ws, commit, setRoots, ACCENTS, FOLDER_COLORS } from '../lib/store.js';
import * as bm from '../lib/bm.js';
import { domain, copyText, escapeHtml, relTime, fmtDateTime, uid } from '../lib/util.js';
import { ui, rerender, markAnim, applyAnim } from '../app.js';
import { popover, openMenu, seg, toggle, stepper, colorDots, toast, modal, confirmDialog, closeAllPopovers } from './kit.js';
import { nodeIcon, itemMenu, clearSelection, matches, openAllIn, togglePin, activeFilterCount, clearFilters, COLOR_NAMES, treeText } from './items.js';
import {
  newBookmarkDialog, newFolderDialog, rootPicker, tagsDialog, moveDialog, deleteWithUndo,
  reminderDialog, upcomingReminders, removeReminder, tagChip,
} from './dialogs.js';
import { autoArrange, openFolder } from './views.js';
import { addLane, setBoardCols, lanesOn } from './lanes.js';
import { addWidget, sidebarOpen, toggleSidebar } from './sidebar.js';
import { BG_PRESETS, bgLayers, resolvedTheme, SPECIAL_THEMES, applySpecial, clearSpecial, inSeason, previewEvents, endPreview } from './theme.js';
import { FX_TYPES } from './fx.js';
import { openSettings } from './settings.js';
import { openSessions, saveCurrentTabs } from './sessions.js';
import { bulkRename } from './bulk.js';

/* ---------------- Nagłówek ---------------- */

let searchInput;

export function buildHeader() {
  const el = document.getElementById('header');
  searchInput = h('input', {
    id: 'search',
    type: 'search', 'aria-label': 'Szukaj zakładek',
    placeholder: 'Szukaj zakładek…',
    autocomplete: 'off',
    spellcheck: 'false',
  });
  searchInput.addEventListener('input', () => {
    ui.query = searchInput.value;
    rerender();
  });
  searchInput.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      searchInput.value = '';
      ui.query = '';
      searchInput.blur();
      rerender();
    } else if (e.key === 'Enter') {
      const q = searchInput.value.trim();
      const first = document.querySelector('#stage a.bm, #stage a.card, #stage a.tile');
      if (first) {
        const id = first.dataset.id;
        bm.recordVisit(id);
        bm.openUrl(first.getAttribute('href'), e.metaKey || e.ctrlKey ? 'bg' : S.global.newTab ? 'tab' : 'current');
      } else if (q) {
        bm.openUrl('https://search.brave.com/search?q=' + encodeURIComponent(q), e.metaKey || e.ctrlKey ? 'bg' : 'current');
      }
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      document.querySelector('#stage a.bm, #stage a.card, #stage a.tile')?.focus();
    }
  });
  for (const media of [compactHeader, tinyHeader]) media.addEventListener('change', renderHeader);
  el.replaceChildren(
    h('div', { class: 'hdr-left', id: 'hdrLeft' }),
    h('div', { class: 'hdr-center' },
      h('label', { class: 'search-box' }, icon('search', 16), searchInput,
        h('span', { class: 'search-count', id: 'searchCount', role: 'status' }),
        h('kbd', { class: 'search-kbd', 'data-tip': 'Szukaj na tablicy' }, 'F'),
        h('button', { class: 'search-pal', 'aria-label': 'Paleta poleceń', type: 'button', 'data-tip': 'Paleta poleceń – szukaj wszędzie', onClick: (e) => { e.preventDefault(); openPalette(searchInput.value); } }, h('kbd', null, navigator.platform.includes('Mac') ? '⌘K' : 'Ctrl K')))),
    h('div', { class: 'hdr-right', id: 'hdrRight' }),
    h('div', { class: 'hdr-context', id: 'hdrContext' })
  );
}

export function focusSearch() {
  searchInput?.focus();
  searchInput?.select();
}

function hbtn(ic, tip, onClick, { active = false, badge = null } = {}) {
  return h('button', { class: ['icon-btn', active && 'active'], 'data-tip': tip, 'aria-label': tip, 'data-ic': ic, onClick }, icon(ic, 17), badge != null ? h('span', { class: 'nbadge' }, String(badge)) : null);
}

const compactHeader = matchMedia('(max-width: 860px)');
const tinyHeader = matchMedia('(max-width: 580px)');
export const HEADER_TOOLS = {
  star: 'Przypięte linki', eye: 'Tryb prywatny', palette: 'Wygląd', tag: 'Tagi',
  filter: 'Filtry', sessions: 'Sesje kart', checkSquare: 'Zaznaczanie wielu',
};

export function renderHeader() {
  const w = ws();
  const g = S.global;
  const left = document.getElementById('hdrLeft');
  const right = document.getElementById('hdrRight');
  const tools = [
    { id: 'star', run: pinnedPopover, active: g.pinPlace !== 'off' && g.pinned.length > 0 },
    { id: 'eye', icon: g.privacy ? 'eyeOff' : 'eye', label: g.privacy ? 'Wyłącz tryb prywatny' : 'Tryb prywatny (rozmyj tytuły)', active: g.privacy, run: () => { g.privacy = !g.privacy; commit('global'); } },
    { id: 'palette', run: appearancePopover },
    { id: 'tag', run: tagsPopover, active: !!g.tagFilter },
    { id: 'filter', label: 'Filtry: ulubione i kolor', run: filterPopover, active: !!(g.colorFilter || g.favFilter) },
    { id: 'sessions', run: () => openSessions() },
    { id: 'checkSquare', label: ui.selectMode ? 'Zakończ zaznaczanie (Esc)' : 'Zaznaczanie wielu (S)', active: ui.selectMode,
      run: () => { ui.selectMode = !ui.selectMode; if (!ui.selectMode) ui.selection.clear(); rerender(); } },
  ];
  const visible = [];
  const overflow = [];
  for (const tool of tools) {
    const { id, icon: ic = id, label = HEADER_TOOLS[id], active, run } = tool;
    if (g.headerHidden.includes(id) || tinyHeader.matches || (compactHeader.matches && !['star', 'filter'].includes(id))) {
      overflow.push({ icon: ic, label, active, run });
    } else {
      visible.push(hbtn(ic, label, (e) => run(e.currentTarget), { active }));
    }
  }
  const viewIcon = w.view === 'board' ? 'columns' : w.view === 'gallery' ? 'grid' : 'layers';
  if (tinyHeader.matches) overflow.push(
    { icon: 'sort', label: 'Sortowanie', run: sortPopover },
    { icon: viewIcon, label: 'Widok (V)', run: viewPopover });
  left.replaceChildren(...visible,
    overflow.length ? hbtn('moreH', 'Więcej narzędzi', (e) => {
      const anchor = e.currentTarget;
      openMenu(anchor, overflow.map(item => ({ ...item, run: () => item.run(anchor) })));
    }, { active: overflow.some(item => item.active) }) : null,
    hbtn('plus', 'Dodaj (N)', (e) => newMenu(e.currentTarget)));
  const sortLabel = { manual: 'Ręcznie', name: 'Nazwa', date: 'Data' }[w.sort.mode];
  right.replaceChildren(
    tinyHeader.matches ? null : h('button', { class: 'pill-btn', 'data-tip': 'Sortowanie', 'aria-label': 'Sortowanie: ' + sortLabel, onClick: (e) => sortPopover(e.currentTarget) }, icon('sort', 15), sortLabel, icon('chevronDown', 14)),
    hbtn('panelRight', sidebarOpen() ? 'Ukryj panel boczny (B)' : 'Pokaż panel boczny (B)', toggleSidebar, { active: sidebarOpen() }),
    tinyHeader.matches ? null : hbtn(viewIcon, 'Widok (V)', (e) => viewPopover(e.currentTarget)),
    hbtn('settings', 'Ustawienia (,)', () => openSettings()));
  document.getElementById('hdrContext').replaceChildren(
    effPlace(g.wsPlace) === 'header' ? wsSwitcher() : null, ...filterChips());
}

function activeTagChip() {
  const t = S.tags.find((x) => x.id === S.global.tagFilter);
  if (!t) return null;
  return h('button', { class: 'chip active', style: { '--c': t.color }, 'data-tip': 'Wyłącz filtr tagu', onClick: () => { S.global.tagFilter = null; commit('global'); } }, h('i', { class: 'chip-dot' }), '#' + t.name, icon('x', 12));
}

export const colorName = (hex) => {
  const i = FOLDER_COLORS.findIndex((c) => c.toLowerCase() === String(hex).toLowerCase());
  return i >= 0 ? COLOR_NAMES[i] : 'własny kolor';
};

/** Aktywne filtry jako chipy w nagłówku (klik wyłącza), plus „Wyczyść”, gdy jest ich kilka. */
function filterChips() {
  const g = S.global;
  const out = [activeTagChip()];
  if (g.colorFilter) out.push(h('button', { class: 'chip active', style: { '--c': g.colorFilter }, 'data-tip': 'Wyłącz filtr koloru', onClick: () => { g.colorFilter = null; commit('global'); } }, h('i', { class: 'chip-dot' }), colorName(g.colorFilter), icon('x', 12)));
  if (g.favFilter) out.push(h('button', { class: 'chip active', 'data-tip': 'Pokaż wszystkie, nie tylko ulubione', onClick: () => { g.favFilter = false; commit('global'); } }, icon('star', 12), 'Ulubione', icon('x', 12)));
  if (activeFilterCount() > 1) out.push(h('button', { class: 'chip', 'data-tip': 'Wyłącz wszystkie filtry (Esc)', onClick: clearFilters }, 'Wyczyść', icon('x', 12)));
  return out.filter(Boolean);
}

/** Kolory użyte w zakładkach: najpierw te z listy, potem własne. */
function usedColors() {
  const used = new Set(Object.values(S.meta).map((m) => (m.color || '').toLowerCase()).filter(Boolean));
  const base = FOLDER_COLORS.filter((c) => used.has(c.toLowerCase()));
  const custom = [...used].filter((c) => !FOLDER_COLORS.some((f) => f.toLowerCase() === c));
  return [...base, ...custom];
}

function filterPopover(anchor) {
  const box = h('div', { class: 'pop-pad', style: { width: '300px' } });
  function paint() {
    const g = S.global;
    const colors = usedColors();
    box.replaceChildren(
      h('div', { class: 'cm-row' }, h('span', { class: 'grow' }, icon('star', 15), ' Tylko ulubione'), toggle(!!g.favFilter, (v) => { g.favFilter = v; commit('global'); paint(); })),
      h('div', { class: 'cm-sep' }),
      h('div', { class: 'cm-label' }, 'Kolor zakładki'),
      colors.length
        ? h('div', { class: 'filter-colors' }, colors.map((c) => h('button', {
            class: ['filter-color', g.colorFilter && g.colorFilter.toLowerCase() === c.toLowerCase() && 'on'],
            style: { '--c': c },
            'data-tip': colorName(c),
            onClick: () => { g.colorFilter = g.colorFilter && g.colorFilter.toLowerCase() === c.toLowerCase() ? null : c; commit('global'); paint(); },
          })))
        : h('p', { class: 'muted small' }, 'Żadna zakładka nie ma jeszcze koloru – ustawisz go w okienku zakładki.'),
      activeFilterCount() ? h('button', { class: 'btn ghost wide', style: { marginTop: '10px' }, onClick: () => { clearFilters(); paint(); } }, icon('x', 14), 'Wyłącz wszystkie filtry') : null);
  }
  paint();
  popover(anchor, box, { placement: 'bottom-start' });
}

/* ---------------- Miejsca: przestrzenie i przypięte (wyłączone / w pasku / w nagłówku) ---------------- */

const PLACES = [{ value: 'off', label: 'Wyłączone' }, { value: 'toolbar', label: 'W pasku' }, { value: 'header', label: 'W nagłówku' }];

/** Gdzie element jest faktycznie widoczny – gdy pasek jest wyłączony, „w pasku” trafia do nagłówka. */
export function effPlace(v) {
  return v === 'toolbar' && S.global.toolbar === 'off' ? 'header' : v || 'off';
}

export function setPlace(kind, v) {
  const g = S.global;
  if (kind === 'ws') {
    g.wsPlace = v;
    g.workspacesOn = v !== 'off';
    if (v !== 'off' && !S.workspaces.some((w) => w.id === g.activeWs)) g.activeWs = S.workspaces[0]?.id;
  } else {
    g.pinPlace = v;
    g.pinnedOn = v !== 'off';
  }
  commit('global');
}

export function placeSeg(kind) {
  const g = S.global;
  return seg(PLACES, kind === 'ws' ? g.wsPlace : g.pinPlace, (v) => setPlace(kind, v), { wide: true });
}

/** Szybkie okienko „Pasek i nagłówek”. */
export function toolbarPopover(anchor) {
  const box = h('div', { class: 'pop-pad tb-pop' });
  function paint() {
    const g = S.global;
    const note = (v) => (v === 'toolbar' && g.toolbar === 'off' ? h('div', { class: 'set-desc tb-note' }, icon('info', 12), 'Pasek jest wyłączony – pokazuję w nagłówku.') : null);
    box.replaceChildren(
      h('div', { class: 'pop-line' }, h('strong', null, 'Pasek narzędzi'),
        seg([
          { value: 'off', icon: 'eyeOff', tip: 'Wyłączony' },
          { value: 'top', icon: 'panelTop', tip: 'U góry' },
          { value: 'bottom', icon: 'panelBottom', tip: 'Na dole' },
          { value: 'floating', icon: 'pip', tip: 'Pływający' },
          { value: 'dock', icon: 'panelRight', tip: 'Pod widżetami' },
        ], g.toolbar, (v) => { g.toolbar = v; commit('global'); setTimeout(paint); })),
      h('div', { class: 'tb-block' },
        h('strong', null, 'Przestrzenie robocze'),
        h('div', { class: 'set-desc' }, 'Osobne układy, np. Praca i Hobby – każdy z własnym motywem, kolumnami i notatkami'),
        seg(PLACES, g.wsPlace, (v) => { setPlace('ws', v); setTimeout(paint); }, { wide: true }),
        note(g.wsPlace)),
      h('div', { class: 'tb-block' },
        h('strong', null, 'Przypięte linki'),
        h('div', { class: 'set-desc' }, 'Najważniejsze zakładki zawsze pod ręką'),
        seg(PLACES, g.pinPlace, (v) => { setPlace('pin', v); setTimeout(paint); }, { wide: true }),
        note(g.pinPlace)));
  }
  paint();
  return popover(anchor, box, { placement: S.global.toolbar === 'top' ? 'bottom-end' : 'top-end' });
}

function wsSwitcher() {
  return h('div', { class: 'ws-switch' },
    S.workspaces.map((w2, i) => h('button', {
      class: ['ws-tab', w2.id === ws().id && 'active'],
      'data-tip': `${w2.name} (Alt+${i + 1})`,
      'data-drop': 'ws',
      'data-folder-id': w2.rootId,
      onClick: () => switchWs(w2.id),
    }, h('span', { class: 'emoji' }, w2.icon || '•'), h('span', { class: 'ws-name' }, w2.name))));
}

export function switchWs(id) {
  if (!S.workspaces.find((w) => w.id === id)) return;
  S.global.activeWs = id;
  commit('global');
}

/* ---------------- Popover: widok ---------------- */

function viewPopover(anchor) {
  const w = ws();
  const box = h('div', { class: 'pop-pad view-pop' });
  function paint() {
    const v = w.view;
    const save = () => commit('workspaces');
    const rows = [
      h('div', { class: 'cm-label' }, 'Widok'),
      seg([{ value: 'board', label: 'Tablica' }, { value: 'centered', label: 'Wyśrodkowany' }, { value: 'gallery', label: 'Galeria' }], v, (x) => { w.view = x; save(); paint(); }, { wide: true }),
      h('div', { class: 'cm-sep' }),
    ];
    if (v === 'board') {
      rows.push(
        h('div', { class: 'cm-label' }, 'Układ tablicy'),
        seg([{ value: 'lanes', label: 'Kolumny', icon: 'columns' }, { value: 'cards', label: 'Karty folderów', icon: 'grid' }], w.board.style || 'lanes', (x) => { w.board.style = x; save(); }, { wide: true }),
        h('div', { class: 'cm-label' }, 'Styl wierszy'),
        seg([{ value: 'compact', label: 'Kompaktowy' }, { value: 'standard', label: 'Standardowy' }, { value: 'extended', label: 'Rozszerzony' }], w.board.rowStyle, (x) => { w.board.rowStyle = x; save(); }, { wide: true }),
        line('Podpisy', toggle(w.board.captions, (x) => { w.board.captions = x; save(); })),
        line('Zegar i data', toggle(w.board.clock, (x) => { w.board.clock = x; save(); })),
        h('div', { class: 'cm-label' }, 'Szerokość'),
        seg([{ value: 'narrow', label: 'Wąska' }, { value: 'medium', label: 'Średnia' }, { value: 'wide', label: 'Szeroka' }], w.board.width, (x) => { w.board.width = x; save(); }, { wide: true }),
        line('Kolumny', stepper(w.board.cols, 1, 8, (x) => { if (!setBoardCols(w, x)) return false; save(); }), 'Liczba kolumn tablicy'),
        line('Auto-ułożenie kolumn', h('button', { class: 'btn', onClick: () => autoArrange() }, icon('columns', 15), 'Ułóż'), 'Wszystkie foldery w kolumnach według kolejności zakładek'),
      );
    } else if (v === 'centered') {
      rows.push(
        h('div', { class: 'cm-label' }, 'Szerokość'),
        seg([{ value: 'auto', label: 'Auto' }, { value: 'narrow', label: 'Wąska' }, { value: 'medium', label: 'Średnia' }, { value: 'wide', label: 'Szeroka' }], w.centered.width, (x) => { w.centered.width = x; save(); }, { wide: true }),
        h('div', { class: 'cm-label' }, 'Kafelki w rzędzie'),
        seg([{ value: 0, label: 'Auto' }, 2, 3, 4, 5, 6, 8].map((n) => (typeof n === 'number' ? { value: n, label: String(n) } : n)), w.centered.perRow, (x) => { w.centered.perRow = x; save(); }, { wide: true }),
        line('Podpisy', toggle(w.centered.captions, (x) => { w.centered.captions = x; save(); })),
        line('Zegar i data', toggle(w.centered.clock, (x) => { w.centered.clock = x; save(); })),
      );
    } else {
      rows.push(
        h('div', { class: 'cm-label' }, 'Układ'),
        seg([{ value: 'grid', label: 'Siatka', icon: 'grid' }, { value: 'list', label: 'Lista', icon: 'list' }], w.gallery.layout, (x) => { w.gallery.layout = x; save(); paint(); }, { wide: true }),
        line('Kolumny', stepper(w.gallery.layout === 'list' ? w.gallery.colsList : w.gallery.colsGrid, 1, 10, (x) => { w.gallery[w.gallery.layout === 'list' ? 'colsList' : 'colsGrid'] = x; save(); }), 'Siatka i lista mają osobne liczby'),
        line('Podpisy', toggle(w.gallery.captions, (x) => { w.gallery.captions = x; save(); })),
        line('Zegar i data', toggle(w.gallery.clock, (x) => { w.gallery.clock = x; save(); })),
      );
    }
    rows.push(
      h('div', { class: 'cm-sep' }),
      line('Foldery na tablicy', h('button', { class: 'btn', onClick: () => pickRoot() }, bm.folderTitle(bm.get(w.rootId) || { title: '?' })), 'Jego zawartość jest na tablicy. Nic nie jest przenoszone.'),
    );
    box.replaceChildren(...rows);
  }
  paint();
  popover(anchor, box, { placement: 'bottom-end' });
}

export async function pickRoot() {
  const w = ws();
  const ids = await rootPicker({ current: w.rootId === bm.ALL ? bm.groupsOf(w) : [w.rootId] });
  if (!ids) return;
  setRoots(w, ids);
  ui.folder[w.id] = w.rootId;
  commit('workspaces');
}

function line(label, ctrl, desc) {
  return h('div', { class: 'pop-line' }, h('div', null, h('div', null, label), desc ? h('div', { class: 'set-desc' }, desc) : null), ctrl);
}

/* ---------------- Popover: sortowanie ---------------- */

function sortPopover(anchor) {
  const w = ws();
  const hint = h('div', { class: 'set-desc' });
  const dirSeg = h('div');
  function paint() {
    hint.textContent = w.sort.mode === 'manual' ? 'Sortowanie ręczne: przeciągaj elementy, żeby zmienić kolejność.' : 'Tylko wyświetlanie – kolejność w przeglądarce się nie zmienia.';
    dirSeg.replaceChildren(seg([{ value: 'asc', label: w.sort.mode === 'date' ? 'Najstarsze' : 'A → Z', disabled: w.sort.mode === 'manual' }, { value: 'desc', label: w.sort.mode === 'date' ? 'Najnowsze' : 'Z → A', disabled: w.sort.mode === 'manual' }], w.sort.dir, (x) => { w.sort.dir = x; commit('workspaces'); }, { wide: true }));
  }
  paint();
  popover(anchor, h('div', { class: 'pop-pad', style: { width: '340px' } },
    h('div', { class: 'cm-label' }, 'Sortowanie'),
    seg([{ value: 'manual', label: 'Ręcznie' }, { value: 'name', label: 'Nazwa' }, { value: 'date', label: 'Data' }], w.sort.mode, (x) => { w.sort.mode = x; commit('workspaces'); paint(); }, { wide: true }),
    h('div', { class: 'cm-sep' }), hint, dirSeg), { placement: 'bottom-end' });
}

/* ---------------- Popover: wygląd (szybki) ---------------- */

function appearancePopover(anchor) {
  const w = ws();
  const save = () => commit('workspaces');
  const presets = h('div', { class: 'bg-thumbs small' }, BG_PRESETS.map((p) => {
    const th = h('button', { class: ['bg-thumb', w.bg.on && w.bg.preset === p.id && !w.bg.image && !w.bg.color && 'active'], 'data-tip': p.name, onClick: () => { w.bg.on = true; w.bg.preset = p.id; w.bg.image = ''; w.bg.color = ''; save(); presets.querySelectorAll('.bg-thumb').forEach((x) => x.classList.remove('active')); th.classList.add('active'); } });
    const layer = h('div', { class: 'bg-layer' });
    bgLayers(layer, { ...w.bg, preset: p.id, image: '', color: '' }, w.accent, resolvedTheme(w));
    th.appendChild(layer);
    return th;
  }));
  const specials = [...SPECIAL_THEMES].sort((a, b) => inSeason(b) - inSeason(a));
  const spRow = h('div', { class: 'sp-mini' },
    specials.map((t) => h('button', {
      ...previewEvents(t), 'aria-label': t.name, class: ['sp-mini-btn', w.special === t.id && 'active'],
      'data-tip': t.name + ' – ' + t.desc,
      style: { '--c': t.accent },
      onClick: () => { applySpecial(t.id); closeAllPopovers(); },
    }, t.emoji || FX_TYPES.find((f) => f.id === t.fx)?.emoji || '•')),
    w.special ? h('button', { class: 'sp-mini-btn off', 'aria-label': 'Wyłącz motyw specjalny', 'data-tip': 'Wyłącz motyw specjalny', onClick: () => { clearSpecial(); closeAllPopovers(); } }, icon('x', 14)) : null);
  popover(anchor, h('div', { class: 'pop-pad', style: { width: '360px' } },
    h('div', { class: 'cm-label' }, 'Motywy specjalne'),
    spRow,
    h('div', { class: 'cm-label' }, 'Motyw'),
    seg([{ value: 'system', icon: 'monitor', tip: 'Systemowy' }, { value: 'light', icon: 'sun', tip: 'Jasny' }, { value: 'dark', icon: 'moon', tip: 'Ciemny' }, { value: 'black', icon: 'contrast', tip: 'Czarny' }], w.theme, (x) => { w.theme = x; save(); }, { wide: true }),
    h('div', { class: 'cm-label' }, 'Kolor akcentu'),
    colorDots(ACCENTS, w.accent, (c) => { w.accent = c; save(); }, { custom: true }),
    h('div', { class: 'cm-label' }, 'Tło'),
    presets,
    h('button', { class: 'btn ghost wide', onClick: () => openSettings('appearance') }, 'Więcej ustawień wyglądu', icon('chevronRight', 14))), { placement: 'bottom-start', onClose: endPreview });
}

/* ---------------- Popover: tagi ---------------- */

function tagsPopover(anchor) {
  let p;
  const box = h('div', { class: 'pop-pad', style: { width: '320px' } });
  function paint() {
    const counts = {};
    for (const m of Object.values(S.meta)) for (const t of m.tags || []) counts[t] = (counts[t] || 0) + 1;
    box.replaceChildren(
      h('div', { class: 'cm-label' }, 'Filtruj po tagu'),
      S.tags.length
        ? h('div', { class: 'tag-list' }, S.tags.map((t) => h('div', { class: 'tag-line' },
            tagChip(t, { active: S.global.tagFilter === t.id, onClick: () => { S.global.tagFilter = S.global.tagFilter === t.id ? null : t.id; commit('global'); paint(); } }),
            h('span', { class: 'muted' }, String(counts[t.id] || 0)),
            h('button', { class: 'icon-btn sm', 'data-tip': 'Zmień', onClick: () => editTag(t, paint) }, icon('edit', 13)))))
        : h('p', { class: 'muted' }, 'Brak tagów. Dodaj je z menu zakładki (⋮ → Tagi) albo w trybie zaznaczania.'),
      S.global.tagFilter ? h('button', { class: 'btn ghost wide', onClick: () => { S.global.tagFilter = null; commit('global'); paint(); } }, icon('x', 14), 'Wyłącz filtr') : null,
      h('div', { class: 'set-desc', style: { marginTop: '8px' } }, 'W wyszukiwarce możesz też wpisać #nazwa.'));
  }
  paint();
  p = popover(anchor, box);
}

function editTag(t, after) {
  const name = h('input', { class: 'input', value: t.name });
  let color = t.color;
  const m = modal({
    title: 'Tag',
    width: 400,
    body: [h('label', { class: 'field' }, h('span', null, 'Nazwa'), name), h('div', { class: 'field' }, h('span', null, 'Kolor'), colorDots(FOLDER_COLORS, color, (c) => { color = c; }, { custom: true }))],
    footer: [
      h('button', { class: 'btn danger', style: { marginRight: 'auto' }, onClick: async () => {
        if (!(await confirmDialog({ title: 'Usunąć tag?', message: `Tag „${t.name}” zniknie ze wszystkich zakładek.`, ok: 'Usuń', danger: true }))) return;
        S.tags = S.tags.filter((x) => x.id !== t.id);
        for (const [id, mm] of Object.entries(S.meta)) if (mm.tags) { mm.tags = mm.tags.filter((x) => x !== t.id); if (!mm.tags.length) delete mm.tags; if (!Object.keys(mm).length) delete S.meta[id]; }
        if (S.global.tagFilter === t.id) S.global.tagFilter = null;
        commit(['tags', 'meta', 'global']);
        m.close();
        after();
      } }, 'Usuń'),
      h('button', { class: 'btn ghost', onClick: () => m.close() }, 'Anuluj'),
      h('button', { class: 'btn primary', onClick: () => { t.name = name.value.trim() || t.name; t.color = color; commit('tags'); m.close(); after(); } }, 'Zapisz'),
    ],
  });
}

/* ---------------- Popover: przypięte ---------------- */

function pinnedPopover(anchor) {
  const box = h('div', { class: 'pop-pad', style: { width: '320px' } });
  function paint() {
    box.replaceChildren(
      h('div', { class: 'cm-label' }, 'Gdzie pokazywać przypięte linki'),
      seg(PLACES, S.global.pinPlace, (v) => { setPlace('pin', v); }, { wide: true }),
      h('div', { class: 'cm-sep' }),
      S.global.pinned.length
        ? h('div', { class: 'pin-list' }, S.global.pinned.map((id) => bm.get(id)).filter(Boolean).map((n) => h('div', { class: 'tag-line' },
            nodeIcon(n, 16), h('span', { class: 'label grow' }, n.title || n.url),
            h('button', { class: 'icon-btn sm', 'data-tip': 'Odepnij', onClick: () => { togglePin(n.id); paint(); } }, icon('x', 13)))))
        : h('p', { class: 'muted' }, 'Przypnij zakładkę z jej menu (⋮ → Przypnij do paska) – będzie zawsze pod ręką.'));
  }
  paint();
  popover(anchor, box);
}

export function renderPinbar() {
  const el = document.getElementById('pinbar');
  const nodes = S.global.pinned.map((id) => bm.get(id)).filter(Boolean);
  el.hidden = effPlace(S.global.pinPlace) !== 'header' || !nodes.length;
  if (el.hidden) return el.replaceChildren();
  el.replaceChildren(...nodes.map((n) =>
    n.url
      ? h('a', { class: 'pin', href: n.url, target: S.global.newTab ? '_blank' : null, 'data-tip': n.url, onClick: () => bm.recordVisit(n.id), onContextmenu: (e) => { e.preventDefault(); itemMenu(n, { x: e.clientX, y: e.clientY }); } }, nodeIcon(n, 16), h('span', { class: 'label' }, n.title || domain(n.url)))
      : h('button', { class: 'pin', onClick: () => openAllIn(n.id), 'data-tip': 'Otwórz wszystkie', onContextmenu: (e) => { e.preventDefault(); itemMenu(n, { x: e.clientX, y: e.clientY }); } }, nodeIcon(n, 16), h('span', { class: 'label' }, bm.folderTitle(n)))));
}

/* ---------------- Menu „Dodaj” ---------------- */

function newMenu(anchor) {
  const w = ws();
  const target = (w.view !== 'board' && ui.folder[w.id] && bm.get(ui.folder[w.id])) ? ui.folder[w.id] : w.rootId;
  openMenu(anchor, [
    { icon: 'bookmarkPlus', label: 'Nowa zakładka', kbd: 'N', run: () => newBookmarkDialog(target) },
    { icon: 'folderPlus', label: 'Nowy folder', run: () => newFolderDialog(target) },
    { icon: 'note', label: 'Notatka', run: () => (lanesOn(w) ? addWidget('notes', { board: true }) : addWidget('notes')) },
    { icon: 'columns', label: 'Nowa kolumna', run: () => ((w.board.style || 'lanes') === 'lanes' ? addLane((w.lanes || []).length) : newFolderDialog(w.rootId, { title: 'Nowa kolumna' })) },
    '-',
    { icon: 'download', label: 'Zapisz otwarte karty do folderu…', run: () => saveCurrentTabs({ asFolder: true }) },
    { icon: 'sessions', label: 'Zapisz otwarte karty jako sesję', run: () => saveCurrentTabs() },
    '-',
    { icon: 'bell', label: 'Przypomnienie…', run: () => reminderDialog() },
    { icon: 'tag', label: 'Nowy tag…', run: () => tagsDialog([]) },
  ]);
}

/* ---------------- Mały pasek (przypomnienia, sesje, kosz, ustawienia) ---------------- */

let lastTrash = null;
let lastDue = null;

export function renderMinibar() {
  const el = document.getElementById('minibar');
  const pos = S.global.toolbar === 'dock' && !sidebarOpen() ? 'floating' : S.global.toolbar;
  el.className = 'minibar pos-' + pos;
  el.classList.toggle('auto-hide', !!S.global.toolbarAutoHide);
  el.hidden = pos === 'off';
  if (el.hidden) return el.replaceChildren();
  const due = upcomingReminders();
  // licznik kosza/przypomnień „podskakuje”, gdy rośnie
  if (lastTrash != null && S.trash.length > lastTrash) markAnim('bump:trash');
  if (lastDue != null && due.length > lastDue) markAnim('bump:due');
  lastTrash = S.trash.length;
  lastDue = due.length;
  const soon = due.some((r) => r.when - Date.now() < 15 * 60e3);
  // przestrzenie i przypięte linki w pasku (kompaktowo)
  const wsPart = S.global.wsPlace === 'toolbar' && S.workspaces.length
    ? h('div', { class: 'mb-group mb-ws' }, S.workspaces.map((w2, i) => h('button', {
        class: ['mb-btn', 'icon', 'mb-wsbtn', w2.id === ws().id && 'active'],
        'data-tip': `${w2.name} (Alt+${i + 1})`,
        'data-drop': 'ws',
        'data-folder-id': w2.rootId,
        onClick: () => switchWs(w2.id),
      }, h('span', { class: 'emoji' }, w2.icon || '•'))))
    : null;
  const pins = S.global.pinPlace === 'toolbar' ? S.global.pinned.map((id) => bm.get(id)).filter(Boolean) : [];
  const pinPart = pins.length
    ? h('div', { class: 'mb-group mb-pins' }, pins.map((n) => n.url
        ? h('a', { class: 'mb-btn icon mb-pin', href: n.url, target: S.global.newTab ? '_blank' : null, 'data-tip': n.title || n.url, onClick: () => bm.recordVisit(n.id), onContextmenu: (e) => { e.preventDefault(); itemMenu(n, { x: e.clientX, y: e.clientY }); } }, nodeIcon(n, 16))
        : h('button', { class: 'mb-btn icon mb-pin', 'data-tip': bm.folderTitle(n) + ' – otwórz wszystkie', onClick: () => openAllIn(n.id), onContextmenu: (e) => { e.preventDefault(); itemMenu(n, { x: e.clientX, y: e.clientY }); } }, nodeIcon(n, 16))))
    : null;
  el.oncontextmenu = (e) => { if (e.target.closest('.mb-pin')) return; e.preventDefault(); toolbarPopover({ x: e.clientX, y: e.clientY }); };
  el.replaceChildren(
    wsPart, wsPart ? h('span', { class: 'mb-sep' }) : null,
    pinPart, pinPart ? h('span', { class: 'mb-sep' }) : null,
    applyAnim(h('button', { class: ['mb-btn', soon && 'ringing'], 'data-ic': 'bell', onClick: (e) => remindersPopover(e.currentTarget) }, icon('bell', 15), 'Przypomnienia', due.length ? h('span', { class: 'nbadge inline' }, String(due.length)) : null), 'bump:due', 'bump', 500),
    h('button', { class: 'mb-btn', 'data-ic': 'sessions', onClick: () => openSessions() }, icon('sessions', 15), 'Sesje'),
    applyAnim(h('button', { class: 'mb-btn', 'data-ic': 'trash', onClick: () => openSettings('trash') }, icon('trash', 15), 'Kosz', S.trash.length ? h('span', { class: 'mb-count' }, String(S.trash.length)) : null), 'bump:trash', 'bump', 500),
    h('button', { class: 'mb-btn icon mb-more', 'data-tip': 'Więcej', onClick: (e) => openMenu(e.currentTarget, [
      { icon: 'search', label: 'Paleta poleceń', kbd: navigator.platform.includes('Mac') ? '⌘K' : 'Ctrl K', run: () => openPalette() },
      { icon: 'pip', label: 'Pasek i nagłówek…', run: () => toolbarPopover(el.querySelector('.mb-more') || el) },
      { icon: 'settings', label: 'Ustawienia', kbd: ',', run: () => openSettings() },
      { icon: 'sparkles', label: 'Porządki', run: () => openSettings('tidy') },
      { icon: 'archive', label: 'Kopia zapasowa', run: () => openSettings('backup') },
      { icon: 'keyboard', label: 'Skróty klawiszowe', kbd: '?', run: () => openSettings('shortcuts') },
      { icon: 'help', label: 'Pomoc i wskazówki', run: () => openSettings('help') },
    ], { placement: pos === 'top' ? 'bottom-end' : 'top-end' }) }, icon('moreH', 16)),
  );
}

export function remindersPopover(anchor) {
  const box = h('div', { class: 'pop-pad', style: { width: '360px' } });
  function paint() {
    const list = upcomingReminders();
    const past = S.reminders.filter((r) => r.done).sort((a, b) => b.when - a.when).slice(0, 5);
    box.replaceChildren(
      h('div', { class: 'pop-line' }, h('strong', null, 'Przypomnienia'), h('button', { class: 'btn sm', onClick: () => reminderDialog() }, icon('plus', 14), 'Nowe')),
      list.length ? h('div', { class: 'rem-list' }, list.map((r) => remRow(r, paint))) : h('p', { class: 'muted' }, 'Brak zaplanowanych przypomnień.'),
      past.length ? [h('div', { class: 'cm-label' }, 'Minione'), h('div', { class: 'rem-list' }, past.map((r) => remRow(r, paint)))] : null);
  }
  paint();
  popover(anchor, box, { placement: S.global.toolbar === 'top' ? 'bottom-end' : 'top-end' });
}

export function remRow(r, after) {
  return h('div', { class: ['rem-row', r.done && 'done'] },
    icon(r.repeat && r.repeat !== 'none' ? 'refresh' : 'bell', 14),
    h('div', { class: 'grow' },
      h('div', { class: 'label' }, r.title),
      h('div', { class: 'caption' }, (r.done ? 'było ' : '') + relTime(r.when) + ' · ' + fmtDateTime(r.when)),
      r.url ? h('a', { class: 'caption link', href: r.url, target: '_blank' }, domain(r.url)) : null),
    !r.done ? h('button', { class: 'icon-btn sm', 'data-tip': 'Edytuj', onClick: () => reminderDialog({ edit: r }) }, icon('edit', 13)) : null,
    h('button', { class: 'icon-btn sm', 'data-tip': 'Usuń', onClick: () => { removeReminder(r.id); after?.(); } }, icon('x', 13)));
}

/* ---------------- Pasek zaznaczania (narzędzia zbiorcze) ---------------- */

export function renderBulkbar() {
  const el = document.getElementById('bulkbar');
  el.hidden = !ui.selectMode;
  if (el.hidden) return el.replaceChildren();
  const ids = [...ui.selection].filter((id) => bm.get(id));
  const n = ids.length;
  const nodes = ids.map(bm.get);
  const urls = nodes.flatMap((x) => (x.url ? [x] : bm.bookmarksIn(x)));
  const dis = !n;
  el.replaceChildren(
    h('span', { class: 'bulk-count' }, n ? `Zaznaczono: ${n}` : 'Kliknij elementy, żeby je zaznaczyć'),
    h('button', { class: 'btn sm ghost', onClick: selectAllVisible }, 'Zaznacz widoczne'),
    h('span', { class: 'hdr-sep' }),
    h('button', { class: 'btn sm', disabled: dis, onClick: () => bm.openMany(urls.map((u) => u.url), { title: 'Zaznaczone' }) }, icon('external', 14), 'Otwórz'),
    h('button', { class: 'btn sm', disabled: dis, onClick: () => moveDialog(ids) }, icon('move', 14), 'Przenieś'),
    h('button', { class: 'btn sm', disabled: dis, onClick: () => tagsDialog(ids) }, icon('tag', 14), 'Tagi'),
    h('button', { class: 'btn sm', disabled: dis, onClick: (e) => copyMenu(e.currentTarget, urls, nodes) }, icon('copy', 14), 'Kopiuj jako', icon('chevronUp', 12)),
    h('button', { class: 'btn sm', disabled: dis, onClick: () => bulkRename(ids) }, icon('edit', 14), 'Zmień nazwy'),
    h('button', { class: 'btn sm danger', disabled: dis, onClick: async () => { await deleteWithUndo(ids); ui.selection.clear(); rerender(); } }, icon('trash', 14), 'Usuń'),
    h('button', { class: 'icon-btn', 'data-tip': 'Zakończ (Esc)', onClick: clearSelection }, icon('x', 16)));
}

function selectAllVisible() {
  document.querySelectorAll('#stage [data-drag-id]').forEach((el) => ui.selection.add(el.dataset.dragId));
  rerender();
}

function copyMenu(anchor, nodes, picked = nodes) {
  const run = async (fmt) => {
    let text;
    if (fmt === 'md') text = nodes.map((n) => `- [${(n.title || n.url).replace(/[[\]]/g, '')}](${n.url})`).join('\n');
    else if (fmt === 'html') text = '<ul>\n' + nodes.map((n) => `  <li><a href="${escapeHtml(n.url)}">${escapeHtml(n.title || n.url)}</a></li>`).join('\n') + '\n</ul>';
    else if (fmt === 'csv') text = 'title,url\n' + nodes.map((n) => `"${(n.title || '').replace(/"/g, '""')}","${n.url.replace(/"/g, '""')}"`).join('\n');
    else text = nodes.map((n) => n.url).join('\n');
    await copyText(text);
    toast(`Skopiowano ${nodes.length} linków`, { icon: 'check' });
  };
  openMenu(anchor, [
    { label: 'Markdown', run: () => run('md') },
    { label: 'HTML', run: () => run('html') },
    { label: 'CSV', run: () => run('csv') },
    { label: 'Drzewo (z folderami)', run: async () => { await copyText(treeText(picked)); toast('Skopiowano jako drzewo', { icon: 'check' }); } },
    { label: 'Same adresy', run: () => run('urls') },
  ], { placement: 'top-start' });
}

export { uid };

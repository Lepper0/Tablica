// Panel boczny: widżety i drzewo zakładek.

import { emptyArt } from './art.js';
import { h } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { S, ws, commit } from '../lib/store.js';
import * as bm from '../lib/bm.js';
import { uid, debounce, beep } from '../lib/util.js';
import { ui, rerender, markAnim, applyAnim } from '../app.js';
import { openMenu, toast, formDialog } from './kit.js';
import { bookmarkRow, common, nodeIcon } from './items.js';
import { reminderDialog, upcomingReminders } from './dialogs.js';
import { remRow } from './header.js';
import { openFolder } from './views.js';
import { newWidgetDefaults, widgetMenuExtra, widgetBody2 } from './widgets2.js';
import { FOLDER_COLORS } from '../lib/store.js';
import { lanesOn, placeInLane, reconcileLanes } from './lanes.js';
import { eventsBetween, daysOf, timeLabel, eventRow, importCalendars, acceptIcsDrop } from './calendars.js';

export const WIDGET_TYPES = [
  { type: 'clock', name: 'Zegar i strefy czasowe', icon: 'clock' },
  { type: 'notes', name: 'Notatki', icon: 'note' },
  { type: 'todo', name: 'Lista zadań', icon: 'todo' },
  { type: 'reminders', name: 'Przypomnienia', icon: 'bell' },
  { type: 'timer', name: 'Minutnik', icon: 'timer' },
  { type: 'calendar', name: 'Kalendarz', icon: 'calendar' },
  { type: 'countdown', name: 'Odliczanie do daty', icon: 'flame' },
  { type: 'counter', name: 'Licznik', icon: 'hash' },
  { type: 'snippets', name: 'Podręczne teksty', icon: 'copy' },
  { type: 'photo', name: 'Ramka na zdjęcia', icon: 'image' },
  { type: 'dates', name: 'Daty roczne (urodziny)', icon: 'heart' },
];

const RENAMABLE = ['notes', 'todo', 'timer', 'countdown', 'counter', 'snippets', 'photo', 'dates'];

const saveQuiet = debounce(() => commit('workspaces', { render: false }), 400);

// Na wąskim ekranie otwarcie szuflady dotyczy tylko tej karty.
const narrow = matchMedia('(max-width: 820px)');
let drawerOpen = false;
export const sidebarOpen = () => narrow.matches ? drawerOpen : S.global.sidebar.open;

export function setupSidebar() {
  narrow.addEventListener('change', () => { drawerOpen = false; rerender(); });
  const shade = h('div', { id: 'drawerShade', hidden: true, onClick: closeDrawer });
  document.getElementById('main').append(shade);
}

function setOpen(value) {
  if (narrow.matches) drawerOpen = value;
  else S.global.sidebar.open = value;
}

export function toggleSidebar() {
  setOpen(!sidebarOpen());
  if (narrow.matches) rerender();
  else commit('global');
}

export function showWidgets() {
  setOpen(true);
  S.global.sidebar.tab = 'widgets';
  commit('global');
}

export function closeDrawer() {
  if (!drawerOpen) return false;
  toggleSidebar();
  return true;
}

export function renderSidebar() {
  const el = document.getElementById('sidebar');
  const open = sidebarOpen();
  el.hidden = !open;
  document.getElementById('drawerShade').hidden = !drawerOpen;
  document.body.classList.toggle('with-sidebar', open);
  if (!open) return el.replaceChildren();
  // nie przerywaj pisania w notatkach
  if (el.contains(document.activeElement) && document.activeElement.matches('textarea, input:not([type=checkbox]):not([type=radio])')) return;
  const tab = S.global.sidebar.tab;
  el.style.width = S.global.sidebar.width + 'px';
  document.body.style.setProperty('--sbw', S.global.sidebar.width + 'px');
  el.replaceChildren(
    h('div', { class: 'side-head' },
      h('div', { class: 'seg sm' },
        h('button', { class: ['seg-btn', tab === 'widgets' && 'active'], 'data-tip': 'Widżety', onClick: () => setTab('widgets') }, icon('widgets', 15)),
        h('button', { class: ['seg-btn', tab === 'tree' && 'active'], 'data-tip': 'Drzewo zakładek', onClick: () => setTab('tree') }, icon('folderTree', 15))),
      tab === 'widgets' ? h('button', { class: 'icon-btn', 'data-tip': 'Dodaj widżet', onClick: (e) => addWidgetMenu(e.currentTarget) }, icon('plus', 17)) : null,
      h('span', { style: { flex: 1 } }),
      h('button', { class: 'icon-btn', 'data-tip': 'Ukryj panel (B)', onClick: toggleSidebar }, icon('panelRight', 17))),
    h('div', { class: 'side-body' }, tab === 'widgets' ? widgetsView() : treeView()),
    h('div', { class: 'side-resize', onMousedown: startResize }));
}

function setTab(t) {
  S.global.sidebar.tab = t;
  commit('global');
}

function startResize(e) {
  e.preventDefault();
  const startX = e.clientX;
  const startW = S.global.sidebar.width;
  const el = document.getElementById('sidebar');
  const move = (ev) => {
    const wv = Math.max(240, Math.min(560, startW + (startX - ev.clientX)));
    S.global.sidebar.width = wv;
    el.style.width = wv + 'px';
    document.body.style.setProperty('--sbw', wv + 'px');
  };
  const up = () => {
    removeEventListener('mousemove', move);
    removeEventListener('mouseup', up);
    commit('global', { render: false });
  };
  addEventListener('mousemove', move);
  addEventListener('mouseup', up);
}

/* ---------------- Widżety ---------------- */

function addWidgetMenu(anchor) {
  openMenu(anchor, WIDGET_TYPES.map((t) => ({ icon: t.icon, label: t.name, run: () => addWidget(t.type) })), { placement: 'bottom-start' });
}

/** Nowy widżet: w panelu bocznym albo (board) na tablicy, w kolumnie li. */
export function addWidget(type, { board = false, li = 0 } = {}) {
  const w = ws();
  const base = { id: uid(), type };
  if (board) base.place = 'board';
  if (type === 'notes') Object.assign(base, { title: 'Notatki', text: '' });
  if (type === 'todo') Object.assign(base, { title: 'Do zrobienia', items: [] });
  if (type === 'timer') Object.assign(base, { label: 'Minutnik', duration: 25 * 60, remaining: 25 * 60, running: false });
  if (type === 'clock') Object.assign(base, { zones: [] });
  Object.assign(base, newWidgetDefaults(type));
  w.widgets.unshift(base);
  markAnim('w:' + base.id);
  if (board) {
    const lane = reconcileLanes(w)[li];
    if (lane?.group) base.group = lane.group;
    placeInLane(['w:' + base.id], li, 0, { silent: true });
    return base;
  }
  setOpen(true);
  S.global.sidebar.tab = 'widgets';
  commit(['workspaces', 'global']);
  return base;
}

function widgetsView() {
  const w = ws();
  const list = w.widgets.filter((wd) => !(wd.place === 'board' && lanesOn(w)));
  if (!list.length) {
    return emptyArt('widgets', 'Brak widżetów', 'Zegar ze strefami, notatki, lista zadań, minutnik i kalendarz.',
      h('button', { class: 'btn', onClick: (e) => addWidgetMenu(e.currentTarget) }, icon('plus', 15), 'Dodaj widżet'), { small: true });
  }
  return list.map((wd) => widgetCard(wd, w.widgets.indexOf(wd)));
}

const COLOR_LABELS = ['Czerwony', 'Pomarańczowy', 'Żółty', 'Limonkowy', 'Zielony', 'Morski', 'Niebieski', 'Fioletowy', 'Różowy', 'Brązowy', 'Szary'];

function colorMenu(anchor, wd) {
  openMenu(anchor, [
    { icon: 'x', label: 'Bez koloru', run: () => { delete wd.color; commit('workspaces'); } },
    ...FOLDER_COLORS.map((c, k) => ({ icon: 'palette', label: COLOR_LABELS[k], run: () => { wd.color = c; commit('workspaces'); } })),
  ], { placement: 'bottom-end' });
}

/** Karta widżetu – w panelu bocznym albo (opts.board = { li, pos }) w kolumnie tablicy. */
export function widgetCard(wd, i, { board = null } = {}) {
  const w = ws();
  const t = WIDGET_TYPES.find((x) => x.type === wd.type) || WIDGET_TYPES[0];
  const title = wd.title || t.name;
  const menuItems = [
    ...widgetMenuExtra(wd),
    RENAMABLE.includes(wd.type) && { icon: 'edit', label: 'Zmień nazwę…', run: async () => {
      const v = await formDialog({ title: 'Nazwa widżetu', fields: [{ name: 'n', label: 'Nazwa', value: wd.title || wd.label || t.name }] });
      if (v) { if (wd.type === 'timer') wd.label = v.n; else wd.title = v.n; commit('workspaces'); }
    } },
    wd.type === 'notes' && !wd.items && { icon: 'todo', label: 'Dodaj listę do odhaczania', run: () => { wd.items = []; commit('workspaces'); } },
    { icon: 'palette', label: 'Kolor…', run: () => setTimeout(() => colorMenu(card.querySelector('.widget-head'), wd), 0) },
    board
      ? { icon: 'panelRight', label: 'Przenieś do panelu bocznego', run: () => { delete wd.place; delete wd.group; setOpen(true); S.global.sidebar.tab = 'widgets'; commit(['workspaces', 'global']); } }
      : lanesOn(w) && { icon: 'columns', label: 'Przenieś na tablicę', run: () => { wd.place = 'board'; commit('workspaces'); } },
    !board && { icon: 'arrowUp', label: 'Wyżej', disabled: i === 0, run: () => moveWidget(i, -1) },
    !board && { icon: 'arrowDown', label: 'Niżej', disabled: i === w.widgets.length - 1, run: () => moveWidget(i, 1) },
    { icon: wd.collapsed ? 'expand' : 'collapse', label: wd.collapsed ? 'Rozwiń' : 'Zwiń', run: () => { wd.collapsed = !wd.collapsed; commit('workspaces'); } },
    '-',
    { icon: 'trash', label: 'Usuń widżet', danger: true, run: () => removeWidget(wd) },
  ];
  const toggleCollapsed = () => {
    wd.collapsed = !wd.collapsed;
    if (!wd.collapsed) markAnim('wb:' + wd.id);
    commit('workspaces');
  };
  const extra = wd.type === 'todo' && wd.items?.length ? h('span', { class: 'widget-meta' }, `${wd.items.filter((x) => x.done).length}/${wd.items.length}`) : null;
  const dragAttrs = board ? { 'data-drag-vkey': 'w:' + wd.id } : { 'data-drag-widget': wd.id };
  const card = h('div', { class: ['widget', 'w-' + wd.type, wd.collapsed && 'collapsed', board && 'on-board', wd.color && 'colored'], 'data-widget': wd.id, style: wd.color ? { '--wcolor': wd.color } : null },
    h('div', { class: 'widget-head', draggable: 'true', ...dragAttrs, onDblclick: toggleCollapsed },
      icon(t.icon, 14), h('span', { class: 'widget-title' }, wd.type === 'timer' ? wd.label || title : title), extra,
      h('button', { class: 'icon-btn sm hover-only', 'data-tip': wd.collapsed ? 'Rozwiń' : 'Zwiń', onClick: toggleCollapsed }, icon(wd.collapsed ? 'chevronDown' : 'chevronUp', 14)),
      h('button', { class: 'icon-btn sm hover-only', onClick: (e) => openMenu(e.currentTarget, menuItems, { placement: 'bottom-end' }) }, icon('moreH', 15))),
    wd.collapsed ? null : applyAnim(h('div', { class: 'widget-body' }, widgetBody(wd)), 'wb:' + wd.id, 'expand', 340));
  return applyAnim(card, 'w:' + wd.id, 'pop-in', 450);
}

/* --- przeciąganie widżetów (zmiana kolejności) --- */

let wDrag = null;
document.addEventListener('dragstart', (e) => {
  const head = e.target.closest?.('[data-drag-widget]');
  if (!head) return;
  wDrag = head.dataset.dragWidget;
  e.dataTransfer.effectAllowed = 'move';
  e.dataTransfer.setData('application/x-tablica-widget', wDrag);
  head.closest('.widget').classList.add('dragging');
});
document.addEventListener('dragover', (e) => {
  if (!wDrag) return;
  const card = e.target.closest?.('[data-widget]');
  document.querySelectorAll('.widget.drop-before, .widget.drop-after').forEach((el) => el.classList.remove('drop-before', 'drop-after'));
  if (!card || card.dataset.widget === wDrag) return;
  e.preventDefault();
  const r = card.getBoundingClientRect();
  card.classList.add(e.clientY < r.top + r.height / 2 ? 'drop-before' : 'drop-after');
});
document.addEventListener('drop', (e) => {
  if (!wDrag) return;
  const card = document.querySelector('.widget.drop-before, .widget.drop-after');
  if (!card) return;
  e.preventDefault();
  const list = ws().widgets;
  const from = list.findIndex((x) => x.id === wDrag);
  const [item] = list.splice(from, 1);
  let to = list.findIndex((x) => x.id === card.dataset.widget);
  if (card.classList.contains('drop-after')) to++;
  list.splice(to, 0, item);
  markAnim('w:' + item.id);
  wDrag = null;
  commit('workspaces');
});
document.addEventListener('dragend', () => {
  wDrag = null;
  document.querySelectorAll('.widget.dragging, .widget.drop-before, .widget.drop-after').forEach((el) => el.classList.remove('dragging', 'drop-before', 'drop-after'));
});

function moveWidget(i, d) {
  const list = ws().widgets;
  const [x] = list.splice(i, 1);
  list.splice(i + d, 0, x);
  commit('workspaces');
}

import { trashOther } from '../lib/bm.js';
function removeWidget(wd) {
  const w = ws();
  w.widgets = w.widgets.filter((x) => x.id !== wd.id);
  if (wd.type === 'timer') chrome.alarms.clear(`timer:${w.id}:${wd.id}`);
  const hasContent = (wd.type === 'notes' && wd.text) || (wd.type === 'todo' && wd.items?.length);
  if (hasContent) {
    const e = trashOther('widget', (wd.title || 'Widżet') + (wd.type === 'notes' ? ' (notatka)' : ' (lista)'), { wsId: w.id, widget: wd });
    toast('Widżet w koszu', { icon: 'trash', action: { label: 'Cofnij', run: () => restoreWidget(e) } });
  }
  commit('workspaces');
}

export function restoreWidget(entry) {
  const w = S.workspaces.find((x) => x.id === entry.data.wsId) || ws();
  w.widgets.unshift(entry.data.widget);
  S.trash = S.trash.filter((e) => e.id !== entry.id);
  commit(['workspaces', 'trash']);
}

function widgetBody(wd) {
  switch (wd.type) {
    case 'notes': return notesW(wd);
    case 'todo': return todoW(wd);
    case 'reminders': return remindersW();
    case 'timer': return timerW(wd);
    case 'calendar': return calendarW(wd);
    case 'clock': return clockW(wd);
    default: return widgetBody2(wd);
  }
}

function notesW(wd) {
  const ta = h('textarea', { class: 'notes', placeholder: 'Pisz… zapisuje się samo.', rows: 6 });
  ta.value = wd.text || '';
  ta.addEventListener('input', () => { wd.text = ta.value; saveQuiet(); });
  ta.addEventListener('blur', () => commit('workspaces', { render: false }));
  return wd.items ? [ta, todoW(wd)] : ta;
}

function todoW(wd) {
  wd.items ||= [];
  const input = h('input', { class: 'input', placeholder: 'Dodaj zadanie i Enter' });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && input.value.trim()) {
      const id = uid();
      wd.items.push({ id, text: input.value.trim(), done: false });
      markAnim('tn:' + id);
      input.value = '';
      commit('workspaces', { render: false });
      list.replaceChildren(...rows());
    }
  });
  const rows = () => wd.items.map((it) => applyAnim(applyAnim(h('label', { class: ['todo', it.done && 'done'] },
    h('input', { type: 'checkbox', checked: it.done, onChange: (e) => { it.done = e.target.checked; if (it.done) markAnim('td:' + it.id); commit('workspaces'); } }),
    h('span', { class: 'grow' }, it.text),
    h('button', { class: 'icon-btn sm hover-only', onClick: (e) => { e.preventDefault(); wd.items = wd.items.filter((x) => x.id !== it.id); commit('workspaces', { render: false }); list.replaceChildren(...rows()); } }, icon('x', 12))), 'td:' + it.id, 'checked', 500), 'tn:' + it.id, 'pop-in', 350));
  const list = h('div', { class: 'todo-list' }, rows());
  const done = wd.items.filter((x) => x.done).length;
  return [input, list, wd.type === 'notes' && !wd.items.length ? h('button', { class: 'btn sm ghost', onClick: () => { delete wd.items; commit('workspaces'); } }, 'Usuń listę') : null, done ? h('button', { class: 'btn sm ghost', onClick: () => { wd.items = wd.items.filter((x) => !x.done); commit('workspaces'); } }, 'Usuń ukończone') : null];
}

function remindersW() {
  const list = upcomingReminders();
  return [
    list.length ? h('div', { class: 'rem-list' }, list.slice(0, 6).map((r) => remRow(r))) : h('p', { class: 'muted small' }, 'Brak przypomnień. Ustaw je z menu zakładki albo tutaj.'),
    h('button', { class: 'btn sm ghost', onClick: () => reminderDialog() }, icon('plus', 14), 'Nowe przypomnienie'),
  ];
}

/* --- minutnik --- */

function fmtDur(sec) {
  sec = Math.max(0, Math.round(sec));
  const hh = Math.floor(sec / 3600), mm = Math.floor((sec % 3600) / 60), ss = sec % 60;
  const p = (n) => String(n).padStart(2, '0');
  return (hh ? hh + ':' + p(mm) : p(mm)) + ':' + p(ss);
}

function timerLeft(wd) {
  return wd.running ? (wd.endAt - Date.now()) / 1000 : wd.remaining ?? wd.duration;
}

/** Pomodoro: po końcu fazy przygotowuje następną (praca ↔ przerwa), bez startu. */
function nextPhase(wd) {
  wd.phase = wd.phase === 'break' ? 'focus' : 'break';
  wd.duration = (wd.phase === 'break' ? wd.brk || 5 : wd.focus || 25) * 60;
  wd.remaining = wd.duration;
  wd.running = false;
  wd.finishedAt = null;
}

function startTimer(wd) {
  const alarm = `timer:${ws().id}:${wd.id}`;
  if (!(wd.remaining > 0)) wd.remaining = wd.duration;
  wd.endAt = Date.now() + wd.remaining * 1000;
  wd.running = true;
  wd.finishedAt = null;
  chrome.alarms.create(alarm, { when: wd.endAt });
  commit('workspaces');
}

function timerW(wd) {
  const w = ws();
  const alarm = `timer:${w.id}:${wd.id}`;
  const pomo = wd.mode === 'pomodoro';
  // faza skończyła się przy zamkniętej karcie (alarm w tle) – przygotuj następną
  if (pomo && wd.finishedAt && !wd.running && wd.remaining === 0) { nextPhase(wd); commit('workspaces', { render: false }); }
  const finished = wd.finishedAt && !wd.running && wd.remaining === 0;
  const C = 2 * Math.PI * 54;
  const frac = Math.max(0, Math.min(1, timerLeft(wd) / (wd.duration || 1)));
  const disp = h('div', { class: ['timer-ring', wd.running && 'running', finished && 'finished'], 'data-wid': wd.id },
    h('div', { html: `<svg viewBox="0 0 120 120" width="100%" height="100%"><circle cx="60" cy="60" r="54" class="tr-bg"/><circle cx="60" cy="60" r="54" class="tr-fg" stroke-dasharray="${C.toFixed(2)}" stroke-dashoffset="${(C * (1 - frac)).toFixed(2)}" transform="rotate(-90 60 60)"/></svg>` }),
    h('div', { class: 'timer-display' }, fmtDur(timerLeft(wd))),
    h('div', { class: 'timer-sub' }, (pomo ? (wd.phase === 'break' ? 'Przerwa · ' : 'Praca · ') : '') + (finished ? 'Koniec!' : wd.running ? 'odliczam' : wd.remaining < wd.duration ? 'pauza' : Math.round(wd.duration / 60) + ' min')));
  const set = (min) => { wd.duration = min * 60; wd.remaining = wd.duration; wd.running = false; wd.finishedAt = null; chrome.alarms.clear(alarm); commit('workspaces'); };
  const setMode = (m) => {
    wd.mode = m;
    chrome.alarms.clear(alarm);
    if (m === 'pomodoro') { wd.focus ||= 25; wd.brk ||= 5; wd.phase = 'break'; nextPhase(wd); } else set(Math.round(wd.duration / 60));
    commit('workspaces');
  };
  const modeSeg = h('div', { class: 'seg sm timer-mode' },
    h('button', { class: ['seg-btn', !pomo && 'active'], onClick: () => setMode('timer') }, 'Minutnik'),
    h('button', { class: ['seg-btn', pomo && 'active'], onClick: () => setMode('pomodoro') }, 'Pomodoro'));
  const pomoTools = h('div', { class: 'chips' },
    h('button', { class: 'chip', 'data-tip': 'Długość pracy i przerwy', onClick: async () => {
      const v = await formDialog({ title: 'Pomodoro', fields: [
        { name: 'f', label: 'Praca (minuty)', type: 'number', value: String(wd.focus || 25) },
        { name: 'b', label: 'Przerwa (minuty)', type: 'number', value: String(wd.brk || 5) },
      ] });
      if (!v) return;
      wd.focus = Math.max(1, Number(v.f) || 25);
      wd.brk = Math.max(1, Number(v.b) || 5);
      if (!wd.running) { wd.phase = wd.phase === 'break' ? 'focus' : 'break'; nextPhase(wd); }
      commit('workspaces');
    } }, `${wd.focus || 25} / ${wd.brk || 5} min`),
    h('button', { class: 'chip', 'data-tip': wd.phase === 'break' ? 'Pomiń przerwę' : 'Pomiń do przerwy', onClick: () => { chrome.alarms.clear(alarm); nextPhase(wd); commit('workspaces'); } }, 'Pomiń'));
  return [
    modeSeg,
    disp,
    h('div', { class: 'timer-ctrl' },
      wd.running
        ? h('button', { class: 'btn sm', onClick: () => { wd.remaining = timerLeft(wd); wd.running = false; chrome.alarms.clear(alarm); commit('workspaces'); } }, icon('pause', 14), 'Pauza')
        : h('button', { class: 'btn sm primary', onClick: () => startTimer(wd) }, icon('play', 14), 'Start'),
      h('button', { class: 'btn sm ghost', onClick: () => set(wd.duration / 60) }, icon('rotate', 14))),
    pomo ? pomoTools : h('div', { class: 'chips' }, [5, 10, 15, 25, 45, 60].map((m) => h('button', { class: ['chip', wd.duration === m * 60 && 'active'], onClick: () => set(m) }, m + ' min')),
      h('button', { class: 'chip', onClick: async () => {
        const v = await formDialog({ title: 'Własny czas', fields: [{ name: 'm', label: 'Minuty', type: 'number', value: String(Math.round(wd.duration / 60)) }] });
        const m = Number(v?.m);
        if (m > 0) set(m);
      } }, 'Własny')),
  ];
}

/** Wywoływane co sekundę. */
export function tickWidgets() {
  const w = ws();
  if (!w) return;
  for (const wd of w.widgets) {
    if (wd.type !== 'timer') continue;
    const el = document.querySelector(`.timer-ring[data-wid="${wd.id}"]`);
    if (wd.running && Date.now() >= wd.endAt) {
      wd.running = false;
      wd.remaining = 0;
      wd.finishedAt = Date.now();
      if (S.global.sound) beep(4);
      if (wd.mode === 'pomodoro') {
        const wasBreak = wd.phase === 'break';
        nextPhase(wd);
        commit('workspaces');
        toast(wasBreak ? 'Koniec przerwy – wracamy do pracy' : 'Czas na przerwę!', { timeout: 0, icon: 'timer', action: { label: 'Start', run: () => startTimer(wd) } });
        continue;
      }
      commit('workspaces');
      toast(`${wd.label || 'Minutnik'}: czas minął!`, { timeout: 0, icon: 'timer' });
    } else if (el) {
      el.querySelector('.timer-display').textContent = fmtDur(timerLeft(wd));
      const fg = el.querySelector('.tr-fg');
      const C = 2 * Math.PI * 54;
      fg?.setAttribute('stroke-dashoffset', (C * (1 - Math.max(0, Math.min(1, timerLeft(wd) / (wd.duration || 1))))).toFixed(2));
    }
  }
  for (const el of document.querySelectorAll('.zone-time')) {
    el.textContent = new Date().toLocaleTimeString('pl-PL', { timeZone: el.dataset.tz, hour: '2-digit', minute: '2-digit', hour12: !S.global.clock24 });
  }
}

/* --- kalendarz --- */

function calendarW(wd) {
  const now = new Date();
  const ym = wd.ym ? new Date(wd.ym) : new Date(now.getFullYear(), now.getMonth(), 1);
  const first = new Date(ym.getFullYear(), ym.getMonth(), 1);
  const start = (first.getDay() + 6) % 7; // poniedziałek = 0
  const days = new Date(ym.getFullYear(), ym.getMonth() + 1, 0).getDate();
  const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const fromYmd = (s2) => { const [y, m, d] = s2.split('-').map(Number); return new Date(y, m - 1, d); };

  // przypomnienia i wydarzenia z zaimportowanych kalendarzy, pogrupowane po dniach
  const remByDay = new Map();
  for (const r of S.reminders.filter((x) => !x.done)) {
    const k = new Date(r.when).toDateString();
    remByDay.set(k, [...(remByDay.get(k) || []), r]);
  }
  const evByDay = new Map();
  for (const o of eventsBetween(first.getTime(), new Date(ym.getFullYear(), ym.getMonth() + 1, 1).getTime())) {
    for (const k of daysOf(o)) evByDay.set(k, [...(evByDay.get(k) || []), o]);
  }

  const today0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const cells = [];
  for (let i = 0; i < start; i++) cells.push(h('span', { class: 'cal-c empty' }));
  for (let d = 1; d <= days; d++) {
    const date = new Date(ym.getFullYear(), ym.getMonth(), d);
    const key = date.toDateString();
    const isToday = key === now.toDateString();
    const rems = remByDay.get(key) || [];
    const evs = evByDay.get(key) || [];
    const dow = (date.getDay() + 6) % 7;
    const colors = [...new Set(evs.map((o) => o.cal.color))].slice(0, 3);
    const tip = [
      ...evs.slice(0, 8).map((o) => `${timeLabel(o, key)}  ${o.ev.title}`),
      evs.length > 8 ? `…i ${evs.length - 8} więcej` : '',
      ...rems.map((r) => new Date(r.when).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' }) + '  🔔 ' + r.title),
    ].filter(Boolean).join('\n');
    cells.push(h('button', {
      class: ['cal-c', isToday && 'today', (rems.length || evs.length) && 'has', dow >= 5 && 'weekend', date < today0 && 'past', wd.sel === ymd(date) && 'sel'],
      'data-tip': tip || 'Pokaż dzień ' + date.toLocaleDateString('pl-PL', { day: 'numeric', month: 'long' }),
      onClick: () => { wd.sel = wd.sel === ymd(date) ? null : ymd(date); markAnim('cal:' + wd.id); commit('workspaces'); },
    }, String(d),
    colors.length || rems.length
      ? h('span', { class: 'cal-dots' }, colors.map((c) => h('i', { style: { background: c } })), rems.length ? h('i', { class: 'rem' }) : null)
      : null));
  }
  const shift = (n) => { wd.ym = new Date(ym.getFullYear(), ym.getMonth() + n, 1).getTime(); commit('workspaces'); };

  // panel wybranego dnia albo „Najbliższe”
  let panel;
  if (wd.sel) {
    const day = fromYmd(wd.sel);
    const key = day.toDateString();
    const evs = eventsBetween(day.getTime(), day.getTime() + 864e5).filter((o) => daysOf(o).includes(key));
    const rems = S.reminders.filter((r) => !r.done && new Date(r.when).toDateString() === key);
    panel = applyAnim(h('div', { class: 'cal-panel' },
      h('div', { class: 'cal-panel-head' },
        h('strong', null, day.toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' })),
        h('button', { class: 'icon-btn sm', 'data-tip': 'Zamknij', onClick: () => { wd.sel = null; commit('workspaces'); } }, icon('x', 13))),
      evs.length || rems.length
        ? h('div', { class: 'cal-list' },
            evs.map((o) => eventRow(o, key)),
            rems.map((r) => h('div', { class: 'cal-ev rem', style: { '--ev': 'var(--accent)' }, 'data-tip': r.title },
              h('i', { class: 'cal-ev-bar' }),
              h('div', { class: 'cal-ev-main' }, h('div', { class: 'cal-ev-title' }, '🔔 ' + r.title), h('div', { class: 'cal-ev-meta' }, new Date(r.when).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' }) + ' · przypomnienie')))))
        : h('p', { class: 'muted small cal-empty' }, 'Brak wydarzeń tego dnia.'),
      h('button', { class: 'btn sm ghost', onClick: () => {
        const dd = new Date(day);
        if (key === now.toDateString()) dd.setHours(now.getHours() + 1, 0, 0, 0);
        else dd.setHours(9, 0, 0, 0);
        reminderDialog({ when: dd.getTime() });
      } }, icon('plus', 13), 'Przypomnienie na ten dzień')), 'cal:' + wd.id, 'expand', 300);
  } else if (S.calendars.length) {
    const t = Date.now();
    const next = eventsBetween(t - 864e5, t + 30 * 864e5).filter((o) => o.end > t).slice(0, 4);
    panel = h('div', { class: 'cal-panel upcoming' },
      h('div', { class: 'cm-label' }, 'Najbliższe'),
      next.length ? h('div', { class: 'cal-list' }, next.map((o) => eventRow(o))) : h('p', { class: 'muted small cal-empty' }, 'Nic w ciągu 30 dni.'));
  } else {
    panel = h('button', { class: 'cal-import-hint', onClick: () => importCalendars() }, icon('upload', 14),
      h('span', null, 'Importuj kalendarz (.ics) z Google, Apple lub Outlooka – albo upuść plik tutaj'));
  }

  const wrap = h('div', { class: 'cal-wrap' },
    h('div', { class: 'cal-head' },
      h('button', { class: 'icon-btn sm', onClick: () => shift(-1) }, icon('chevronLeft', 14)),
      h('strong', { class: 'grow', style: { textAlign: 'center', textTransform: 'capitalize' } }, ym.toLocaleDateString('pl-PL', { month: 'long', year: 'numeric' })),
      ym.getMonth() !== now.getMonth() || ym.getFullYear() !== now.getFullYear() ? h('button', { class: 'btn sm ghost', onClick: () => { delete wd.ym; commit('workspaces'); } }, 'Dziś') : null,
      h('button', { class: 'icon-btn sm', onClick: () => shift(1) }, icon('chevronRight', 14))),
    h('div', { class: 'cal-grid' }, ['Pn', 'Wt', 'Śr', 'Cz', 'Pt', 'So', 'Nd'].map((d) => h('span', { class: 'cal-c dow' }, d)), cells),
    panel,
    h('div', { class: 'cal-drop-hint' }, icon('upload', 16), 'Upuść, aby zaimportować'));
  acceptIcsDrop(wrap);
  return wrap;
}

/* --- zegar ze strefami --- */

function clockW(wd) {
  wd.zones ||= [];
  const zoneName = (tz) => tz.split('/').pop().replace(/_/g, ' ');
  const offset = (tz) => {
    try {
      return new Intl.DateTimeFormat('pl-PL', { timeZone: tz, timeZoneName: 'shortOffset' }).formatToParts(new Date()).find((p) => p.type === 'timeZoneName')?.value || '';
    } catch { return ''; }
  };
  const local = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const zones = [local, ...wd.zones];
  const list = Intl.supportedValuesOf ? Intl.supportedValuesOf('timeZone') : [];
  const dl = h('datalist', { id: 'tz-' + wd.id }, list.map((z) => h('option', { value: z })));
  const input = h('input', { class: 'input', placeholder: 'Dodaj strefę, np. America/New_York', list: 'tz-' + wd.id });
  input.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter') return;
    const v = input.value.trim();
    const match = list.find((z) => z.toLowerCase() === v.toLowerCase()) || list.find((z) => z.toLowerCase().includes(v.toLowerCase().replace(/ /g, '_')));
    if (!match) return toast('Nie znam takiej strefy czasowej.');
    if (!wd.zones.includes(match)) wd.zones.push(match);
    commit('workspaces');
  });
  return [
    h('div', { class: 'zones' }, zones.map((tz, i) => h('div', { class: 'zone' },
      h('div', { class: 'grow' }, h('div', { class: 'label' }, i === 0 ? 'Tutaj · ' + zoneName(tz) : zoneName(tz)), h('div', { class: 'caption' }, offset(tz))),
      h('span', { class: 'zone-time', 'data-tz': tz }, new Date().toLocaleTimeString('pl-PL', { timeZone: tz, hour: '2-digit', minute: '2-digit' })),
      i > 0 ? h('button', { class: 'icon-btn sm hover-only', onClick: () => { wd.zones = wd.zones.filter((z) => z !== tz); commit('workspaces'); } }, icon('x', 12)) : null))),
    input, dl,
  ];
}

/* ---------------- Drzewo ---------------- */

const treeOpen = new Set(['1']);

function treeView() {
  const root = bm.B.root;
  return h('div', { class: 'tree' }, (root.children || []).map((n) => treeNode(n, 0)));
}

function treeNode(n, depth) {
  if (n.url) {
    const r = bookmarkRow(n);
    r.style.paddingLeft = 8 + depth * 14 + 'px';
    return r;
  }
  const open = treeOpen.has(n.id);
  const row = h('div', {
    class: ['row', 'fold', open && 'open'],
    style: { paddingLeft: 8 + depth * 14 + 'px' },
    onClick: (e) => {
      if (e.target.closest('.more')) return;
      if (open) treeOpen.delete(n.id); else treeOpen.add(n.id);
      rerender();
    },
    onDblclick: () => { const w = ws(); if (w.view === 'board') { w.view = 'gallery'; commit('workspaces'); } openFolder(n.id); },
  }, icon('chevronRight', 13, 'chev'), nodeIcon(n, 15), h('span', { class: 'label' }, bm.folderTitle(n)), h('span', { class: 'count' }, String(bm.countIn(n))));
  common(row, n);
  return h('div', null, row, open ? (n.children || []).map((c) => treeNode(c, depth + 1)) : null);
}

export { ui };

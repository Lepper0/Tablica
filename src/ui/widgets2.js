// Nowe widżety: odliczanie, licznik, podręczne teksty, ramka na zdjęcia, daty roczne.
// (Pomodoro jest trybem minutnika w sidebar.js.)

import { h } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { S, ws, commit } from '../lib/store.js';
import { uid, copyText, debounce, imageToDataUrl, pickFile, normalizeUrl } from '../lib/util.js';
import { toast, formDialog } from './kit.js';
import { importCalendars } from './calendars.js';
import { openSettings } from './settings.js';

const save = () => commit('workspaces');
const saveQuiet = debounce(() => commit('workspaces', { render: false }), 400);
const DAY = 864e5;
const day0 = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const plDays = (n) => (n === 1 ? '1 dzień' : `${n} dni`);

/** Domyślne pola nowych widżetów. */
export function newWidgetDefaults(type) {
  const nextYear = new Date(new Date().getFullYear() + 1, 0, 1);
  switch (type) {
    case 'countdown': return { title: 'Odliczanie', date: nextYear.toISOString().slice(0, 10), label: 'Nowy Rok' };
    case 'counter': return { title: 'Licznik', value: 0, step: 1, goal: 0, unit: '', reset: 'none', resetKey: '' };
    case 'snippets': return { title: 'Podręczne teksty', items: [] };
    case 'photo': return { title: 'Zdjęcia', photos: [], index: 0, change: 'tab', fit: 'cover', link: '' };
    case 'dates': return { title: 'Ważne daty', items: [], showYears: true };
    default: return {};
  }
}

/** Dodatkowe pozycje menu widżetu (⋯). */
export function widgetMenuExtra(wd) {
  switch (wd.type) {
    case 'countdown': return [{ icon: 'calendar', label: 'Zmień datę…', run: () => editCountdown(wd) }];
    case 'calendar': return [
      { icon: 'upload', label: 'Importuj kalendarz (.ics)…', run: () => importCalendars() },
      { icon: 'settings', label: 'Zarządzaj kalendarzami…', run: () => openSettings('calendars') },
    ];
    case 'counter': return [{ icon: 'settings', label: 'Ustawienia licznika…', run: () => editCounter(wd) }];
    case 'photo': return [
      { icon: 'image', label: 'Dodaj zdjęcia…', run: () => addPhotos(wd) },
      { icon: 'settings', label: 'Ustawienia ramki…', run: () => editPhoto(wd) },
    ];
    case 'dates': return [
      { icon: 'plus', label: 'Dodaj datę…', run: () => addDate(wd) },
      { icon: 'copy', label: 'Wklej listę…', run: () => pasteDates(wd) },
      { icon: wd.showYears ? 'eyeOff' : 'eye', label: wd.showYears ? 'Ukryj lata' : 'Pokaż lata', run: () => { wd.showYears = !wd.showYears; save(); } },
    ];
    default: return [];
  }
}

export function widgetBody2(wd) {
  switch (wd.type) {
    case 'countdown': return countdownW(wd);
    case 'counter': return counterW(wd);
    case 'snippets': return snippetsW(wd);
    case 'photo': return photoW(wd);
    case 'dates': return datesW(wd);
    default: return null;
  }
}

/* ---------------- Odliczanie ---------------- */

function countdownW(wd) {
  const target = day0(new Date(wd.date + 'T00:00'));
  const diff = Math.round((target - day0()) / DAY);
  const big = diff === 0 ? 'Dziś!' : plDays(Math.abs(diff));
  const sub = diff === 0 ? '' : diff > 0 ? 'zostało' : 'temu';
  return h('button', { class: 'cd-box', 'data-tip': 'Zmień datę', onClick: () => editCountdown(wd) },
    h('div', { class: 'cd-num' }, big),
    sub ? h('div', { class: 'cd-sub' }, sub) : null,
    h('div', { class: 'cd-label' }, (wd.label ? wd.label + ' · ' : '') + target.toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' })));
}

async function editCountdown(wd) {
  const v = await formDialog({ title: 'Odliczanie', fields: [
    { name: 'label', label: 'Do czego', value: wd.label || '', placeholder: 'np. Wakacje' },
    { name: 'date', label: 'Data', type: 'date', value: wd.date },
  ] });
  if (!v || !v.date) return;
  wd.label = v.label.trim();
  wd.date = v.date;
  save();
}

/* ---------------- Licznik ---------------- */

function periodKey(reset) {
  const d = new Date();
  if (reset === 'daily') return d.toDateString();
  if (reset === 'weekly') {
    const monday = day0(new Date(d.getTime() - ((d.getDay() + 6) % 7) * DAY));
    return 'w' + monday.toDateString();
  }
  return '';
}

function counterW(wd) {
  // automatyczne zerowanie: nowy dzień albo tydzień
  const key = periodKey(wd.reset);
  if (wd.reset !== 'none' && wd.resetKey !== key) {
    if (wd.resetKey) wd.value = 0;
    wd.resetKey = key;
    saveQuiet();
  }
  const add = (e, sign) => {
    wd.value = Math.round((wd.value + sign * (wd.step || 1) * (e.shiftKey ? 10 : 1)) * 1000) / 1000;
    save();
  };
  const goal = Number(wd.goal) || 0;
  const pct = goal ? Math.max(0, Math.min(100, (wd.value / goal) * 100)) : 0;
  const val = h('button', { class: 'cnt-val', 'data-tip': 'Kliknij, żeby wpisać', onClick: async () => {
    const v = await formDialog({ title: 'Wartość', fields: [{ name: 'v', label: 'Wartość', type: 'number', value: String(wd.value) }] });
    if (v && v.v !== '' && !Number.isNaN(Number(v.v))) { wd.value = Number(v.v); save(); }
  } }, String(wd.value), wd.unit ? h('small', null, ' ' + wd.unit) : null);
  return [
    h('div', { class: 'cnt-row' },
      h('button', { class: 'cnt-btn', 'data-tip': `−${wd.step || 1} (Shift: ×10)`, onClick: (e) => add(e, -1) }, icon('minus', 18)),
      val,
      h('button', { class: 'cnt-btn', 'data-tip': `+${wd.step || 1} (Shift: ×10)`, onClick: (e) => add(e, 1) }, icon('plus', 18))),
    goal ? h('div', { class: 'cnt-goal' }, h('div', { class: 'cnt-bar' }, h('i', { style: { width: pct + '%' } })), h('small', null, `${wd.value} / ${goal}${wd.unit ? ' ' + wd.unit : ''}${wd.reset !== 'none' ? (wd.reset === 'daily' ? ' · dziś' : ' · w tym tygodniu') : ''}`)) : null,
  ];
}

async function editCounter(wd) {
  const v = await formDialog({ title: 'Ustawienia licznika', fields: [
    { name: 'step', label: 'Krok', type: 'number', value: String(wd.step || 1) },
    { name: 'goal', label: 'Cel (0 = bez celu)', type: 'number', value: String(wd.goal || 0) },
    { name: 'unit', label: 'Jednostka', value: wd.unit || '', placeholder: 'np. ml, strony, km' },
    { name: 'reset', label: 'Zerowanie', type: 'select', value: wd.reset || 'none', options: [{ value: 'none', label: 'Nigdy' }, { value: 'daily', label: 'Codziennie' }, { value: 'weekly', label: 'Co tydzień (poniedziałek)' }] },
  ] });
  if (!v) return;
  wd.step = Math.abs(Number(v.step)) || 1;
  wd.goal = Math.max(0, Number(v.goal) || 0);
  wd.unit = v.unit.trim();
  if (wd.reset !== v.reset) wd.resetKey = periodKey(v.reset);
  wd.reset = v.reset;
  save();
}

/* ---------------- Podręczne teksty ---------------- */

function snippetsW(wd) {
  wd.items ||= [];
  const rows = wd.items.map((it) => h('div', { class: 'snip' },
    h('button', { class: 'snip-main', 'data-tip': 'Kliknij, żeby skopiować', onClick: async () => { await copyText(it.text); toast(`Skopiowano „${it.label}”`, { icon: 'copy', timeout: 2000 }); } },
      it.emoji ? h('span', { class: 'emoji' }, it.emoji) : icon('copy', 14), h('span', { class: 'grow' }, it.label)),
    h('button', { class: 'icon-btn sm hover-only', 'data-tip': 'Edytuj', onClick: () => editSnippet(wd, it) }, icon('edit', 13)),
    h('button', { class: 'icon-btn sm hover-only', 'data-tip': 'Usuń', onClick: () => { wd.items = wd.items.filter((x) => x !== it); save(); } }, icon('x', 13))));
  return [
    rows.length ? h('div', { class: 'snip-list' }, rows) : h('p', { class: 'muted small' }, 'Teksty, które często wklejasz – adres, numer konta, gotowa odpowiedź. Klik kopiuje.'),
    h('button', { class: 'btn sm ghost', onClick: () => editSnippet(wd) }, icon('plus', 14), 'Dodaj tekst'),
  ];
}

async function editSnippet(wd, it) {
  const v = await formDialog({ title: it ? 'Edytuj tekst' : 'Nowy tekst', fields: [
    { name: 'label', label: 'Nazwa', value: it?.label || '', placeholder: 'np. Adres do wysyłki' },
    { name: 'emoji', label: 'Emoji (opcjonalnie)', value: it?.emoji || '' },
    { name: 'text', label: 'Tekst do skopiowania', type: 'textarea', value: it?.text || '' },
  ], validate: (x) => (!x.text.trim() ? 'Wpisz tekst.' : null) });
  if (!v) return;
  const data = { label: v.label.trim() || v.text.trim().slice(0, 30), emoji: v.emoji.trim().slice(0, 4), text: v.text };
  if (it) Object.assign(it, data);
  else wd.items.push({ id: uid(), ...data });
  save();
}

/* ---------------- Ramka na zdjęcia ---------------- */

/** Zdjęcia są w S.images (jak obrazki tła), widżet trzyma tylko ich numery. */
function photoUrl(id) {
  return S.images?.[id] || '';
}

function currentPhoto(wd) {
  const list = (wd.photos || []).filter((id) => photoUrl(id));
  if (!list.length) return null;
  let i = wd.index || 0;
  if (wd.change === 'minute') i = Math.floor(Date.now() / 60e3);
  else if (wd.change === 'daily') i = Math.floor(day0() / DAY);
  else if (wd.change === 'tab') i = (wd.index || 0) + TAB_SEED;
  return { list, i: ((i % list.length) + list.length) % list.length };
}

// „Co nową kartę”: licznik otwarć karty, zwiększany raz na załadowanie strony
const TAB_SEED = (() => {
  const n = (Number(localStorage.getItem('tablicaPhotoSeed')) || 0) + 1;
  localStorage.setItem('tablicaPhotoSeed', String(n));
  return n;
})();

function photoW(wd) {
  const cur = currentPhoto(wd);
  if (!cur) {
    return [h('p', { class: 'muted small' }, 'Do 6 zdjęć w ramce. Zostają tylko na tym komputerze.'), h('button', { class: 'btn sm', onClick: () => addPhotos(wd) }, icon('image', 14), 'Dodaj zdjęcia')];
  }
  const step = (d) => { wd.change = 'manual'; wd.index = cur.i + d; save(); };
  const img = h('img', { class: ['ph-img', wd.fit === 'contain' && 'contain'], src: photoUrl(cur.list[cur.i]), alt: '' });
  const frame = wd.link
    ? h('a', { class: 'ph-frame', href: normalizeUrl(wd.link), title: wd.link }, img)
    : h('div', { class: 'ph-frame' }, img);
  return [
    frame,
    cur.list.length > 1 ? h('div', { class: 'ph-nav' },
      h('button', { class: 'icon-btn sm', onClick: () => step(-1) }, icon('chevronLeft', 14)),
      h('span', { class: 'muted small' }, `${cur.i + 1} / ${cur.list.length}`),
      h('button', { class: 'icon-btn sm', onClick: () => step(1) }, icon('chevronRight', 14))) : null,
  ];
}

async function addPhotos(wd) {
  wd.photos ||= [];
  const room = 6 - wd.photos.length;
  if (room <= 0) return toast('Ramka mieści 6 zdjęć – usuń któreś w ustawieniach ramki.');
  const files = await pickFiles('image/*');
  if (!files.length) return;
  S.images ||= {};
  for (const f of files.slice(0, room)) {
    const id = 'ph' + uid();
    S.images[id] = await imageToDataUrl(f, 1280, false);
    wd.photos.push(id);
  }
  commit(['workspaces', 'images']);
  if (files.length > room) toast(`Dodano ${room} – ramka mieści 6 zdjęć.`);
}

function pickFiles(accept) {
  return new Promise((resolve) => {
    const inp = h('input', { type: 'file', accept, multiple: true, style: { display: 'none' } });
    inp.addEventListener('change', () => { resolve([...inp.files]); inp.remove(); });
    document.body.appendChild(inp);
    inp.click();
  });
}

async function editPhoto(wd) {
  const v = await formDialog({ title: 'Ramka na zdjęcia', fields: [
    { name: 'change', label: 'Zmiana zdjęcia', type: 'select', value: wd.change || 'tab', options: [{ value: 'tab', label: 'Co nową kartę' }, { value: 'minute', label: 'Co minutę' }, { value: 'daily', label: 'Codziennie' }, { value: 'manual', label: 'Tylko strzałkami' }] },
    { name: 'fit', label: 'Dopasowanie', type: 'select', value: wd.fit || 'cover', options: [{ value: 'cover', label: 'Wypełnij ramkę' }, { value: 'contain', label: 'Pokaż całe' }] },
    { name: 'link', label: 'Link po kliknięciu (opcjonalnie)', value: wd.link || '', placeholder: 'np. photos.google.com' },
    { name: 'clear', label: 'Usuń zdjęcia', type: 'select', value: 'no', options: [{ value: 'no', label: 'Zostaw' }, { value: 'current', label: 'Usuń bieżące zdjęcie' }, { value: 'all', label: 'Usuń wszystkie' }] },
  ] });
  if (!v) return;
  Object.assign(wd, { change: v.change, fit: v.fit, link: v.link.trim() });
  if (v.clear !== 'no') {
    const cur = currentPhoto(wd);
    const gone = v.clear === 'all' ? [...(wd.photos || [])] : cur ? [cur.list[cur.i]] : [];
    wd.photos = (wd.photos || []).filter((id) => !gone.includes(id));
    for (const id of gone) delete S.images[id];
    commit(['workspaces', 'images']);
    return;
  }
  save();
}

/** Numery zdjęć używanych przez widżety (żeby porządkowanie obrazków ich nie skasowało). */
export function usedPhotoIds() {
  const out = new Set();
  for (const w of S.workspaces) for (const wd of w.widgets || []) if (wd.type === 'photo') for (const id of wd.photos || []) out.add(id);
  return out;
}

/* ---------------- Daty roczne ---------------- */

function nextOccurrence(it, from = day0()) {
  let d = new Date(from.getFullYear(), it.m - 1, it.d);
  if (d < from) d = new Date(from.getFullYear() + 1, it.m - 1, it.d);
  return d;
}

function datesW(wd) {
  wd.items ||= [];
  if (!wd.items.length) {
    return [h('p', { class: 'muted small' }, 'Urodziny, rocznice, imieniny – co roku. Dzień wcześniej i w dniu Tablica przypomni dymkiem.'),
      h('div', { class: 'row-gap' }, h('button', { class: 'btn sm', onClick: () => addDate(wd) }, icon('plus', 14), 'Dodaj'), h('button', { class: 'btn sm ghost', onClick: () => pasteDates(wd) }, 'Wklej listę'))];
  }
  const today = day0();
  const sorted = wd.items.map((it) => ({ it, at: nextOccurrence(it, today) })).sort((a, b) => a.at - b.at);
  const expanded = !!wd.expanded;
  const shown = expanded ? sorted : sorted.slice(0, 4);
  const row = ({ it, at }, lead) => {
    const days = Math.round((at - today) / DAY);
    const when = days === 0 ? 'dziś' : days === 1 ? 'jutro' : `za ${plDays(days)}`;
    const years = wd.showYears && it.y ? at.getFullYear() - it.y : null;
    return h('div', { class: ['date-row', lead && 'lead', days <= 1 && 'soon'] },
      h('div', { class: 'grow' }, h('div', { class: 'label' }, it.name, years != null ? h('span', { class: 'muted' }, ` · ${years} ${years === 1 ? 'rok' : 'lat'}`) : null),
        h('div', { class: 'caption' }, at.toLocaleDateString('pl-PL', { day: 'numeric', month: 'long' }) + ' · ' + when)),
      h('button', { class: 'icon-btn sm hover-only', 'data-tip': 'Usuń', onClick: () => { wd.items = wd.items.filter((x) => x !== it); save(); } }, icon('x', 12)));
  };
  return [
    h('div', { class: 'date-list' }, shown.map((x, i) => row(x, i === 0))),
    sorted.length > 4 ? h('button', { class: 'btn sm ghost', onClick: () => { wd.expanded = !expanded; save(); } }, expanded ? 'Mniej' : `+${sorted.length - 4} więcej`) : null,
  ];
}

/** „14.06.2019”, „14.06”, „14-06-2019”, „2019-06-14” → { d, m, y }. */
export function parseDate(s) {
  s = String(s).trim();
  let m = s.match(/^(\d{4})[-./](\d{1,2})[-./](\d{1,2})$/);
  if (m) return valid({ d: +m[3], m: +m[2], y: +m[1] });
  m = s.match(/^(\d{1,2})[-./ ](\d{1,2})(?:[-./ ](\d{2,4}))?$/);
  if (m) {
    let y = m[3] ? +m[3] : null;
    if (y != null && y < 100) y += y > 30 ? 1900 : 2000;
    return valid({ d: +m[1], m: +m[2], y });
  }
  return null;
}
const valid = (x) => (x.m >= 1 && x.m <= 12 && x.d >= 1 && x.d <= new Date(2024, x.m, 0).getDate() ? x : null);

async function addDate(wd) {
  const v = await formDialog({ title: 'Nowa data', fields: [
    { name: 'name', label: 'Nazwa', placeholder: 'np. Urodziny Ani', autofocus: true },
    { name: 'date', label: 'Dzień i miesiąc (rok opcjonalnie)', placeholder: '14.06.2019' },
  ], validate: (x) => (!x.name.trim() ? 'Podaj nazwę.' : !parseDate(x.date) ? 'Wpisz datę jak 14.06 albo 14.06.2019.' : null) });
  if (!v) return;
  wd.items.push({ id: uid(), name: v.name.trim(), ...parseDate(v.date) });
  save();
}

async function pasteDates(wd) {
  const v = await formDialog({ title: 'Wklej listę dat', subtitle: 'Jedna data w wierszu: nazwa; dzień.miesiąc(.rok) – np. „Ślub; 14.06.2019”.', fields: [
    { name: 'text', label: 'Lista', type: 'textarea', rows: 8, placeholder: 'Urodziny mamy; 3.04\nŚlub; 14.06.2019' },
  ] });
  if (!v) return;
  const ok = [];
  const bad = [];
  for (const line of v.text.split(/\r?\n/).map((x) => x.trim()).filter(Boolean)) {
    const parts = line.split(/[;\t]|,(?=\s*\d)/);
    const date = parts.length > 1 ? parseDate(parts.pop()) : null;
    const name = parts.join(';').trim();
    if (date && name) ok.push({ id: uid(), name, ...date });
    else bad.push(line);
  }
  if (!ok.length) return toast('Nie rozpoznano żadnej daty. Wzór: „Nazwa; 14.06.2019”.', { timeout: 7000 });
  wd.items.push(...ok);
  save();
  toast(`Dodano ${ok.length}` + (bad.length ? `, pominięto ${bad.length}: ${bad.slice(0, 2).join(', ')}${bad.length > 2 ? '…' : ''}` : ''), { icon: 'check', timeout: 7000 });
}

/** Raz dziennie przy otwarciu karty: dymek o datach dziś i jutro. */
export function datesToast() {
  const key = new Date().toDateString();
  if (S.global.datesToastDay === key) return;
  const today = day0();
  const soon = [];
  for (const w of S.workspaces) for (const wd of w.widgets || []) if (wd.type === 'dates') {
    for (const it of wd.items || []) {
      const days = Math.round((nextOccurrence(it, today) - today) / DAY);
      if (days <= 1) soon.push((days === 0 ? 'Dziś: ' : 'Jutro: ') + it.name);
    }
  }
  S.global.datesToastDay = key;
  commit('global', { render: false });
  if (soon.length) toast(soon.join(' · '), { icon: 'heart', timeout: 12000 });
}

// Kalendarze z plików .ics (Google, Apple, Outlook…): import, przechowywanie, wyszukiwanie wydarzeń
// do widżetu Kalendarz i sekcja w ustawieniach.

import { h } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { S, commit, FOLDER_COLORS } from '../lib/store.js';
import { uid, relTime, plural } from '../lib/util.js';
import { parseICS, occurrences, unzipIcs } from '../lib/ics.js';
import { toast, confirmDialog, toggle, colorDots, popover } from './kit.js';

const DAY = 864e5;
const KEEP_PAST = 400 * DAY; // starsze jednorazowe wydarzenia pomijamy przy imporcie

/* ---------------- Import ---------------- */

function pickFiles() {
  return new Promise((resolve) => {
    const i = document.createElement('input');
    i.type = 'file';
    i.multiple = true;
    i.accept = '.ics,.ical,.ifb,.zip,text/calendar,application/zip';
    i.onchange = () => resolve([...(i.files || [])]);
    i.click();
  });
}

function nextColor() {
  const used = new Set(S.calendars.map((c) => c.color));
  const order = [6, 4, 0, 7, 1, 5, 8, 2, 3, 9, 10].map((i) => FOLDER_COLORS[i]);
  return order.find((c) => !used.has(c)) || order[S.calendars.length % order.length];
}

/** Rozpakowuje wskazane pliki do listy { name, text } (ZIP z Google rozpakowywany automatycznie). */
async function readSources(files) {
  const out = [];
  for (const f of files) {
    if (/\.zip$/i.test(f.name) || f.type === 'application/zip') {
      try {
        out.push(...(await unzipIcs(await f.arrayBuffer())));
      } catch (e) {
        toast(`${f.name}: ${e.message}`, { icon: 'info' });
      }
    } else {
      out.push({ name: f.name, text: await f.text() });
    }
  }
  return out;
}

const baseName = (n) => String(n || 'Kalendarz').replace(/\.(ics|ical|ifb)$/i, '').replace(/_/g, ' ').replace(/@.*$/, '').trim() || 'Kalendarz';

/**
 * Import plików .ics / .zip. Bez `files` otwiera wybór plików.
 * `into` – id kalendarza do zaktualizowania (zastępuje jego wydarzenia).
 * Kalendarz o tej samej nazwie jest aktualizowany zamiast dublowany.
 */
export async function importCalendars(files, { into = null } = {}) {
  files = files?.length ? files : await pickFiles();
  if (!files.length) return 0;
  const sources = await readSources(files);
  if (!sources.length) {
    toast('Nie znalazłem w tym pliku żadnego kalendarza (.ics).', { icon: 'info' });
    return 0;
  }
  const now = Date.now();
  let added = 0;
  let updated = 0;
  let total = 0;
  const failed = [];
  for (const src of sources) {
    let parsed;
    try {
      parsed = parseICS(src.text);
    } catch {
      failed.push(src.name);
      continue;
    }
    if (!/BEGIN:VCALENDAR/i.test(src.text)) {
      failed.push(src.name);
      continue;
    }
    const events = parsed.events.filter((e) => e.rrule || e.end > now - KEEP_PAST);
    total += events.length;
    const name = parsed.name || baseName(src.name);
    let cal = into ? S.calendars.find((c) => c.id === into) : S.calendars.find((c) => c.name.toLowerCase() === name.toLowerCase());
    if (cal) {
      cal.events = events;
      cal.importedAt = now;
      cal.fileName = src.name;
      updated++;
    } else {
      cal = { id: uid(), name, color: nextColor(), visible: true, importedAt: now, fileName: src.name, events };
      S.calendars.push(cal);
      added++;
    }
    if (into) break; // aktualizacja jednego kalendarza – bierzemy pierwszy plik
  }
  if (added || updated) {
    invalidate();
    commit('calendars');
    const parts = [];
    if (added) parts.push(added === 1 ? 'dodano kalendarz' : `dodano ${added} kalendarze`);
    if (updated) parts.push(updated === 1 ? 'zaktualizowano kalendarz' : `zaktualizowano ${updated} kalendarze`);
    toast(`${parts.join(', ')} – ${plural(total, 'wydarzenie', 'wydarzenia', 'wydarzeń')}`.replace(/^./, (c) => c.toUpperCase()), { icon: 'calendar' });
  }
  if (failed.length) toast(`Nie udało się odczytać: ${failed.join(', ')}`, { icon: 'info', timeout: 7000 });
  return added + updated;
}

export function removeCalendar(id) {
  S.calendars = S.calendars.filter((c) => c.id !== id);
  invalidate();
  commit('calendars');
}

/* ---------------- Wyszukiwanie wydarzeń ---------------- */

let memo = { key: '', list: [] };
let version = 0;
function invalidate() {
  version++;
}

/**
 * Wystąpienia wydarzeń z widocznych kalendarzy w przedziale [from, to), posortowane.
 * Zwraca [{ cal, ev, start, end, allDay }].
 */
export function eventsBetween(from, to) {
  const key = `${version}|${S.calendars.length}|${S.calendars.map((c) => c.visible + c.color + c.importedAt).join()}|${from}|${to}`;
  if (memo.key === key) return memo.list;
  const list = [];
  for (const cal of S.calendars) {
    if (cal.visible === false) continue;
    for (const ev of cal.events || []) {
      for (const o of occurrences(ev, from, to)) list.push({ cal, ev, start: o.start, end: o.end, allDay: ev.allDay });
    }
  }
  list.sort((a, b) => a.start - b.start || (b.allDay - a.allDay) || a.ev.title.localeCompare(b.ev.title));
  memo = { key, list };
  return list;
}

/** Dni (toDateString), na które przypada wystąpienie – wydarzenia wielodniowe zajmują kilka dni. */
export function daysOf(o) {
  const out = [];
  const s = new Date(o.start);
  let d = new Date(s.getFullYear(), s.getMonth(), s.getDate());
  // koniec wyłączny: wydarzenie do 00:00 następnego dnia nie zajmuje tamtego dnia
  const endT = Math.max(o.start + 1, o.end) - 1;
  for (let i = 0; i < 62 && d.getTime() <= endT; i++) {
    out.push(d.toDateString());
    d = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1);
  }
  return out;
}

const hm = (t) => new Date(t).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });

/** Opis godziny wystąpienia w kontekście konkretnego dnia. */
export function timeLabel(o, dayStr) {
  if (o.allDay) return 'Cały dzień';
  const days = daysOf(o);
  if (days.length > 1) {
    if (dayStr === days[0]) return 'od ' + hm(o.start);
    if (dayStr === days[days.length - 1]) return 'do ' + hm(o.end);
    return 'Cały dzień';
  }
  return o.end > o.start ? `${hm(o.start)}–${hm(o.end)}` : hm(o.start);
}

/** „dziś 14:00”, „jutro”, „pt, 19 gru 10:30”. */
export function whenLabel(o) {
  const now = new Date();
  const d = new Date(o.start);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const day = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((day - today) / DAY);
  const dayTxt = diff === 0 ? 'dziś' : diff === 1 ? 'jutro' : d.toLocaleDateString('pl-PL', { weekday: 'short', day: 'numeric', month: 'short' });
  if (o.allDay || (o.start <= now.getTime() && o.end > now.getTime() && diff < 0)) return o.allDay ? dayTxt : 'teraz';
  return `${dayTxt} ${hm(o.start)}`;
}

/** Element listy wydarzeń (do widżetu). */
export function eventRow(o, dayStr) {
  const now = Date.now();
  const live = !o.allDay && o.start <= now && o.end > now;
  return h('div', {
    class: ['cal-ev', live && 'live', o.end < now && 'over'],
    style: { '--ev': o.cal.color },
    'data-tip': [o.ev.title, o.ev.location, o.ev.desc ? o.ev.desc.slice(0, 200) : '', o.cal.name].filter(Boolean).join('\n'),
    onClick: o.ev.url ? () => window.open(o.ev.url, '_blank') : null,
  },
  h('i', { class: 'cal-ev-bar' }),
  h('div', { class: 'cal-ev-main' },
    h('div', { class: 'cal-ev-title' }, o.ev.title),
    h('div', { class: 'cal-ev-meta' }, dayStr ? timeLabel(o, dayStr) : whenLabel(o), o.ev.location ? ' · ' + o.ev.location : '')),
  live ? h('span', { class: 'cal-ev-live' }, 'teraz') : null);
}

/** Pozwala upuścić plik .ics/.zip na element (np. widżet Kalendarz). */
export function acceptIcsDrop(el) {
  const isFile = (e) => [...(e.dataTransfer?.types || [])].includes('Files');
  el.addEventListener('dragover', (e) => {
    if (!isFile(e)) return;
    e.preventDefault();
    e.stopPropagation();
    el.classList.add('ics-drop');
  });
  el.addEventListener('dragleave', (e) => {
    if (!el.contains(e.relatedTarget)) el.classList.remove('ics-drop');
  });
  el.addEventListener('drop', (e) => {
    if (!isFile(e)) return;
    e.preventDefault();
    e.stopPropagation();
    el.classList.remove('ics-drop');
    const files = [...e.dataTransfer.files].filter((f) => /\.(ics|ical|zip)$/i.test(f.name) || /calendar|zip/.test(f.type));
    if (files.length) importCalendars(files);
    else toast('Upuść plik kalendarza .ics (albo ZIP z eksportu Google).', { icon: 'info' });
  });
}

/* ---------------- Ustawienia → Kalendarze ---------------- */

export function calendarsSection(repaint, { group, row }) {
  const howTo = h('details', { class: 'steps cal-howto' },
    h('summary', null, 'Skąd wziąć plik .ics?'),
    h('div', { class: 'cal-howto-body' },
      h('strong', null, 'Google Calendar'),
      h('ol', null,
        h('li', null, 'Na komputerze otwórz calendar.google.com → ⚙ Ustawienia → Importuj i eksportuj → Eksportuj.'),
        h('li', null, 'Pobierze się plik ZIP – zaimportuj go w całości, Tablica sama go rozpakuje (każdy kalendarz osobno).'),
        h('li', null, 'Jeden kalendarz: Ustawienia → wybierz kalendarz po lewej → „Eksportuj kalendarz”.')),
      h('strong', null, 'Apple Kalendarz (Mac)'),
      h('ol', null,
        h('li', null, 'W aplikacji Kalendarz zaznacz kalendarz na liście po lewej.'),
        h('li', null, 'Plik → Eksportuj → Eksportuj… i zapisz plik .ics.'),
        h('li', null, 'Na iPhonie nie ma eksportu – zrób to na Macu albo dodaj kalendarze iCloud do Google.')),
      h('strong', null, 'Outlook'),
      h('ol', null,
        h('li', null, 'outlook.com → Ustawienia → Kalendarz → Kalendarze udostępnione → Opublikuj kalendarz → link ICS.'),
        h('li', null, 'Otwórz link ICS w przeglądarce – pobierze się plik .ics do zaimportowania.'))));

  const list = S.calendars.map((cal) => {
    const colorBtn = h('button', {
      class: 'cal-color-btn',
      style: { background: cal.color },
      'data-tip': 'Kolor kalendarza',
      onClick: (e) => popover(e.currentTarget, h('div', { class: 'pop-pad', style: { width: '340px' } },
        h('div', { class: 'cm-label' }, 'Kolor kalendarza'),
        colorDots(FOLDER_COLORS, cal.color, (c) => { cal.color = c || cal.color; invalidate(); commit('calendars'); repaint(); }, { custom: true }))),
    });
    const name = h('input', { class: 'input sm cal-name', value: cal.name, onChange: (e) => { cal.name = e.target.value.trim() || cal.name; commit('calendars'); } });
    const repeating = (cal.events || []).filter((e) => e.rrule).length;
    return h('div', { class: ['cal-row', cal.visible === false && 'off'] },
      colorBtn,
      h('div', { class: 'grow' },
        name,
        h('div', { class: 'caption' }, `${plural(cal.events?.length || 0, 'wydarzenie', 'wydarzenia', 'wydarzeń')}${repeating ? `, w tym powtarzające się: ${repeating}` : ''} · zaimportowano ${relTime(cal.importedAt)}`)),
      toggle(cal.visible !== false, (v) => { cal.visible = v; invalidate(); commit('calendars'); repaint(); }),
      h('button', { class: 'btn sm', 'data-tip': 'Zastąp wydarzenia nowszym plikiem tego kalendarza', onClick: async () => { if (await importCalendars(null, { into: cal.id })) repaint(); } }, icon('refresh', 14), 'Zaktualizuj'),
      h('button', { class: 'icon-btn sm', 'data-tip': 'Usuń kalendarz', onClick: async () => {
        if (await confirmDialog({ title: 'Usunąć kalendarz?', message: `„${cal.name}” zniknie z Tablicy. W Google/Apple nic się nie zmieni.`, ok: 'Usuń', danger: true })) {
          removeCalendar(cal.id);
          repaint();
        }
      } }, icon('trash', 14)));
  });

  return [
    h('div', { class: 'backup-status' },
      h('span', { class: 'backup-ico' }, icon('calendar', 20)),
      h('div', { class: 'grow' },
        h('strong', null, S.calendars.length ? `Kalendarze: ${S.calendars.length}` : 'Nie masz jeszcze kalendarzy'),
        h('div', { class: 'caption' }, 'Pliki .ics z Google, Apple, Outlooka i innych. Możesz też upuścić plik na widżet Kalendarz.')),
      h('button', { class: 'btn primary', onClick: async () => { if (await importCalendars()) repaint(); } }, icon('upload', 15), 'Importuj .ics')),
    group('Twoje kalendarze', 'Wydarzenia widać w widżecie Kalendarz (panel boczny albo tablica). Kalendarze nie odświeżają się same – gdy coś zmienisz w Google lub Apple, zaimportuj plik ponownie albo kliknij „Zaktualizuj”.',
      list.length ? list : [row('Brak kalendarzy', 'Kliknij „Importuj .ics” powyżej', null)]),
    group(null, null, [row('Jak wyeksportować kalendarz?', 'Instrukcje dla Google, Apple i Outlooka', howTo, { stack: true, keywords: 'google apple icloud outlook eksport ics' })]),
  ];
}

export { DAY };

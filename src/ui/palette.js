// Paleta poleceń (Ctrl/⌘+K): szybkie szukanie zakładek, folderów, akcji, przestrzeni i ustawień.

import { h } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { S, ws, commit, FOLDER_COLORS } from '../lib/store.js';
import * as bm from '../lib/bm.js';
import { domain, normalizeUrl } from '../lib/util.js';
import { ui, rerender, markAnim } from '../app.js';
import { modal } from './kit.js';
import { importCalendars } from './calendars.js';
import { SPECIAL_THEMES, applySpecial, clearSpecial, inSeason } from './theme.js';
import { nodeIcon, openAllIn, itemMenu, COLOR_NAMES, activeFilterCount, clearFilters } from './items.js';
import { newBookmarkDialog, newFolderDialog, reminderDialog } from './dialogs.js';
import { openFolder, autoArrange } from './views.js';
import { switchWs, focusSearch } from './header.js';
import { openSettings } from './settings.js';
import { openSessions, saveCurrentTabs } from './sessions.js';
import { tidyDuplicates, tidyCleanLinks, tidyShortenTitles, tidyEmptyFolders } from './tidy.js';
import { exportBackup, exportBookmarksHtml } from './backup.js';
import { lanesOn } from './lanes.js';
import { addWidget, sidebarOpen, toggleSidebar, showWidgets } from './sidebar.js';

/** Folder, do którego trafiają nowe zakładki z klawiatury/wklejania/palety. */
export function currentTargetFolder() {
  const w = ws();
  const f = ui.folder[w.id];
  return bm.realFolder(w.view !== 'board' && f && bm.get(f) ? f : w.rootId);
}

/* ---------------- Dopasowanie rozmyte ---------------- */

const fold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/ł/g, 'l');

/** Wynik dopasowania (większy = lepszy) albo -1. Zwraca też pozycje trafionych znaków. */
function score(text, q) {
  const t = fold(text);
  if (!q) return { s: 0, hits: [] };
  const idx = t.indexOf(q);
  if (idx >= 0) {
    let s = 100 - idx * 0.5 - t.length * 0.05;
    if (idx === 0) s += 40;
    else if (/[\s\-_/.(]/.test(t[idx - 1])) s += 25;
    return { s, hits: [[idx, idx + q.length]] };
  }
  // podciąg: litery po kolei, niekoniecznie obok siebie
  let ti = 0;
  let s = 0;
  let run = 0;
  const hits = [];
  for (const ch of q) {
    if (ch === ' ') continue;
    const found = t.indexOf(ch, ti);
    if (found < 0) return { s: -1 };
    if (found === ti && hits.length) {
      run++;
      s += 3 + run;
      hits[hits.length - 1][1] = found + 1;
    } else {
      run = 0;
      s += found === 0 || /[\s\-_/.(]/.test(t[found - 1]) ? 6 : 1;
      hits.push([found, found + 1]);
    }
    ti = found + 1;
  }
  return { s: s - t.length * 0.05, hits };
}

/** Odrzuca luźne dopasowania, gdy na liście są dużo lepsze. */
function relevant(list) {
  if (list.length < 2) return list;
  const min = list[0].s * 0.3;
  let i = list.length;
  while (i > 1 && list[i - 1].s < min) i--;
  list.length = i;
  return list;
}

/** Każde słowo zapytania musi pasować do tytułu lub adresu. */
function matchNode(title, url, words) {
  let total = 0;
  let titleHits = [];
  for (const w of words) {
    const a = score(title, w);
    const b = url ? score(url, w) : { s: -1 };
    if (a.s < 0 && b.s < 0) return null;
    if (a.s >= b.s * 0.8 && a.s >= 0) {
      total += a.s * 1.2;
      titleHits = titleHits.concat(a.hits);
    } else total += b.s * 0.7;
  }
  return { s: total, hits: titleHits };
}

function marked(text, hits) {
  if (!hits?.length) return text;
  // pozycje po „fold” odpowiadają oryginałowi (NFD usuwa tylko znaki łączące, długość liter się zgadza dla polskich znaków)
  const sorted = [...hits].sort((a, b) => a[0] - b[0]);
  const out = [];
  let i = 0;
  for (const [a, b] of sorted) {
    if (a < i) continue;
    out.push(text.slice(i, a), h('mark', null, text.slice(a, b)));
    i = b;
  }
  out.push(text.slice(i));
  return out;
}

/* ---------------- Polecenia ---------------- */

function commands() {
  const w = ws();
  const g = S.global;
  const set = (fn) => () => { fn(); };
  const list = [
    { icon: 'bookmarkPlus', title: 'Nowa zakładka', kbd: 'N', run: () => newBookmarkDialog(currentTargetFolder()) },
    { icon: 'folderPlus', title: 'Nowy folder', run: () => newFolderDialog(currentTargetFolder()) },
    { icon: 'note', title: 'Nowa notatka', run: () => (lanesOn(w) ? addWidget('notes', { board: true }) : addWidget('notes')) },
    { icon: 'widgets', title: 'Nowy widżet…', run: showWidgets },
    { icon: 'bell', title: 'Nowe przypomnienie', run: () => reminderDialog() },
    { icon: 'search', title: 'Szukaj na tablicy', kbd: 'F', run: focusSearch },
    { icon: 'columns', title: 'Widok: Tablica', hint: w.view === 'board' ? 'aktywny' : '', run: set(() => { w.view = 'board'; commit('workspaces'); }) },
    { icon: 'layers', title: 'Widok: Wyśrodkowany', hint: w.view === 'centered' ? 'aktywny' : '', run: set(() => { w.view = 'centered'; commit('workspaces'); }) },
    { icon: 'grid', title: 'Widok: Galeria', hint: w.view === 'gallery' ? 'aktywny' : '', run: set(() => { w.view = 'gallery'; commit('workspaces'); }) },
    { icon: 'moon', title: 'Motyw: Ciemny', run: set(() => { w.theme = 'dark'; commit('workspaces'); }) },
    { icon: 'sun', title: 'Motyw: Jasny', run: set(() => { w.theme = 'light'; commit('workspaces'); }) },
    { icon: 'contrast', title: 'Motyw: Czarny', run: set(() => { w.theme = 'black'; commit('workspaces'); }) },
    { icon: 'monitor', title: 'Motyw: Systemowy', run: set(() => { w.theme = 'system'; commit('workspaces'); }) },
    { icon: g.privacy ? 'eye' : 'eyeOff', title: g.privacy ? 'Wyłącz tryb prywatny' : 'Włącz tryb prywatny', kbd: 'P', run: set(() => { g.privacy = !g.privacy; commit('global'); }) },
    { icon: 'panelRight', title: sidebarOpen() ? 'Ukryj panel boczny' : 'Pokaż panel boczny', kbd: 'B', run: toggleSidebar },
    { icon: 'checkSquare', title: 'Zaznaczanie wielu', kbd: 'S', run: set(() => { ui.selectMode = true; rerender(); }) },
    { icon: 'columns', title: 'Ułóż kolumny automatycznie', run: autoArrange },
    { icon: 'pip', title: 'Pasek i nagłówek (położenie, przestrzenie, przypięte)', run: () => openSettings('toolbar') },
    { icon: 'eyeOff', title: 'Ukryte elementy', run: () => openSettings('content') },
    { icon: 'star', title: 'Ulubione', run: () => { const w2 = ws(); if (w2.view === 'board') { w2.content.favorites = true; commit('workspaces'); } else openFolder('favorites'); } },
    { icon: 'sessions', title: 'Sesje kart', run: openSessions },
    { icon: 'calendar', title: 'Importuj kalendarz (.ics)', run: () => importCalendars() },
    { icon: 'calendar', title: 'Ustawienia: Kalendarze', run: () => openSettings('calendars') },
    { icon: 'download', title: 'Zapisz otwarte karty jako sesję', run: () => saveCurrentTabs() },
    { icon: 'sparkles', title: 'Porządki: usuń duplikaty', run: () => tidyDuplicates() },
    { icon: 'sparkles', title: 'Porządki: wyczyść linki ze śledzenia', run: tidyCleanLinks },
    { icon: 'sparkles', title: 'Porządki: skróć tytuły', run: tidyShortenTitles },
    { icon: 'sparkles', title: 'Porządki: usuń puste foldery', run: tidyEmptyFolders },
    { icon: 'upload', title: 'Eksportuj kopię zapasową', run: exportBackup },
    { icon: 'bookmark', title: 'Eksportuj zakładki (HTML)', run: exportBookmarksHtml },
    { icon: 'trash', title: 'Kosz', hint: S.trash.length ? String(S.trash.length) : '', run: () => openSettings('trash') },
    { icon: 'settings', title: 'Ustawienia', kbd: ',', run: () => openSettings() },
    { icon: 'keyboard', title: 'Skróty klawiszowe', kbd: '?', run: () => openSettings('shortcuts') },
  ];
  for (const t of SPECIAL_THEMES) list.push({ icon: 'sparkles', title: 'Motyw specjalny: ' + t.name, hint: w.special === t.id ? 'aktywny' : inSeason(t) ? 'na teraz' : '', run: () => applySpecial(t.id) });
  if (w.special) list.push({ icon: 'rotate', title: 'Wyłącz motyw specjalny', run: clearSpecial });
  const sections = [
    ['appearance', 'Wygląd', 'palette'], ['board', 'Tablica i galeria', 'grid'], ['content', 'Zawartość tablicy', 'folderTree'],
    ['workspaces', 'Przestrzenie robocze', 'layers'], ['toolbar', 'Pasek i nagłówek', 'panelRight'], ['general', 'Ogólne', 'settings'],
    ['tidy', 'Porządki', 'sparkles'], ['backup', 'Kopia zapasowa', 'archive'], ['permissions', 'Uprawnienia', 'shield'], ['help', 'Pomoc', 'help'],
  ];
  for (const [id, name, ic] of sections) list.push({ icon: ic, title: 'Ustawienia: ' + name, run: () => openSettings(id) });
  if (g.workspacesOn) {
    S.workspaces.forEach((w2, i) => list.push({ emoji: w2.icon, title: 'Przestrzeń: ' + w2.name, kbd: 'Alt+' + (i + 1), hint: w2.id === w.id ? 'aktywna' : '', run: () => switchWs(w2.id) }));
  }
  return list;
}

/* ---------------- Okno palety ---------------- */

let open = null;

export function openPalette(initial = '') {
  if (open) {
    open.input.focus();
    open.input.select();
    return;
  }
  const input = h('input', { class: 'pal-input', placeholder: 'Szukaj…   > polecenia  # tagi i kolory  @ przestrzenie  / foldery', spellcheck: 'false', autocomplete: 'off', value: initial });
  const list = h('div', { class: 'pal-list', role: 'listbox' });
  const footer = h('div', { class: 'pal-foot' },
    h('span', null, h('kbd', null, '↑'), h('kbd', null, '↓'), ' wybierz'),
    h('span', null, h('kbd', null, 'Enter'), ' otwórz'),
    h('span', null, h('kbd', null, 'Ctrl'), '+', h('kbd', null, 'Enter'), ' w tle'),
    h('span', null, h('kbd', null, 'Shift'), '+', h('kbd', null, 'Enter'), ' pokaż'),
    h('span', null, h('kbd', null, 'Tab'), ' więcej'));
  let results = [];
  let sel = 0;

  function build() {
    const raw = input.value.trim();
    const scope = /^[>#@/]/.test(raw) ? raw[0] : '';
    const cmdOnly = scope === '>';
    const q = fold(scope ? raw.slice(1).trim() : raw);
    const words = q.split(/\s+/).filter(Boolean);
    const groups = [];
    const hit = (text) => (words.length ? matchNode(text, '', words) : { s: 0, hits: null });

    if (scope === '#') {
      const g = S.global;
      const tags = [];
      for (const t of S.tags) {
        const m = hit('#' + t.name);
        if (m) tags.push({ icon: 'tag', title: '#' + t.name, hits: m.hits, s: m.s, hint: g.tagFilter === t.id ? 'włączony' : '', run: () => { g.tagFilter = g.tagFilter === t.id ? null : t.id; commit('global'); } });
      }
      const colors = [];
      FOLDER_COLORS.forEach((c, i) => {
        const m = hit(COLOR_NAMES[i]);
        if (m) colors.push({ swatch: c, title: COLOR_NAMES[i], hits: m.hits, s: m.s, hint: g.colorFilter === c ? 'włączony' : '', run: () => { g.colorFilter = g.colorFilter === c ? null : c; commit('global'); } });
      });
      const fav = hit('ulubione');
      if (fav) colors.unshift({ icon: 'star', title: 'Tylko ulubione', hits: fav.hits, hint: g.favFilter ? 'włączony' : '', run: () => { g.favFilter = !g.favFilter; commit('global'); } });
      if (tags.length) groups.push(['Tagi', tags.sort((a, b) => b.s - a.s)]);
      if (colors.length) groups.push(['Kolory i ulubione', colors]);
      if (activeFilterCount()) groups.push(['Filtry', [{ icon: 'x', title: 'Wyłącz wszystkie filtry', run: clearFilters }]]);
    } else if (scope === '@') {
      const items = [];
      S.workspaces.forEach((w2, i) => {
        const m = hit(w2.name);
        if (m) items.push({ emoji: w2.icon, title: w2.name, hits: m.hits, kbd: 'Alt+' + (i + 1), hint: w2.id === ws().id ? 'aktywna' : '', run: () => switchWs(w2.id) });
      });
      if (!S.global.workspacesOn) items.push({ icon: 'layers', title: 'Przestrzenie robocze – ustawienia', sub: 'Osobne układy, np. Praca i Hobby', run: () => openSettings('workspaces') });
      groups.push(['Przestrzenie', items]);
    } else if (scope === '/') {
      const fs = [];
      for (const { node } of bm.allFolders()) {
        const m = words.length ? matchNode(bm.folderTitle(node), '', words) : { s: 0, hits: null };
        if (m) fs.push({ ...folderItem(node, m.hits), s: m.s });
      }
      if (words.length) { fs.sort((a, b) => b.s - a.s); relevant(fs); }
      groups.push(['Foldery', fs.slice(0, 30), fs.length > 30 ? fs.length - 30 : 0]);
    }

    // adres wpisany wprost
    if (!cmdOnly && /^(https?:\/\/)?[^\s/]+\.[a-z]{2,}(\/\S*)?$/i.test(raw)) {
      const url = normalizeUrl(raw);
      groups.push(['Adres', [
        { icon: 'external', title: 'Otwórz ' + domain(url), sub: url, run: (how) => bm.openUrl(url, how || (S.global.newTab ? 'tab' : 'current')) },
        { icon: 'bookmarkPlus', title: 'Dodaj jako zakładkę', sub: 'do „' + bm.folderTitle(bm.get(currentTargetFolder())) + '”', run: () => newBookmarkDialog(currentTargetFolder(), { url }) },
      ]]);
    }

    if (!cmdOnly && scope) { /* zakres #, @ albo / – tylko jego wyniki */ } else if (!cmdOnly) {
      if (!words.length) {
        const visited = bm.allBookmarks().filter((b) => S.visits[b.id]).sort((a, b) => S.visits[b.id] - S.visits[a.id]).slice(0, 6);
        const recent = [...bm.allBookmarks()].sort((a, b) => (b.dateAdded || 0) - (a.dateAdded || 0)).slice(0, visited.length ? 3 : 6);
        if (visited.length) groups.push(['Najczęściej otwierane', visited.map(bmItem)]);
        groups.push(['Ostatnio dodane', recent.filter((r) => !visited.includes(r)).map(bmItem)]);
      } else {
        const bms = [];
        for (const b of bm.allBookmarks()) {
          const m = matchNode(b.title || '', b.url, words);
          if (m) bms.push({ ...bmItem(b, m.hits), s: m.s + Math.min(20, (S.visits[b.id] || 0) * 2) });
        }
        bms.sort((a, b) => b.s - a.s);
        relevant(bms);
        if (bms.length) groups.push(['Zakładki', bms.slice(0, 12), bms.length > 12 ? bms.length - 12 : 0]);
        const fs = [];
        for (const { node } of bm.allFolders()) {
          if (bm.isRootLevel(node) && node.id === '0') continue;
          const m = matchNode(bm.folderTitle(node), '', words);
          if (m) fs.push({ ...folderItem(node, m.hits), s: m.s });
        }
        fs.sort((a, b) => b.s - a.s);
        relevant(fs);
        if (fs.length) groups.push(['Foldery', fs.slice(0, 5)]);
        if (bms.length > 1) groups.push(['Tablica', [{ icon: 'filter', title: `Pokaż wszystkie pasujące na tablicy (${bms.length})`, sub: 'Filtruje tablicę – Esc wyłącza', run: () => showOnBoard(raw) }]]);
      }
      if (!words.length) {
        const tip = (pfx, title, ic) => ({ icon: ic, title, kbd: pfx, keep: true, run: () => { input.value = pfx; sel = 0; build(); input.focus(); } });
        groups.push(['Zakresy', [tip('>', 'Tylko polecenia', 'zap'), tip('#', 'Tagi, kolory i ulubione', 'tag'), tip('@', 'Przestrzenie robocze', 'layers'), tip('/', 'Foldery', 'folder')]]);
      }
    }

    const cmds = [];
    if (scope && !cmdOnly) { /* bez poleceń w zakresach */ } else for (const c of commands()) {
      if (!words.length) { if (cmdOnly || cmds.length < 4) cmds.push(c); continue; }
      const m = matchNode(c.title, '', words);
      if (m) cmds.push({ ...c, hits: m.hits, s: m.s });
    }
    if (words.length) {
      cmds.sort((a, b) => b.s - a.s);
      relevant(cmds);
    }
    if (cmds.length) groups.push(['Polecenia', cmds.slice(0, cmdOnly ? 40 : 6)]);

    if (raw && !scope) {
      groups.push(['Sieć', [{ icon: 'globe', title: `Szukaj „${raw}” w sieci`, sub: 'Brave Search', run: (how) => bm.openUrl('https://search.brave.com/search?q=' + encodeURIComponent(raw), how || 'current') }]]);
    }

    results = [];
    const frag = [];
    for (const [name, items, more] of groups) {
      if (!items.length) continue;
      frag.push(h('div', { class: 'pal-group' }, name, more ? h('span', { class: 'muted' }, ` · i ${more} więcej`) : null));
      for (const it of items) {
        const i = results.length;
        results.push(it);
        frag.push(h('div', {
          class: 'pal-item',
          role: 'option',
          'data-i': i,
          onMousemove: () => { if (sel !== i) { sel = i; mark(); } },
          onMousedown: (e) => { e.preventDefault(); sel = i; run(e.ctrlKey || e.metaKey ? 'bg' : null); },
        },
        h('span', { class: 'pal-ico' }, it.node ? nodeIcon(it.node, 18) : it.emoji ? h('span', { class: 'emoji' }, it.emoji) : it.swatch ? h('i', { class: 'pal-swatch', style: { background: it.swatch } }) : icon(it.icon, 17)),
        h('span', { class: 'pal-text' },
          h('span', { class: 'pal-title' }, marked(it.title, it.hits)),
          it.sub ? h('span', { class: 'pal-sub' }, it.sub) : null),
        it.hint ? h('span', { class: 'pal-hint' }, it.hint) : null,
        it.kbd ? h('kbd', null, it.kbd) : null,
        h('span', { class: 'pal-enter' }, icon('arrowRight', 14))));
      }
    }
    if (!results.length) frag.push(h('div', { class: 'pal-empty' }, icon('search', 22), h('div', null, 'Nic nie znaleziono')));
    list.replaceChildren(...frag);
    sel = Math.min(sel, Math.max(0, results.length - 1));
    mark();
  }

  function bmItem(b, hits) {
    const path = bm.pathTo(b.parentId).slice(1).map((n) => bm.folderTitle(n)).join(' › ');
    return {
      node: b,
      title: b.title || b.url,
      hits,
      sub: domain(b.url) + (path ? '  ·  ' + path : ''),
      hint: ui.openIds.has(b.url) ? 'otwarta' : '',
      run: (how) => {
        bm.recordVisit(b.id);
        bm.openUrl(b.url, how || (S.global.newTab ? 'tab' : 'current'));
      },
      reveal: () => reveal(b),
      menu: (anchor) => itemMenu(b, anchor),
    };
  }

  function folderItem(n, hits) {
    const path = bm.pathTo(n.parentId).slice(1).map((x) => bm.folderTitle(x)).join(' › ');
    return {
      node: n,
      title: bm.folderTitle(n),
      hits,
      sub: bm.countIn(n) + ' zakładek' + (path ? '  ·  ' + path : ''),
      run: (how) => (how === 'bg' ? openAllIn(n.id) : reveal(n)),
      reveal: () => reveal(n),
      menu: (anchor) => itemMenu(n, anchor),
    };
  }

  function mark() {
    list.querySelectorAll('.pal-item').forEach((el) => el.classList.toggle('sel', Number(el.dataset.i) === sel));
    list.querySelector('.pal-item.sel')?.scrollIntoView({ block: 'nearest' });
  }

  function run(how) {
    const it = results[sel];
    if (!it) return;
    if (it.keep) return it.run();
    m.close();
    if (how === 'reveal' && it.reveal) it.reveal();
    else it.run(how);
  }

  input.addEventListener('input', () => { sel = 0; build(); });
  input.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = (sel + 1) % Math.max(1, results.length); mark(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = (sel - 1 + results.length) % Math.max(1, results.length); mark(); }
    else if (e.key === 'PageDown') { e.preventDefault(); sel = Math.min(results.length - 1, sel + 6); mark(); }
    else if (e.key === 'PageUp') { e.preventDefault(); sel = Math.max(0, sel - 6); mark(); }
    else if (e.key === 'Enter') { e.preventDefault(); run(e.ctrlKey || e.metaKey ? 'bg' : e.shiftKey ? 'reveal' : e.altKey ? 'window' : null); }
    else if (e.key === 'Tab') {
      e.preventDefault();
      const it = results[sel];
      const el = list.querySelector('.pal-item.sel');
      if (it?.menu && el) { const r = el.getBoundingClientRect(); m.close(); it.menu({ x: r.left + 60, y: r.bottom }); }
    }
  });

  const m = modal({
    body: h('div', { class: 'palette' }, h('div', { class: 'pal-head' }, icon('search', 18), input, h('kbd', null, 'Esc')), list, footer),
    width: 640,
    className: 'pal-modal',
    onClose: () => { open = null; },
  });
  open = { input, m };
  build();
  setTimeout(() => { input.focus(); input.select(); }, 0);
}

/** Filtruje tablicę wpisanym tekstem (jak pole wyszukiwania). */
function showOnBoard(text) {
  ui.query = text;
  const s = document.getElementById('search');
  if (s) s.value = text;
  rerender();
}

/** Pokazuje element w jego folderze: przełącza na galerię/kolumnę, przewija i podświetla. */
function reveal(node) {
  const w = ws();
  ui.query = '';
  const s = document.getElementById('search');
  if (s) s.value = '';
  const folderId = node.url ? node.parentId : node.id;
  if (w.view === 'board') {
    // kolumna tablicy: rozwiń zwinięte sekcje i podfoldery na ścieżce
    const rel = bm.relPath(folderId, w.rootId);
    if (rel) {
      const sec = rel[0];
      if (sec) delete w.collapsed[sec.id];
      for (const n of rel.slice(1)) w.openSubs[n.id] = true;
      commit('workspaces');
    } else {
      w.view = 'gallery';
      ui.folder[w.id] = folderId;
      commit('workspaces');
    }
  } else {
    openFolder(folderId);
  }
  markAnim('flash:' + node.id);
  ui.focusId = node.id;
  setTimeout(() => {
    const id = CSS.escape(node.id);
    const el = document.querySelector(`#stage [data-id="${id}"]`);
    const sec = document.querySelector(`#stage [data-section="${id}"]`);
    if (el) {
      el.scrollIntoView({ block: 'center', behavior: 'smooth' });
      el.focus({ preventScroll: true });
    } else if (sec) {
      sec.scrollIntoView({ block: 'center', behavior: 'smooth' });
      sec.classList.remove('enter');
      sec.classList.add('flash');
      setTimeout(() => sec.classList.remove('flash'), 1600);
    }
  }, 140);
  rerender();
}


// Okno ustawień z menu bocznym i wyszukiwarką.

import { emptyArt } from './art.js';
import { h } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { S, ws, commit, makeWs, setRoots, ACCENTS } from '../lib/store.js';
import * as bm from '../lib/bm.js';
import { relTime, fmtDateTime, imageToDataUrl, pickFile, nItems, clone, domain } from '../lib/util.js';
import { nodeIcon } from './items.js';
import { ui } from '../app.js';
import { modal, toggle, seg, stepper, slider, colorDots, row, group, toast, confirmDialog, formDialog } from './kit.js';
import { BG_PRESETS, bgLayers, resolvedTheme, SPECIAL_THEMES, applySpecial, clearSpecial, inSeason, previewEvents, endPreview, bgImageUrl, setBgImage } from './theme.js';
import { FX_TYPES } from './fx.js';
import { autoArrange } from './views.js';
import { setBoardCols } from './lanes.js';
import { HEADER_TOOLS, pickRoot, placeSeg, setPlace } from './header.js';
import { setHidden } from './itemPop.js';
import { calendarsSection } from './calendars.js';
import { iconPicker, rootPicker } from './dialogs.js';
import { tidyDuplicates, tidyCleanLinks, tidyShortenTitles, tidyEmptyFolders, tidyGroupBySite, sortFolder } from './tidy.js';
import { exportBackup, importBackup, listSnapshots, takeSnapshot, restoreSnapshot, chooseMirrorFolder, forgetMirrorFolder, writeMirror, mirrorHandle, exportBookmarksHtml } from './backup.js';
import { restoreWidget } from './sidebar.js';
import { updatesSection } from './updates.js';
import { createCodeDialog, pasteCodeDialog } from './transfer.js';
import { canUseBrowserNewTab, boardShortcut, openShortcutSettings, isBrave } from '../lib/browser.js';

const SECTIONS = [
  { id: 'appearance', label: 'Wygląd', icon: 'palette', desc: 'Jak wygląda Tablica' },
  { id: 'board', label: 'Tablica i galeria', icon: 'grid', desc: 'Jak zakładki są ułożone na tablicy i w galerii' },
  { id: 'content', label: 'Zawartość tablicy', icon: 'folderTree', desc: 'Z jakich zakładek zbudowana jest tablica' },
  { id: 'workspaces', label: 'Przestrzenie robocze', icon: 'layers', desc: 'Osobne układy, np. Praca i Hobby – każdy z własnym wyglądem, kolumnami i notatkami' },
  { id: 'toolbar', label: 'Pasek i nagłówek', icon: 'panel', desc: 'Gdzie pokazują się pasek narzędzi, przestrzenie i przypięte linki' },
  { id: 'general', label: 'Ogólne', icon: 'settings', desc: 'Codzienne zachowanie' },
  { header: 'Dane' },
  { id: 'tidy', label: 'Porządki', icon: 'sparkles', desc: 'Sprzątanie wielu zakładek naraz' },
  { id: 'calendars', label: 'Kalendarze', icon: 'calendar', desc: 'Wydarzenia z Google, Apple i Outlooka z plików .ics' },
  { id: 'trash', label: 'Kosz', icon: 'trash', desc: '' },
  { id: 'backup', label: 'Kopia zapasowa', icon: 'archive', desc: 'Zakładki synchronizuje przeglądarka; resztę trzymamy na tym urządzeniu' },
  { id: 'permissions', label: 'Uprawnienia', icon: 'shield', desc: 'Tablica prosi o dostęp dopiero, gdy funkcja go potrzebuje' },
  { id: 'updates', label: 'Aktualizacje', icon: 'refresh', desc: 'Nowe wersje Tablicy prosto z GitHuba' },
  { header: '' },
  { id: 'shortcuts', label: 'Skróty klawiszowe', icon: 'keyboard', desc: 'Wszystko z klawiatury', kbd: '?' },
  { id: 'help', label: 'Pomoc i wskazówki', icon: 'help', desc: 'Jak najlepiej korzystać z Tablicy' },
];

let current = 'appearance';
let lastShown = null;
let modalApi = null;

export function openSettings(section) {
  if (section) current = section;
  if (modalApi) { modalApi.close(); modalApi = null; }
  lastShown = null;
  const search = h('input', { type: 'search', placeholder: 'Szukaj w ustawieniach', 'aria-label': 'Szukaj w ustawieniach', class: 'set-search-input' });
  const nav = h('nav', { class: 'set-nav' });
  const content = h('div', { class: 'set-content' });

  function paintNav() {
    nav.replaceChildren(...SECTIONS.map((s) => s.header != null
      ? h('div', { class: 'set-nav-h' }, s.header)
      : h('button', { class: ['set-nav-item', current === s.id && !search.value && 'active'], onClick: () => { search.value = ''; current = s.id; paintNav(); paint(); } },
          icon(s.icon, 17), h('span', null, s.label), s.kbd ? h('kbd', null, s.kbd) : null)));
  }

  function paint() {
    endPreview();
    const q = search.value.trim().toLowerCase();
    const scroll = content.scrollTop;
    if (q) {
      const blocks = [];
      for (const s of SECTIONS) {
        if (!s.id) continue;
        const body = h('div', null, sectionBody(s.id, paint));
        let hits = 0;
        body.querySelectorAll('.set-row').forEach((r) => {
          const ok = (r.dataset.search || r.textContent.toLowerCase()).includes(q) || s.label.toLowerCase().includes(q);
          r.hidden = !ok;
          if (ok) hits++;
        });
        body.querySelectorAll('.set-group').forEach((g) => { if (!g.querySelector('.set-row:not([hidden])') && g.querySelector('.set-row')) g.hidden = true; });
        if (hits) blocks.push(h('h2', { class: 'set-h2 small' }, icon(s.icon, 16), s.label), body);
      }
      content.replaceChildren(...(blocks.length ? blocks : [h('div', { class: 'empty-state small' }, 'Brak pasujących ustawień.')]));
    } else {
      const s = SECTIONS.find((x) => x.id === current) || SECTIONS[0];
      content.replaceChildren(
        h('div', { class: 'set-title' }, h('h2', { class: 'set-h2' }, s.label), s.desc ? h('p', { class: 'muted' }, s.desc) : null),
        sectionBody(s.id, paint));
      content.scrollTop = scroll;
      if (lastShown !== s.id) {
        content.classList.remove('swap');
        void content.offsetWidth;
        content.classList.add('swap');
        clearTimeout(content._swapT);
        content._swapT = setTimeout(() => content.classList.remove('swap'), 600);
        content.scrollTop = 0;
        lastShown = s.id;
      }
    }
  }

  search.addEventListener('input', () => { paintNav(); paint(); });
  search.addEventListener('keydown', (e) => { if (e.key === 'Escape' && search.value) { e.stopPropagation(); search.value = ''; paintNav(); paint(); } });
  paintNav();
  paint();

  const side = h('aside', { class: 'set-side' },
    h('label', { class: 'search-box set-search' }, icon('search', 15), search, h('kbd', null, '/')),
    nav,
    h('div', { class: 'set-about' },
      h('img', { src: 'icons/icon48.png', width: 36, height: 36, alt: '' }),
      h('div', null, h('strong', null, 'Tablica'), h('div', { class: 'mono muted' }, 'v' + (chrome.runtime.getManifest?.().version || '2') + ' · wszystko odblokowane'))));

  const box = h('div', { class: 'set-layout' }, side, h('div', { class: 'set-main' }, content),
    h('button', { class: 'icon-btn set-close', 'aria-label': 'Zamknij', 'data-tip': 'Zamknij (Esc)', onClick: () => modalApi?.close() }, icon('x', 18)));
  box.addEventListener('keydown', (e) => {
    if (e.key === '/' && document.activeElement !== search && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)) { e.preventDefault(); search.focus(); }
  });
  modalApi = modal({ body: box, width: 1040, className: 'settings-modal', onClose: () => { endPreview(); modalApi = null; } });
}

function sectionBody(id, repaint) {
  switch (id) {
    case 'appearance': return appearance(repaint);
    case 'board': return board();
    case 'content': return content(repaint);
    case 'workspaces': return workspaces(repaint);
    case 'toolbar': return toolbar();
    case 'general': return general(repaint);
    case 'tidy': return tidy();
    case 'calendars': return calendarsSection(repaint, { group, row });
    case 'trash': return trash(repaint);
    case 'backup': return backup(repaint);
    case 'permissions': return permissions(repaint);
    case 'updates': return updatesSection(repaint);
    case 'shortcuts': return shortcuts();
    case 'help': return help();
    default: return null;
  }
}

const saveWs = () => commit('workspaces');
const saveG = () => commit('global');

/* ---------------- Wygląd ---------------- */

function appearance(repaint) {
  const w = ws();
  const thumbs = h('div', { class: 'bg-thumbs' });
  function paintThumbs() {
    thumbs.replaceChildren(
      h('button', { class: ['bg-thumb', 'tool', w.bg.image && 'active'], 'data-tip': 'Własny obrazek', onClick: async () => {
        const f = await pickFile('image/*');
        if (!f) return;
        const data = await imageToDataUrl(f, 2560, false);
        w.bg.color = '';
        w.bg.on = true;
        setBgImage(w, data);
        paintThumbs();
      } }, w.bg.image ? h('div', { class: 'bg-layer', style: { backgroundImage: `url("${bgImageUrl(w.bg)}")`, backgroundSize: 'cover' } }) : icon('image', 20)),
      h('label', { class: ['bg-thumb', 'tool', w.bg.color && !w.bg.image && 'active'], 'data-tip': 'Jednolity kolor', style: w.bg.color ? { background: w.bg.color } : null },
        icon('pipette', 20),
        h('input', { type: 'color', value: w.bg.color || '#1e1f2a', onInput: (e) => { w.bg.color = e.target.value; w.bg.image = ''; w.bg.on = true; saveWs(); }, onChange: () => paintThumbs() })),
      ...BG_PRESETS.map((p) => {
        const th = h('button', { class: ['bg-thumb', !w.bg.image && !w.bg.color && w.bg.preset === p.id && 'active'], 'data-tip': p.name, onClick: () => { w.bg.preset = p.id; w.bg.image = ''; w.bg.color = ''; w.bg.on = true; saveWs(); paintThumbs(); } });
        const layer = h('div', { class: 'bg-layer' });
        bgLayers(layer, { ...w.bg, preset: p.id, image: '', color: '' }, w.accent, resolvedTheme(w));
        th.appendChild(layer);
        return th;
      }));
  }
  paintThumbs();
  // galeria motywów specjalnych – sezonowe najpierw
  const specials = [...SPECIAL_THEMES].sort((a, b) => inSeason(b) - inSeason(a));
  const specialGrid = h('div', { class: 'special-grid' }, specials.map((t) => {
    const thumb = h('div', { class: 'sp-thumb' });
    const layer = h('div', { class: 'bg-layer' });
    bgLayers(layer, { ...w.bg, image: '', color: '', ...t.bg }, t.accent, t.theme);
    thumb.append(layer, h('span', { class: 'sp-emoji' }, t.emoji || FX_TYPES.find((f) => f.id === t.fx)?.emoji || ''), h('i', { class: 'sp-accent', style: { background: t.accent } }));
    return h('button', {
      ...previewEvents(t), class: ['sp-card', w.special === t.id && 'active'],
      'data-tip': t.desc,
      onClick: () => { applySpecial(t.id); repaint(); },
    }, thumb, h('div', { class: 'sp-name' }, t.name, inSeason(t) ? h('span', { class: 'sp-badge' }, 'na teraz') : null));
  }));
  const fxChips = h('div', { class: 'chips fx-chips' }, FX_TYPES.map((f) => h('button', {
    class: ['chip', (w.fx?.type || 'none') === f.id && 'active'],
    onClick: () => { w.fx = { ...w.fx, type: f.id }; saveWs(); repaint(); },
  }, h('span', { class: 'emoji' }, f.emoji), f.name)));
  return [
    group('Motyw', null, [
      row('Motyw', null, seg([
        { value: 'system', label: 'Systemowy', icon: 'monitor' },
        { value: 'light', label: 'Jasny', icon: 'sun' },
        { value: 'dark', label: 'Ciemny', icon: 'moon' },
        { value: 'black', label: 'Czarny', icon: 'contrast' },
      ], w.theme, (v) => { w.theme = v; saveWs(); repaint(); }, { wide: true }), { stack: true, keywords: 'theme ciemny jasny czarny oled' }),
      row('Czcionka', 'Adresy i skróty zostają w czcionce o stałej szerokości', seg([
        { value: 'sans', label: 'Bezszeryfowa' },
        { value: 'mono', label: 'Mono' },
        { value: 'serif', label: 'Szeryfowa' },
      ], w.font || 'sans', (v) => { w.font = v; saveWs(); }), { keywords: 'font czcionka krój serif mono' }),
    ]),
    group('Kolor akcentu', null, [
      row('Akcent', 'Kolor przycisków, zaznaczeń i aktywnych elementów', colorDots(ACCENTS, w.accent, (c) => { w.accent = c; saveWs(); repaint(); }, { custom: true }), { stack: true, keywords: 'accent kolor' }),
    ]),
    group('Tło', null, [
      row('Tło', 'Wyłączone = jednolity kolor motywu', toggle(w.bg.on, (v) => { w.bg.on = v; saveWs(); }), { keywords: 'background' }),
      row('Wzór tła', null, thumbs, { stack: true, keywords: 'preset obrazek tapeta wallpaper gradient' }),
      w.bg.preset === 'gradient' && !w.bg.image && !w.bg.color ? [
        row('Kolory gradientu', 'Początek domyślnie w kolorze akcentu', h('div', { class: 'row-gap' },
          h('label', { class: 'btn sm color-btn' }, h('i', { class: 'swatch', style: { background: w.bg.gA || w.accent } }), 'Od',
            h('input', { type: 'color', value: w.bg.gA || w.accent, onInput: (e) => { w.bg.gA = e.target.value; saveWs(); }, onChange: () => repaint() })),
          h('label', { class: 'btn sm color-btn' }, h('i', { class: 'swatch', style: { background: w.bg.gB || '#0b0d14' } }), 'Do',
            h('input', { type: 'color', value: w.bg.gB || '#0b0d14', onInput: (e) => { w.bg.gB = e.target.value; saveWs(); }, onChange: () => repaint() }))), { keywords: 'gradient kolory' }),
        row('Kąt gradientu', null, slider(w.bg.gAngle ?? 135, 0, 360, (v) => { w.bg.gAngle = v; saveWs(); }, { fmt: (v) => v + '°' }), { keywords: 'gradient kąt' }),
      ] : null,
      row('Ziarno', 'Delikatny szum – wygładza przejścia kolorów, jak na zdjęciu', toggle(!!w.bg.grain, (v) => { w.bg.grain = v; saveWs(); }), { keywords: 'grain szum ziarno' }),
      row('Intensywność', 'Siła kolorów i wzoru tła', slider(w.bg.intensity, 0, 100, (v) => { w.bg.intensity = v; saveWs(); })),
      row('Odcień', 'Przebarwia wzór. Domyślnie – kolor akcentu', h('div', { class: 'row-gap' },
        h('label', { class: 'btn sm color-btn' }, h('i', { class: 'swatch', style: { background: w.bg.tint || w.accent } }), 'Wybierz kolor',
          h('input', { type: 'color', value: w.bg.tint || w.accent, onInput: (e) => { w.bg.tint = e.target.value; saveWs(); } })),
        h('button', { class: 'icon-btn', 'data-tip': 'Przywróć akcent', onClick: () => { w.bg.tint = ''; saveWs(); repaint(); } }, icon('rotate', 15))), { keywords: 'tint' }),
      row('Styl siatki', null, seg([{ value: 'none', label: 'Brak' }, { value: 'lines', label: 'Linie' }, { value: 'dots', label: 'Kropki' }, { value: 'crosses', label: 'Krzyżyki' }], w.bg.grid, (v) => { w.bg.grid = v; saveWs(); }), { keywords: 'grid' }),
      row('Przezroczystość folderów', 'Więcej tła widać przez kolumny i kafelki', slider(w.bg.folderAlpha, 0, 90, (v) => { w.bg.folderAlpha = v; saveWs(); })),
      row('Rozmycie obrazka', 'Tylko dla własnego obrazka', slider(w.bg.blur || 0, 0, 30, (v) => { w.bg.blur = v; saveWs(); }, { fmt: (v) => v + ' px' })),
      row('Paralaksa', 'Tło lekko podąża za kursorem', toggle(w.bg.parallax, (v) => { w.bg.parallax = v; saveWs(); })),
    ]),
    group('Motywy specjalne', 'Najedź na motyw, aby go podejrzeć. Kliknij, aby go zastosować i zapamiętać poprzedni wygląd.', [
      h('div', { class: 'set-row stack', 'data-search': 'motywy specjalne ' + specials.map(t => t.name.toLowerCase()).join(' ') }, specialGrid),
      w.special ? row('Aktywny: ' + (SPECIAL_THEMES.find((t) => t.id === w.special)?.name || ''), 'Możesz dalej zmieniać jego ustawienia', h('button', { class: 'btn sm', onClick: () => { clearSpecial(); repaint(); } }, icon('rotate', 14), 'Wróć do poprzedniego wyglądu')) : null,
    ]),
    group('Efekt animowany', 'Działa za zakładkami i nie przeszkadza w klikaniu. Wyłącza się sam, gdy system prosi o ograniczenie ruchu.', [
      h('div', { class: 'set-row stack', 'data-search': 'efekt animowany ' + fxChips.textContent.toLowerCase() }, fxChips),
      w.fx?.type && w.fx.type !== 'none' ? [
        row('Gęstość', 'Ile cząsteczek naraz', slider(w.fx.density ?? 50, 0, 100, (v) => { w.fx.density = v; saveWs(); })),
        row('Reaguje na kursor', 'Cząsteczki uciekają przed myszką', toggle(w.fx.mouse !== false, (v) => { w.fx.mouse = v; saveWs(); })),
      ] : null,
      S.global.animations === false ? h('p', { class: 'muted small' }, 'Animacje są wyłączone w Ustawienia → Ogólne, więc efekt jest wstrzymany.') : null,
    ]),
  ];
}

/* ---------------- Tablica i galeria ---------------- */

function board() {
  const w = ws();
  return [
    group('Tablica', null, [
      row('Wielkie litery w nazwach folderów', 'Dotyczy nagłówków folderów w kolumnach', toggle(S.global.folderCaps, v => { S.global.folderCaps = v; saveG(); })),
      row('Układ tablicy', 'Kolumny: zakładki i foldery luzem w dowolnej kolumnie, każda kolumna z własną nazwą i kolorem (menu ⋯ nad kolumną). Karty folderów: każdy folder to osobna karta.', seg([{ value: 'lanes', label: 'Kolumny', icon: 'columns' }, { value: 'cards', label: 'Karty folderów', icon: 'grid' }], w.board.style || 'lanes', (v) => { w.board.style = v; saveWs(); }, { wide: true }), { stack: true, keywords: 'lanes columns cards layout' }),
      row('Styl wierszy', 'Kompaktowy mieści więcej zakładek, rozszerzony daje im więcej miejsca', seg([{ value: 'compact', label: 'Kompaktowy' }, { value: 'standard', label: 'Standardowy' }, { value: 'extended', label: 'Rozszerzony' }], w.board.rowStyle, (v) => { w.board.rowStyle = v; saveWs(); })),
      row('Kolumny', 'Ile kolumn folderów na tablicy', stepper(w.board.cols, 1, 8, (v) => { if (!setBoardCols(w, v)) return false; saveWs(); })),
      row('Na mniejszym ekranie', 'Zachowaj kolumny: układ zostaje taki sam jak na dużym ekranie – kolumny się zwężają, a gdy brakuje miejsca, przewiniesz je w bok. Zawijaj: kolumny, które się nie mieszczą, przechodzą do kolejnego rzędu.',
        seg([{ value: 'keep', label: 'Zachowaj kolumny' }, { value: 'wrap', label: 'Zawijaj' }], S.global.narrowLanes || 'keep', (v) => { S.global.narrowLanes = v; saveG(); }, { wide: true }), { stack: true, keywords: 'mały ekran laptop szerokość zawijanie responsive' }),
      row('Szerokość', null, seg([{ value: 'narrow', label: 'Wąska' }, { value: 'medium', label: 'Średnia' }, { value: 'wide', label: 'Szeroka' }], w.board.width, (v) => { w.board.width = v; saveWs(); })),
      row('Podpisy', 'Domena strony albo liczba elementów folderu pod tytułem', toggle(w.board.captions, (v) => { w.board.captions = v; saveWs(); })),
      row('Zegar i data', null, toggle(w.board.clock, (v) => { w.board.clock = v; saveWs(); })),
      row('Auto-ułożenie kolumn', 'Rozkłada wszystkie foldery na kolumny według kolejności zakładek', h('button', { class: 'btn', onClick: autoArrange }, icon('columns', 15), 'Ułóż')),
    ]),
    group('Wyśrodkowany', null, [
      row('Szerokość', null, seg([{ value: 'auto', label: 'Auto' }, { value: 'narrow', label: 'Wąska' }, { value: 'medium', label: 'Średnia' }, { value: 'wide', label: 'Szeroka' }], w.centered.width, (v) => { w.centered.width = v; saveWs(); })),
      row('Kafelki w rzędzie', null, seg([0, 2, 3, 4, 5, 6, 8].map((n) => ({ value: n, label: n ? String(n) : 'Auto' })), w.centered.perRow, (v) => { w.centered.perRow = v; saveWs(); }, { wide: true }), { stack: true }),
      row('Podpisy', null, toggle(w.centered.captions, (v) => { w.centered.captions = v; saveWs(); })),
      row('Zegar i data', null, toggle(w.centered.clock, (v) => { w.centered.clock = v; saveWs(); })),
    ]),
    group('Galeria', null, [
      row('Układ', null, seg([{ value: 'grid', label: 'Siatka', icon: 'grid' }, { value: 'list', label: 'Lista', icon: 'list' }], w.gallery.layout, (v) => { w.gallery.layout = v; saveWs(); })),
      row('Kolumny siatki', null, stepper(w.gallery.colsGrid, 1, 10, (v) => { w.gallery.colsGrid = v; saveWs(); })),
      row('Kolumny listy', 'Siatka i lista mają osobne liczby', stepper(w.gallery.colsList, 1, 6, (v) => { w.gallery.colsList = v; saveWs(); })),
      row('Podpisy', 'Nazwa strony pod tytułem', toggle(w.gallery.captions, (v) => { w.gallery.captions = v; saveWs(); })),
      row('Zegar i data', null, toggle(w.gallery.clock, (v) => { w.gallery.clock = v; saveWs(); })),
    ]),
  ];
}

/* ---------------- Zawartość ---------------- */

function content(repaint) {
  const w = ws();
  const root = bm.get(w.rootId);
  const hiddenIds = Object.entries(S.meta).filter(([id, m]) => m.hidden && bm.get(id)).map(([id]) => id);
  const hiddenList = hiddenIds.map((id) => {
    const n = bm.get(id);
    const path = bm.pathTo(n.parentId).slice(1).map((x) => bm.folderTitle(x)).join(' › ');
    return h('div', { class: 'trash-row' },
      n.url ? nodeIcon(n, 16) : icon('folder', 16),
      h('div', { class: 'grow' }, h('div', { class: 'label' }, bm.folderTitle(n) || n.url), h('div', { class: 'caption' }, path || (n.url ? domain(n.url) : ''))),
      h('button', { class: 'btn sm', onClick: () => { setHidden([id], false); repaint(); } }, icon('eye', 14), 'Pokaż'));
  });
  return [
    group('Zakładki', null, [
      row('Foldery na tablicy', 'Jeden folder albo kilka – wtedy każdy jest osobną sekcją z nagłówkiem. Nic nie jest przenoszone.', h('button', { class: 'btn', onClick: async () => { await pickRoot(); } }, icon('folder', 15), root ? bm.folderTitle(root) : '?'), { keywords: 'main folder root' }),
    ]),
    group('Dodatkowe foldery', 'Pokaż lub ukryj je na tablicy i w galerii', [
      row('Ulubione', 'Zakładki oznaczone gwiazdką (pojawia się, gdy jest choć jedna)', toggle(w.content.favorites, (v) => { w.content.favorites = v; saveWs(); })),
      row('Ostatnio dodane', 'Folder z zakładkami zapisanymi ostatnio', toggle(w.content.recent, (v) => { w.content.recent = v; saveWs(); })),
      row('Najczęściej odwiedzane', 'Strony, które otwierasz z Tablicy najczęściej', toggle(w.content.mostVisited, (v) => { w.content.mostVisited = v; saveWs(); })),
      row('Puste foldery', 'Zostaw na tablicy foldery bez zawartości', toggle(w.content.empty, (v) => { w.content.empty = v; saveWs(); })),
    ]),
    group('Ukryte elementy', 'Schowane z tablicy klawiszem H albo przyciskiem „Ukryj” – nadal są w zakładkach przeglądarki i w palecie (Ctrl/⌘+K)', [
      row('Pokazuj ukryte', 'Wyświetlaj je przyciemnione, z ikoną oka', toggle(S.global.showHidden, (v) => { S.global.showHidden = v; saveG(); })),
      ...(hiddenList.length ? hiddenList : [row('Nic nie jest ukryte', null, null)]),
      hiddenList.length > 1 ? h('div', { class: 'set-row' }, h('button', { class: 'btn sm', onClick: () => { setHidden(hiddenIds, false); repaint(); } }, icon('eye', 14), 'Pokaż wszystkie')) : null,
    ]),
  ];
}

/* ---------------- Przestrzenie robocze ---------------- */

function workspaces(repaint) {
  const g = S.global;
  const list = S.workspaces.map((w2, i) => h('div', { class: ['ws-row', w2.id === ws().id && g.workspacesOn && 'active'] },
    h('button', { class: 'icon-btn boxed emoji-lg', 'data-tip': 'Ikona', onClick: () => iconPicker({ current: w2.icon, onPick: (v) => { w2.icon = v && !v.startsWith('data:') ? v : '•'; saveWs(); repaint(); } }) }, w2.icon || '•'),
    h('input', { class: 'input grow', value: w2.name, onChange: (e) => { w2.name = e.target.value.trim() || w2.name; saveWs(); } }),
    h('button', { class: 'btn sm', 'data-tip': 'Folder główny tej przestrzeni', onClick: async () => { const ids = await rootPicker({ current: w2.rootId === bm.ALL ? (w2.groups || []) : [w2.rootId], title: 'Foldery na tablicy: ' + w2.name }); if (ids) { setRoots(w2, ids); delete ui.folder[w2.id]; saveWs(); repaint(); } } }, icon('folder', 14), bm.get(w2.rootId) ? bm.folderTitle(bm.get(w2.rootId)) : '?'),
    h('button', { class: 'icon-btn sm', disabled: i === 0, 'data-tip': 'Wyżej', onClick: () => { S.workspaces.splice(i - 1, 0, S.workspaces.splice(i, 1)[0]); saveWs(); repaint(); } }, icon('arrowUp', 14)),
    h('button', { class: 'icon-btn sm', 'data-tip': 'Duplikuj', onClick: () => { const c = makeWs({ ...clone(w2), id: undefined, name: w2.name + ' (kopia)' }); S.workspaces.splice(i + 1, 0, c); saveWs(); repaint(); } }, icon('copy', 14)),
    h('button', { class: 'icon-btn sm', disabled: S.workspaces.length < 2, 'data-tip': 'Usuń', onClick: async () => {
      if (!(await confirmDialog({ title: 'Usunąć przestrzeń?', message: `„${w2.name}” zniknie razem ze swoimi widżetami i ustawieniami. Zakładki zostają.`, ok: 'Usuń', danger: true }))) return;
      S.workspaces = S.workspaces.filter((x) => x.id !== w2.id);
      if (g.activeWs === w2.id) g.activeWs = S.workspaces[0].id;
      commit(['workspaces', 'global']);
      repaint();
    } }, icon('trash', 14))));
  return [
    group(null, null, [
      row('Przestrzenie robocze', 'Osobne układy, np. Praca i Hobby, każdy z własnym motywem, kolumnami i notatkami. Wybierz, gdzie ma być przełącznik.', seg([{ value: 'off', label: 'Wyłączone' }, { value: 'toolbar', label: 'W pasku' }, { value: 'header', label: 'W nagłówku' }], g.wsPlace, (v) => { setPlace('ws', v); repaint(); }, { wide: true }), { stack: true, keywords: 'workspaces' }),
    ]),
    g.workspacesOn ? group('Twoje przestrzenie', 'Przełączaj je w nagłówku albo skrótem Alt+1…9. Przeciągnij zakładkę na przestrzeń w nagłówku, żeby ją tam przenieść.', [
      ...list,
      h('div', { class: 'set-row' }, h('button', { class: 'btn', onClick: async () => {
        const v = await formDialog({ title: 'Nowa przestrzeń', fields: [{ name: 'name', label: 'Nazwa', placeholder: 'np. Praca', autofocus: true }], ok: 'Dalej', validate: (x) => (!x.name.trim() ? 'Podaj nazwę.' : null) });
        if (!v) return;
        const roots = await rootPicker({ title: `Foldery dla „${v.name}”`, ok: 'Wybierz' });
        if (!roots) return;
        const cur = ws();
        const n = makeWs({ name: v.name.trim(), icon: '💼', rootId: roots.length > 1 ? bm.ALL : roots[0], groups: roots.length > 1 ? roots : null, theme: cur.theme, accent: cur.accent, bg: clone(cur.bg) });
        S.workspaces.push(n);
        g.activeWs = n.id;
        commit(['workspaces', 'global']);
        repaint();
      } }, icon('plus', 15), 'Nowa przestrzeń')),
    ]) : null,
  ];
}

/* ---------------- Pasek ---------------- */

function toolbar() {
  const g = S.global;
  return [
    group('Pasek narzędzi', 'Przypomnienia, sesje, kosz i ustawienia w jednym pasku', [
      row('Położenie', 'Po zamknięciu panelu pasek spod widżetów staje się pływający.', seg([{ value: 'off', label: 'Wyłączony', icon: 'eyeOff' }, { value: 'top', label: 'U góry', icon: 'panelTop' }, { value: 'bottom', label: 'Na dole', icon: 'panelBottom' }, { value: 'floating', label: 'Pływający', icon: 'pip' }, { value: 'dock', label: 'Pod widżetami', icon: 'panelRight' }], g.toolbar, (v) => { g.toolbar = v; saveG(); }, { wide: true }), { stack: true }),
      row('Automatycznie ukrywaj pasek', 'Najedź na krawędź paska lub przejdź do niego klawiszem Tab.', toggle(g.toolbarAutoHide, v => { g.toolbarAutoHide = v; saveG(); })),
    ]),
    group('Ikony w nagłówku', 'Wyłączone ikony znajdziesz w menu „Więcej narzędzi”. W wąskim oknie część ikon trafia tam automatycznie.',
      Object.entries(HEADER_TOOLS).map(([id, label]) => row(label, null, toggle(!g.headerHidden.includes(id), visible => {
        g.headerHidden = g.headerHidden.filter(key => key !== id);
        if (!visible) g.headerHidden.push(id);
        saveG();
      }), { keywords: 'ikony nagłówek' }))),
    group(null, null, [
      row('Przestrzenie robocze', 'Przełącznik przestrzeni: w małym pasku albo w nagłówku', placeSeg('ws'), { stack: true, keywords: 'workspaces switcher' }),
      row('Przypięte linki', 'Najważniejsze zakładki: jako ikony w małym pasku albo jako pasek pod nagłówkiem', placeSeg('pin'), { stack: true, keywords: 'pinned' }),
      g.toolbar === 'off' && (g.wsPlace === 'toolbar' || g.pinPlace === 'toolbar') ? h('p', { class: 'muted small' }, 'Mały pasek jest wyłączony – elementy ustawione „w pasku” pokazuję w nagłówku.') : null,
    ]),
  ];
}

/* ---------------- Ogólne ---------------- */

function general(repaint) {
  const g = S.global;
  const shortcut = h('kbd', { class: 'kbd-lg' }, '…');
  boardShortcut().then((s) => { shortcut.textContent = s || 'nie ustawiono'; });
  return [
    group('Nowa karta i skrót', null, [
      row('Strona nowej karty', canUseBrowserNewTab()
        ? 'Zwykła karta Chrome przy każdej nowej karcie, a Tablica pod ikoną rozszerzenia albo skrótem klawiszowym'
        : isBrave() ? 'Brave nie pozwala wrócić do swojej nowej karty, gdy rozszerzenie ją przejęło – Tablica otwiera się zawsze. Skrót poniżej działa z każdej strony.'
          : 'Wybór zwykłej nowej karty działa tylko w Google Chrome. Skrót poniżej działa z każdej strony.',
      seg([{ value: 'tablica', label: 'Tablica' }, { value: 'browser', label: 'Zwykła karta' }], canUseBrowserNewTab() ? g.newTabPage || 'tablica' : 'tablica',
        (v) => { if (!canUseBrowserNewTab()) { toast('Ta przeglądarka nie pozwala na zwykłą nową kartę.'); repaint(); return; } g.newTabPage = v; saveG(); toast(v === 'browser' ? 'Od następnej nowej karty – Tablicę otworzysz ikoną albo skrótem' : 'Nowa karta to znowu Tablica', { icon: 'check' }); }),
      { keywords: 'new tab nowa karta domyślna chrome' }),
      row('Skrót „Otwórz Tablicę”', 'Otwiera Tablicę z dowolnej strony. Zmienisz go w ustawieniach skrótów rozszerzeń.',
        h('div', { class: 'row-gap' }, shortcut, h('button', { class: 'btn sm', onClick: () => openShortcutSettings() }, icon('keyboard', 14), 'Zmień')),
        { keywords: 'shortcut skrót klawisz' }),
    ]),
    group('Zachowanie', null, [
      row('Otwieraj zakładki w nowej karcie', 'Zamiast zastępować tę kartę', toggle(g.newTab, (v) => { g.newTab = v; saveG(); })),
      row('Grupuj otwierane karty', '„Otwórz wszystkie” wkłada karty do jednej grupy', toggle(g.groupTabs, async (v) => {
        if (v && !(await chrome.permissions.contains({ permissions: ['tabGroups'] }))) {
          const ok = await chrome.permissions.request({ permissions: ['tabGroups'] }).catch(() => false);
          if (!ok) { toast('Bez uprawnienia „Grupy kart” to nie zadziała.'); repaint(); return; }
        }
        g.groupTabs = v; saveG();
      }), { keywords: 'tab groups' }),
      row('Zegar 24-godzinny', null, toggle(g.clock24, (v) => { g.clock24 = v; saveG(); })),
      row('Powitanie nad zegarem', '„Dzień dobry”, „Dobry wieczór”… zależnie od pory dnia', toggle(g.greeting, (v) => { g.greeting = v; saveG(); repaint(); }), { keywords: 'greeting zegar' }),
      g.greeting ? row('Twoje imię', 'Opcjonalnie – pojawi się w powitaniu', h('input', { class: 'input sm', value: g.userName || '', placeholder: 'np. Ania', maxlength: 30, onInput: (e) => { g.userName = e.target.value.trim(); saveG(); } }), { keywords: 'imię name' }) : null,
      row('Podpowiedzi', 'Nazwy i skróty po najechaniu na przycisk', toggle(g.tooltips, (v) => { g.tooltips = v; saveG(); }), { keywords: 'tooltips' }),
      row('Animacje', 'Ruch i przejścia w całym interfejsie', toggle(g.animations, (v) => { g.animations = v; saveG(); })),
    ]),
    group('Powiadomienia', null, [
      row('Powiadomienia systemowe', 'Przypomnienia i minutniki pojawiają się jako powiadomienia, nawet bez otwartej karty Tablicy', toggle(g.notifications, (v) => { g.notifications = v; saveG(); })),
      row('Dźwięk', 'Sygnał, gdy minutnik się skończy (przy otwartej karcie)', toggle(g.sound, (v) => { g.sound = v; saveG(); })),
    ]),
  ];
}

/* ---------------- Porządki ---------------- */

function folderSelect(value) {
  const sel = h('select', { class: 'input sm' }, bm.allFolders().map(({ node, depth }) => h('option', { value: node.id }, '  '.repeat(depth) + bm.folderTitle(node))));
  sel.value = value;
  return sel;
}

function tidy() {
  const g = S.global;
  const groupSel = folderSelect(ws().rootId);
  const sortSel = folderSelect(ws().rootId);
  const sortBy = h('select', { class: 'input sm' }, [['name', 'Nazwa A→Z'], ['site', 'Strona'], ['date', 'Data dodania']].map(([v, l]) => h('option', { value: v }, l)));
  return [
    group('Przy zapisywaniu', 'Dotyczy zakładek dodawanych przez Tablicę i zapisywanych kart', [
      row('Skracaj tytuły', 'Usuwa nazwę strony i licznik nieprzeczytanych z tytułów', toggle(g.tidy.saveShorten, (v) => { g.tidy.saveShorten = v; saveG(); })),
      row('Czyść linki', 'Usuwa parametry śledzące, np. utm_source', toggle(g.tidy.saveClean, (v) => { g.tidy.saveClean = v; saveG(); })),
    ]),
    group('Istniejące zakładki', 'Najpierw zobaczysz podgląd – nic nie zmieni się bez potwierdzenia', [
      row('Usuń duplikaty', 'Zostawia jedną kopię każdej zakładki zapisanej kilka razy', h('button', { class: 'btn', onClick: () => tidyDuplicates() }, 'Znajdź')),
      row('Wyczyść linki', 'Usuwa parametry śledzące, np. utm_source', h('button', { class: 'btn', onClick: tidyCleanLinks }, 'Znajdź')),
      row('Skróć tytuły', 'Usuwa nazwę strony i licznik nieprzeczytanych', h('button', { class: 'btn', onClick: tidyShortenTitles }, 'Znajdź')),
      row('Usuń puste foldery', 'Foldery bez zakładek trafiają do kosza', h('button', { class: 'btn', onClick: tidyEmptyFolders }, 'Znajdź')),
      row('Grupuj według strony', 'Zbiera zakładki z jednej strony do osobnego folderu', h('div', { class: 'row-gap' }, groupSel, h('button', { class: 'btn', onClick: () => tidyGroupBySite(groupSel.value) }, 'Grupuj'))),
      row('Sortuj folder', 'Układa zakładki według nazwy, strony albo daty – także w przeglądarce', h('div', { class: 'row-gap' }, sortSel, sortBy, h('button', { class: 'btn', onClick: () => sortFolder(sortSel.value, sortBy.value) }, 'Sortuj'))),
    ]),
  ];
}

/* ---------------- Kosz ---------------- */

function trash(repaint) {
  const g = S.global;
  const kindLabel = { bookmark: 'Zakładka', folder: 'Folder', widget: 'Widżet' };
  const items = S.trash.map((e) => h('div', { class: 'trash-row' },
    e.kind === 'bookmark' && e.node?.url ? h('img', { class: 'fav', src: chrome.runtime.getURL('/_favicon/') + '?pageUrl=' + encodeURIComponent(e.node.url) + '&size=32', width: 16, height: 16 }) : icon(e.kind === 'folder' ? 'folder' : e.kind === 'widget' ? 'note' : 'bookmark', 16),
    h('div', { class: 'grow' },
      h('div', { class: 'label' }, e.title || '(bez nazwy)'),
      h('div', { class: 'caption' }, `${kindLabel[e.kind] || e.kind}${e.kind === 'folder' ? ' · ' + nItems(e.count || 0) : ''} · usunięto ${relTime(e.at)}`)),
    h('button', { class: 'btn sm', onClick: async () => { await bm.restoreEntry(e, restoreWidget); toast('Przywrócono', { icon: 'check' }); repaint(); } }, icon('rotate', 14), 'Przywróć'),
    h('button', { class: 'icon-btn sm', 'data-tip': 'Usuń na zawsze', onClick: async () => { if (await confirmDialog({ title: 'Usunąć na zawsze?', message: `„${e.title}” zniknie bez możliwości przywrócenia.`, ok: 'Usuń', danger: true })) { bm.purgeEntry(e.id); repaint(); } } }, icon('x', 14))));
  return [
    group('Usunięte elementy', `Trzymane przez ${g.trash.days} dni, maksymalnie ${g.trash.max}`,
      items.length ? items : [emptyArt('trash', 'Kosz jest pusty', 'Usunięte zakładki, foldery i notatki pojawią się tutaj.', null, { small: true })]),
    S.trash.length ? h('div', { class: 'row-gap end' }, h('button', { class: 'btn danger', onClick: async () => { if (await confirmDialog({ title: 'Opróżnić kosz?', message: `${S.trash.length} elementów zniknie na zawsze.`, ok: 'Opróżnij', danger: true })) { S.trash = []; commit('trash'); repaint(); } } }, icon('trash', 15), 'Opróżnij kosz')) : null,
    group('Ustawienia kosza', null, [
      row('Ile dni trzymać', null, stepper(g.trash.days, 1, 90, (v) => { g.trash.days = v; bm.enforceTrashLimits(); commit(['global', 'trash']); })),
      row('Maksymalnie elementów', null, stepper(g.trash.max, 5, 500, (v) => { g.trash.max = v; bm.enforceTrashLimits(); commit(['global', 'trash']); })),
    ]),
  ];
}

/* ---------------- Kopia zapasowa ---------------- */

function backup(repaint) {
  const g = S.global;
  const status = h('div', { class: 'backup-status' });
  const last = Math.max(g.backup.lastExport || 0, g.backup.lastMirror || 0);
  status.append(
    h('span', { class: 'backup-ico' }, icon('archive', 20)),
    h('div', { class: 'grow' },
      h('strong', null, last ? 'Ostatnia kopia ' + relTime(last) : 'Jeszcze bez kopii'),
      h('div', { class: 'caption' }, g.backup.mirror ? 'Kopie trafiają też do wybranego folderu' : 'Tylko w tej przeglądarce – nie wybrano folderu kopii')),
    h('button', { class: 'btn primary', onClick: exportBackup }, icon('download', 15), 'Eksportuj kopię'));

  const snapsBox = h('div');
  listSnapshots().then((snaps) => {
    snapsBox.replaceChildren(...(snaps.length
      ? snaps.map((s) => row(fmtDateTime(s.at), relTime(s.at), h('button', { class: 'btn sm', onClick: () => restoreSnapshot(s) }, icon('rotate', 14), 'Przywróć')))
      : [row('Brak zrzutów', 'Pierwszy pojawi się automatycznie w ciągu kilku godzin', null)]));
  });

  const mirrorRow = h('div');
  mirrorHandle().then((dir) => {
    mirrorRow.replaceChildren(
      row('Folder kopii', dir ? `Wybrany: ${dir.name}. Kopia zapisuje się sama raz dziennie po otwarciu nowej karty.` : 'Lustrzane kopie w folderze na dysku (np. w Dropboxie lub iCloud)',
        h('div', { class: 'row-gap' },
          dir ? h('button', { class: 'btn sm', onClick: () => writeMirror(true).then(repaint) }, 'Zapisz teraz') : null,
          h('button', { class: 'btn sm', onClick: () => chooseMirrorFolder().then(repaint) }, icon('folder', 14), dir ? 'Zmień' : 'Wybierz folder'),
          dir ? h('button', { class: 'icon-btn sm', 'data-tip': 'Zapomnij folder', onClick: () => forgetMirrorFolder().then(repaint) }, icon('x', 14)) : null)));
  });

  const steps = h('details', { class: 'steps' },
    h('summary', null, 'Pokaż kroki'),
    h('ol', null,
      h('li', null, 'Na starym komputerze: „Kod przenosin” → „Utwórz kod” (najlepiej z hasłem) → „Kopiuj kod”.'),
      h('li', null, 'Przenieś kod dowolnie: mailem, notatką, komunikatorem.'),
      h('li', null, 'Na nowym zainstaluj Tablicę, otwórz Ustawienia → Kopia zapasowa → „Wklej kod” i wybierz „Dołącz do moich zakładek”.')));

  return [
    status,
    group('Kod przenosin', 'Wszystko w jednym tekście do skopiowania – zakładki, układ, motywy, notatki, tagi, przypomnienia. Bez serwera i bez kont.', [
      row('Utwórz kod', 'Na tym komputerze: skopiuj kod (opcjonalnie z hasłem)', h('button', { class: 'btn primary', onClick: createCodeDialog }, icon('copy', 15), 'Utwórz kod'), { keywords: 'kod przenosin transfer sync synchronizacja drugi komputer' }),
      row('Wklej kod', 'Na drugim komputerze: wczytaj kod z pierwszego', h('button', { class: 'btn', onClick: pasteCodeDialog }, icon('download', 15), 'Wklej kod'), { keywords: 'kod przenosin import' }),
    ]),
    h('p', { class: 'muted small' }, 'Kopia obejmuje wszystko poza samymi zakładkami: ustawienia, przestrzenie, widżety, notatki, tagi, komentarze, ikony, przypomnienia, sesje i kosz. Zakładki zapisuje osobno przycisk „Eksportuj zakładki”.'),
    group('Automatyczne zrzuty', 'Trzymane w przeglądarce (7 ostatnich)', [
      row('Zrzut raz dziennie', 'Zrzuty znikną, jeśli profil przeglądarki zostanie zresetowany. Eksportuj plik, żeby mieć kopię.', toggle(g.backup.daily, (v) => { g.backup.daily = v; saveG(); })),
      row('Zrób zrzut teraz', null, h('button', { class: 'btn sm', onClick: () => takeSnapshot().then(repaint) }, 'Zrób zrzut')),
      snapsBox,
    ]),
    group('Plik kopii', 'Do przenoszenia między przeglądarkami albo trzymania offline', [
      row('Zapisz do pliku', 'Zapisuje dane w pliku na dysku', h('button', { class: 'btn', onClick: exportBackup }, icon('upload', 15), 'Eksportuj')),
      row('Przywróć z pliku', 'Zastępuje obecne dane po potwierdzeniu', h('button', { class: 'btn', onClick: importBackup }, icon('download', 15), 'Importuj')),
      row('Eksportuj zakładki', 'Plik HTML, który przyjmie każda przeglądarka', h('button', { class: 'btn', onClick: exportBookmarksHtml }, icon('bookmark', 15), 'Eksportuj zakładki')),
      mirrorRow,
    ]),
    group(null, null, [row('Przenosiny na nowy komputer?', 'Trzy kroki, żeby zabrać wszystko ze sobą', steps)]),
  ];
}

/* ---------------- Uprawnienia ---------------- */

function permissions(repaint) {
  const box = h('div');
  const perm = (name) => chrome.permissions.contains({ permissions: [name] }).catch(() => false);
  Promise.all([perm('tabs'), perm('tabGroups')]).then(([tabs, groups]) => {
    const flip = (name) => async (v) => {
      try {
        const ok = v ? await chrome.permissions.request({ permissions: [name] }) : await chrome.permissions.remove({ permissions: [name] });
        if (!ok) toast('Uprawnienie nie zostało zmienione.');
        if (name === 'tabGroups' && !v) { S.global.groupTabs = false; saveG(); }
      } catch (e) {
        toast('Błąd: ' + e.message);
      }
      repaint();
    };
    box.replaceChildren(group(null, null, [
      row('Zakładki', 'Czytanie i edycja zakładek przeglądarki – bez tego Tablica nie działa', toggle(true, () => {}, { disabled: true })),
      row('Karty', 'Zapisywanie otwartych kart (sesje) i oznaczanie zakładek, które są otwarte', toggle(tabs, flip('tabs'))),
      row('Grupy kart', '„Otwórz wszystkie” wkłada karty do jednej grupy', toggle(groups, flip('tabGroups'))),
      row('Powiadomienia i alarmy', 'Przypomnienia i minutniki działające w tle', toggle(true, () => {}, { disabled: true })),
    ]),
    h('p', { class: 'muted small' }, 'Tablica nie wysyła nigdzie żadnych danych – nie ma serwera ani konta. Wszystko zostaje w Twojej przeglądarce. Jedyne połączenie to sprawdzanie aktualizacji na GitHubie (Ustawienia → Aktualizacje), które tylko pobiera informację o nowej wersji.'));
  });
  return box;
}

/* ---------------- Skróty i pomoc ---------------- */

export const SHORTCUTS = [
  ['Alt + Shift + K', 'Otwórz Tablicę z dowolnej strony (do zmiany w ustawieniach skrótów rozszerzeń)'],
  ['Ctrl/⌘ + K', 'Paleta poleceń – szukaj wszędzie: zakładki, foldery, akcje, ustawienia'],
  ['F lub /', 'Szukaj na tablicy'],
  ['Enter (w wyszukiwarce)', 'Otwórz pierwszy wynik; bez wyników – szukaj w sieci'],
  ['Ctrl/⌘ + Enter', 'Otwórz pierwszy wynik w tle'],
  ['Esc', 'Zamknij okno / wyczyść wyszukiwanie / zakończ zaznaczanie'],
  ['Ctrl/⌘ + V', 'Wklej link (lub kilka) jako nowe zakładki'],
  ['Ctrl/⌘ + Z', 'Cofnij ostatnie usunięcie lub przeniesienie'],
  ['Strzałki', 'Poruszanie się po zakładkach; Enter otwiera'],
  ['E', 'Edytuj zaznaczony element'],
  ['H', 'Ukryj element z tablicy (lista ukrytych: Ustawienia → Zawartość)'],
  ['Alt + strzałki', 'Przesuń element: w górę/dół folderu albo do sąsiedniej kolumny'],
  ['M lub klawisz menu', 'Menu zaznaczonego elementu (strzałki + Enter)'],
  ['N', 'Nowa zakładka'],
  ['S', 'Tryb zaznaczania wielu'],
  ['Del / Backspace', 'Usuń element pod kursorem albo zaznaczone'],
  ['V', 'Przełącz widok (tablica → wyśrodkowany → galeria)'],
  ['B', 'Pokaż/ukryj panel boczny'],
  ['P', 'Tryb prywatny (rozmyte tytuły)'],
  ['Alt + 1…9', 'Przełącz przestrzeń roboczą'],
  [',', 'Ustawienia'],
  ['?', 'Ta lista'],
  ['Ctrl/⌘ + klik', 'Otwórz w tle'],
  ['Shift + klik', 'Otwórz w nowym oknie'],
  ['Prawy klik', 'Menu elementu'],
  ['Dwuklik w nagłówek kolumny', 'Zwiń / rozwiń kolumnę'],
];

function shortcuts() {
  return group(null, null, SHORTCUTS.map(([k, d]) => row(d, null, h('span', { class: 'kbds' }, k.split(' lub ').map((x, i) => [i ? h('span', { class: 'muted' }, ' lub ') : null, h('kbd', null, x)])))));
}

function help() {
  const tips = [
    ['Paleta poleceń', 'Ctrl/⌘+K otwiera okno, w którym znajdziesz każdą zakładkę, folder, akcję i ustawienie. Shift+Enter pokazuje element na tablicy, Ctrl+Enter otwiera w tle, Tab – menu elementu. Wpisz „>”, żeby widzieć tylko polecenia.'],
    ['Wklejanie linków', 'Skopiuj adres i naciśnij Ctrl/⌘+V w dowolnym miejscu Tablicy – zakładka od razu trafi do bieżącego folderu.'],
    ['Przeciąganie', 'Przeciągaj zakładki między kolumnami, do folderów, na przestrzenie w nagłówku albo okruszki w galerii. Możesz też przeciągnąć link lub kartę z paska przeglądarki prosto na tablicę.'],
    ['Kolumny', 'Nagłówek kolumny łapiesz i przenosisz do innej kolumny. Menu ⋯ w nagłówku: nazwa, ikona, kolor, przesuwanie, dodawanie kolumn.'],
    ['Wiele naraz', 'Włącz zaznaczanie (S), zaznacz elementy i użyj paska na dole: przenieś, otaguj, zmień nazwy, skopiuj jako Markdown/HTML/CSV, usuń.'],
    ['Tagi', 'Dodawaj tagi z menu zakładki. Filtruj ikoną tagu w nagłówku albo wpisując #tag w wyszukiwarce.'],
    ['Kosz i cofanie', 'Usunięte rzeczy trafiają do kosza – a zaraz po usunięciu możesz kliknąć „Cofnij”.'],
    ['Przypomnienia', 'Menu zakładki → Przypomnij. Powiadomienie przyjdzie nawet przy zamkniętej karcie; można je odłożyć o 10 minut.'],
    ['Sesje', 'Zapisz otwarte karty jako sesję i otwórz je później jednym kliknięciem – albo zapisz je od razu jako folder zakładek.'],
    ['Synchronizacja', 'Tablica korzysta z prawdziwych zakładek przeglądarki, więc synchronizują się jak zwykle. Po odinstalowaniu zakładki zostają na miejscu.'],
  ];
  return group(null, null, tips.map(([t, d]) => row(t, d, null)));
}

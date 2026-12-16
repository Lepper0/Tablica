// Porządki: duplikaty, czyszczenie linków, skracanie tytułów, puste foldery, grupowanie, sortowanie.

import { emptyArt } from './art.js';
import { h } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import * as bm from '../lib/bm.js';
import { cleanUrl, shortenTitle, domain, plural } from '../lib/util.js';
import { modal, toast } from './kit.js';

export async function sortFolder(id, by = 'name', dir = 'asc') {
  const kids = await chrome.bookmarks.getChildren(id);
  const d = dir === 'desc' ? -1 : 1;
  const key = (n) => (by === 'site' ? domain(n.url || '') + ' ' + (n.title || '') : n.title || '');
  const sorted = [...kids].sort((a, b) => {
    if (!a.url !== !b.url) return a.url ? 1 : -1;
    if (by === 'date') return ((a.dateAdded || 0) - (b.dateAdded || 0)) * d;
    return key(a).localeCompare(key(b), 'pl', { sensitivity: 'base', numeric: true }) * d;
  });
  await bm.batch(async () => {
    for (let i = 0; i < sorted.length; i++) {
      const [cur] = await chrome.bookmarks.get(sorted[i].id);
      if (cur.index !== i) await chrome.bookmarks.move(sorted[i].id, { parentId: id, index: i });
    }
  });
  toast('Posortowano folder', { icon: 'check' });
}

/**
 * Okno z podglądem zmian. rows: [{id, title, detail, checked}]
 */
function previewDialog({ title, desc, rows, okLabel, apply, empty = 'Nic do zrobienia – wszystko w porządku 👌' }) {
  const state = new Map(rows.map((r) => [r.key || r.id, r.checked !== false]));
  const count = h('span', { class: 'muted' });
  const paintCount = () => (count.textContent = `Zaznaczono ${[...state.values()].filter(Boolean).length} z ${rows.length}`);
  const list = h('div', { class: 'preview-list' },
    rows.map((r) => {
      const k = r.key || r.id;
      const cb = h('input', { type: 'checkbox', checked: state.get(k) });
      cb.addEventListener('change', () => { state.set(k, cb.checked); paintCount(); });
      return h('label', { class: ['preview-row', r.indent && 'indent'] }, cb,
        r.icon || null,
        h('span', { class: 'preview-text' }, h('span', { class: 'label' }, r.title), r.detail ? h('span', { class: 'caption' }, r.detail) : null));
    }));
  paintCount();
  const m = modal({
    title,
    subtitle: desc,
    width: 620,
    body: rows.length ? list : emptyArt('clean', 'Wszystko lśni', empty),
    footer: rows.length
      ? [count, h('span', { style: { flex: 1 } }),
          h('button', { class: 'btn ghost', onClick: () => m.close() }, 'Anuluj'),
          h('button', { class: 'btn primary', onClick: async () => {
            const chosen = rows.filter((r) => state.get(r.key || r.id));
            m.close();
            await apply(chosen);
          } }, okLabel)]
      : [h('button', { class: 'btn', onClick: () => m.close() }, 'Zamknij')],
  });
}

const fav = (n) => h('img', { class: 'fav', src: chrome.runtime.getURL('/_favicon/') + '?pageUrl=' + encodeURIComponent(n.url) + '&size=32', width: 16, height: 16 });

export function tidyDuplicates(scopeId) {
  const scope = scopeId ? bm.get(scopeId) : bm.B.root;
  const groups = bm.findDuplicates(scope);
  const rows = [];
  for (const g of groups) {
    const sorted = [...g].sort((a, b) => (a.dateAdded || 0) - (b.dateAdded || 0));
    const keep = sorted[0];
    rows.push({ key: 'k' + keep.id, id: keep.id, title: '✔ ' + (keep.title || keep.url), detail: 'zostaje · ' + pathOf(keep), checked: false, keep: true, icon: fav(keep) });
    for (const d of sorted.slice(1)) rows.push({ id: d.id, title: d.title || d.url, detail: 'duplikat · ' + pathOf(d), indent: true, icon: fav(d) });
  }
  previewDialog({
    title: 'Usuń duplikaty',
    desc: `Znaleziono ${plural(groups.length, 'zdublowany adres', 'zdublowane adresy', 'zdublowanych adresów')}. Najstarsza kopia zostaje; zaznaczone trafią do kosza.`,
    rows,
    okLabel: 'Przenieś do kosza',
    apply: async (chosen) => {
      const ids = chosen.filter((r) => !r.keep).map((r) => r.id);
      await bm.trashNodes(ids);
      toast(`Usunięto ${ids.length} duplikatów (są w koszu)`, { icon: 'check' });
    },
  });
}

function pathOf(n) {
  return bm.pathTo(n.parentId).map((p) => bm.folderTitle(p)).join(' › ');
}

export function tidyCleanLinks() {
  const rows = bm.allBookmarks().filter((b) => cleanUrl(b.url) !== b.url)
    .map((b) => ({ id: b.id, title: b.title || b.url, detail: cleanUrl(b.url), icon: fav(b), to: cleanUrl(b.url) }));
  previewDialog({
    title: 'Wyczyść linki',
    desc: 'Usuwa parametry śledzące (utm_source, fbclid, gclid…). Strona pozostaje ta sama.',
    rows,
    okLabel: 'Wyczyść',
    apply: async (chosen) => {
      await bm.batch(async () => { for (const r of chosen) await bm.update(r.id, { url: r.to }); });
      toast(`Wyczyszczono ${chosen.length} linków`, { icon: 'check' });
    },
  });
}

export function tidyShortenTitles() {
  const rows = bm.allBookmarks().filter((b) => b.title && shortenTitle(b.title, b.url) !== b.title)
    .map((b) => ({ id: b.id, title: shortenTitle(b.title, b.url), detail: 'było: ' + b.title, icon: fav(b), to: shortenTitle(b.title, b.url) }));
  previewDialog({
    title: 'Skróć tytuły',
    desc: 'Usuwa nazwę strony i licznik nieprzeczytanych, np. „(504) Film – YouTube” → „Film”.',
    rows,
    okLabel: 'Skróć',
    apply: async (chosen) => {
      await bm.batch(async () => { for (const r of chosen) await bm.update(r.id, { title: r.to }); });
      toast(`Skrócono ${chosen.length} tytułów`, { icon: 'check' });
    },
  });
}

export function tidyEmptyFolders() {
  const rows = bm.findEmptyFolders().map((f) => ({ id: f.id, title: bm.folderTitle(f), detail: pathOf(f), icon: icon('folder', 16) }));
  previewDialog({
    title: 'Usuń puste foldery',
    desc: 'Foldery bez żadnej zakładki trafią do kosza.',
    rows,
    okLabel: 'Przenieś do kosza',
    apply: async (chosen) => {
      await bm.trashNodes(chosen.map((r) => r.id));
      toast(`Usunięto ${chosen.length} pustych folderów`, { icon: 'check' });
    },
  });
}

export function tidyGroupBySite(folderId, minCount = 2) {
  const folder = bm.get(folderId);
  if (!folder) return;
  const groups = new Map();
  for (const c of folder.children || []) {
    if (!c.url) continue;
    const d = domain(c.url);
    if (!d) continue;
    if (!groups.has(d)) groups.set(d, []);
    groups.get(d).push(c);
  }
  const rows = [...groups.entries()].filter(([, l]) => l.length >= minCount)
    .map(([d, l]) => ({ key: d, id: d, title: d, detail: plural(l.length, 'zakładka', 'zakładki', 'zakładek'), list: l, icon: fav(l[0]) }));
  previewDialog({
    title: 'Grupuj według strony',
    desc: `W folderze „${bm.folderTitle(folder)}” zakładki z tej samej strony trafią do osobnych folderów.`,
    rows,
    okLabel: 'Grupuj',
    empty: 'Brak stron z co najmniej dwiema zakładkami w tym folderze.',
    apply: async (chosen) => {
      await bm.batch(async () => {
        for (const r of chosen) {
          const existing = (folder.children || []).find((c) => !c.url && c.title === r.title);
          const target = existing || (await chrome.bookmarks.create({ parentId: folderId, title: r.title }));
          for (const b of r.list) await chrome.bookmarks.move(b.id, { parentId: target.id });
        }
      });
      toast(`Utworzono ${chosen.length} folderów`, { icon: 'check' });
    },
  });
}

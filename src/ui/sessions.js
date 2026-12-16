// Sesje kart: zapisywanie i ponowne otwieranie zestawów kart.

import { emptyArt } from './art.js';
import { h } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { S, commit } from '../lib/store.js';
import * as bm from '../lib/bm.js';
import { uid, favicon, fmtDateTime, relTime, nTabs, cleanUrl, shortenTitle } from '../lib/util.js';
import { modal, toast, confirmDialog, formDialog } from './kit.js';
import { folderPicker } from './dialogs.js';

const SKIP = /^(chrome|brave|edge|about|chrome-extension|devtools):/i;

export async function ensurePermission(perm, why) {
  if (!chrome.permissions) return false;
  if (await chrome.permissions.contains({ permissions: [perm] })) return true;
  const ok = await confirmDialog({
    title: 'Potrzebne uprawnienie',
    message: why,
    ok: 'Zezwól',
  });
  if (!ok) return false;
  try {
    return await chrome.permissions.request({ permissions: [perm] });
  } catch {
    return false;
  }
}

async function readTabs(allWindows) {
  const wins = await chrome.windows.getAll({ populate: true, windowTypes: ['normal'] });
  const current = await chrome.windows.getCurrent();
  const pick = allWindows ? wins : wins.filter((w) => w.id === current.id);
  return pick.map((w) => w.tabs
    .filter((t) => t.url && !SKIP.test(t.url))
    .map((t) => ({ title: t.title, url: t.url, pinned: !!t.pinned })))
    .filter((tabs) => tabs.length);
}

function tidyTab(t) {
  let { title, url } = t;
  if (S.global.tidy.saveClean) url = cleanUrl(url);
  if (S.global.tidy.saveShorten) title = shortenTitle(title, url);
  return { ...t, title, url };
}

export async function saveCurrentTabs({ asFolder = false, allWindows = false } = {}) {
  if (!(await ensurePermission('tabs', 'Żeby zapisać otwarte karty, Tablica musi widzieć ich adresy i tytuły. Uprawnienie „Karty” możesz wyłączyć w Ustawieniach → Uprawnienia.'))) return;
  const windows = (await readTabs(allWindows)).map((ws) => ws.map(tidyTab));
  const count = windows.flat().length;
  if (!count) return toast('Brak kart do zapisania.');
  const defName = 'Sesja ' + new Date().toLocaleString('pl-PL', { dateStyle: 'short', timeStyle: 'short' });
  if (asFolder) {
    const parent = await folderPicker({ title: `Zapisz ${nTabs(count)} do folderu`, ok: 'Zapisz tutaj' });
    if (!parent) return;
    const v = await formDialog({ title: 'Nazwa nowego folderu', fields: [{ name: 'name', label: 'Nazwa', value: defName, autofocus: true }], ok: 'Zapisz' });
    if (!v) return;
    await bm.batch(async () => {
      const f = await bm.createFolder(parent, v.name.trim() || defName);
      for (const t of windows.flat()) await chrome.bookmarks.create({ parentId: f.id, title: t.title, url: t.url });
    });
    toast(`Zapisano ${nTabs(count)} jako zakładki`, { icon: 'check' });
    return;
  }
  const v = await formDialog({ title: 'Zapisz sesję', subtitle: nTabs(count), fields: [{ name: 'name', label: 'Nazwa', value: defName, autofocus: true }], ok: 'Zapisz' });
  if (!v) return;
  S.sessions.unshift({ id: uid(), name: v.name.trim() || defName, created: Date.now(), windows });
  commit('sessions');
  toast('Zapisano sesję', { icon: 'check' });
}

async function openSession(s, { here = false } = {}) {
  for (const [i, tabs] of s.windows.entries()) {
    if (here && i === 0) {
      for (const t of tabs) await chrome.tabs.create({ url: t.url, active: false, pinned: t.pinned });
    } else {
      const win = await chrome.windows.create({ url: tabs.map((t) => t.url) });
      // przypięte karty
      if (win?.tabs) tabs.forEach((t, j) => t.pinned && win.tabs[j] && chrome.tabs.update(win.tabs[j].id, { pinned: true }));
    }
  }
}

export function openSessions() {
  const body = h('div', { class: 'sessions' });
  const open = new Set();
  function paint() {
    body.replaceChildren(
      h('div', { class: 'row-gap' },
        h('button', { class: 'btn primary', onClick: async () => { await saveCurrentTabs(); paint(); } }, icon('download', 15), 'Zapisz to okno'),
        h('button', { class: 'btn', onClick: async () => { await saveCurrentTabs({ allWindows: true }); paint(); } }, icon('layers', 15), 'Zapisz wszystkie okna'),
        h('button', { class: 'btn', onClick: () => saveCurrentTabs({ asFolder: true }) }, icon('folderPlus', 15), 'Jako folder zakładek')),
      S.sessions.length
        ? S.sessions.map((s) => {
            const n = s.windows.flat().length;
            const expanded = open.has(s.id);
            return h('div', { class: 'session' },
              h('div', { class: 'session-head', onClick: () => { expanded ? open.delete(s.id) : open.add(s.id); paint(); } },
                icon(expanded ? 'chevronDown' : 'chevronRight', 15),
                h('div', { class: 'grow' }, h('div', { class: 'label' }, s.name), h('div', { class: 'caption' }, `${nTabs(n)} · ${s.windows.length > 1 ? s.windows.length + ' okna · ' : ''}${relTime(s.created)}`)),
                h('div', { class: 'session-favs' }, s.windows.flat().slice(0, 6).map((t) => h('img', { src: favicon(t.url), width: 16, height: 16 }))),
                h('button', { class: 'btn sm', 'data-tip': 'W nowym oknie', onClick: (e) => { e.stopPropagation(); openSession(s); } }, icon('windowNew', 14), 'Otwórz'),
                h('button', { class: 'btn sm ghost', 'data-tip': 'Dodaj karty do tego okna', onClick: (e) => { e.stopPropagation(); openSession(s, { here: true }); } }, icon('plus', 14)),
                h('button', { class: 'icon-btn sm', 'data-tip': 'Zmień nazwę', onClick: async (e) => { e.stopPropagation(); const v = await formDialog({ title: 'Nazwa sesji', fields: [{ name: 'n', label: 'Nazwa', value: s.name }] }); if (v) { s.name = v.n.trim() || s.name; commit('sessions'); paint(); } } }, icon('edit', 13)),
                h('button', { class: 'icon-btn sm', 'data-tip': 'Zapisz jako folder zakładek', onClick: async (e) => { e.stopPropagation(); const p = await folderPicker({ title: 'Zapisz sesję jako folder' }); if (!p) return; await bm.batch(async () => { const f = await bm.createFolder(p, s.name); for (const t of s.windows.flat()) await chrome.bookmarks.create({ parentId: f.id, title: t.title, url: t.url }); }); toast('Zapisano jako folder', { icon: 'check' }); } }, icon('bookmarkPlus', 13)),
                h('button', { class: 'icon-btn sm', 'data-tip': 'Usuń', onClick: async (e) => { e.stopPropagation(); if (await confirmDialog({ title: 'Usunąć sesję?', message: s.name, ok: 'Usuń', danger: true })) { S.sessions = S.sessions.filter((x) => x.id !== s.id); commit('sessions'); paint(); } } }, icon('trash', 13))),
              expanded ? h('div', { class: 'session-tabs' }, s.windows.map((tabs, wi) => [
                s.windows.length > 1 ? h('div', { class: 'cm-label' }, `Okno ${wi + 1}`) : null,
                tabs.map((t) => h('a', { class: 'row bm', href: t.url, target: '_blank' }, h('img', { class: 'fav', src: favicon(t.url), width: 16, height: 16 }), h('span', { class: 'label' }, t.title || t.url), t.pinned ? icon('pin', 12) : null)),
              ])) : null);
          })
        : emptyArt('sessions', 'Brak zapisanych sesji', 'Zapisz otwarte karty, żeby wrócić do nich później jednym kliknięciem.', null, { small: true }));
  }
  paint();
  modal({ title: 'Sesje kart', subtitle: 'Zapisuj zestawy kart i otwieraj je jednym kliknięciem', width: 680, body });
}

export { fmtDateTime };

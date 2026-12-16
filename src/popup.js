// Okienko pod ikoną rozszerzenia: szukanie zakładek z dowolnej strony, zapis bieżącej karty
// (z wyborem folderu), zapis wszystkich kart i skrót do Tablicy.

import { h } from './lib/dom.js';
import { icon } from './lib/icons.js';
import { domain, favicon, cleanUrl, shortenTitle } from './lib/util.js';

const root = document.getElementById('popup');
const BOARD = chrome.runtime.getURL('newtab.html?tablica=1');
const INTERNAL = /^(chrome|brave|edge|opera|vivaldi|about|chrome-extension|view-source|file|devtools):/i;

let all = [];         // wszystkie zakładki
let folders = [];     // [{ id, title, depth }]
let global = {};
let active = 0;
let results = [];

/* ---------------- Wygląd jak w Tablicy ---------------- */

async function applyLook() {
  const { global: g = {}, workspaces = [] } = await chrome.storage.local.get(['global', 'workspaces']);
  global = g;
  const w = workspaces.find((x) => x.id === g.activeWs) || workspaces[0] || {};
  let theme = w.theme || 'system';
  if (theme === 'system') theme = matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  document.documentElement.dataset.theme = theme;
  const acc = w.accent || '#6366f1';
  const m = acc.match(/^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i);
  document.documentElement.style.setProperty('--accent', acc);
  if (m) document.documentElement.style.setProperty('--accent-rgb', `${parseInt(m[1], 16)}, ${parseInt(m[2], 16)}, ${parseInt(m[3], 16)}`);
}

/* ---------------- Zakładki ---------------- */

async function loadTree() {
  const [tree] = await chrome.bookmarks.getTree();
  all = [];
  folders = [];
  const paths = new Map();
  (function walk(n, depth, path) {
    for (const c of n.children || []) {
      if (c.url) all.push({ ...c, path });
      else {
        folders.push({ id: c.id, title: c.title || '(bez nazwy)', depth });
        paths.set(c.id, path ? path + ' › ' + c.title : c.title);
        walk(c, depth + 1, paths.get(c.id));
      }
    }
  })(tree, 0, '');
}

function score(b, q) {
  const t = (b.title || '').toLowerCase();
  const u = (b.url || '').toLowerCase();
  if (t.startsWith(q)) return 3;
  if (t.includes(q)) return 2;
  if (u.includes(q)) return 1;
  return 0;
}

function search(q) {
  q = q.trim().toLowerCase();
  if (!q) return [...all].sort((a, b) => (b.dateAdded || 0) - (a.dateAdded || 0)).slice(0, 8);
  const words = q.split(/\s+/);
  return all
    .map((b) => ({ b, s: words.every((w) => score(b, w) > 0) ? words.reduce((a, w) => a + score(b, w), 0) : 0 }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, 8)
    .map((x) => x.b);
}

function open(b, newTab) {
  if (newTab) chrome.tabs.create({ url: b.url, active: false });
  else chrome.tabs.update({ url: b.url });
  window.close();
}

/* ---------------- Widok ---------------- */

const input = h('input', { class: 'input', type: 'search', placeholder: 'Szukaj zakładek…', autofocus: true, spellcheck: 'false' });
const list = h('div', { class: 'pp-list' });
const saveBox = h('div', { class: 'pp-save' });

function paintList() {
  const q = input.value;
  results = search(q);
  active = Math.min(active, Math.max(0, results.length - 1));
  list.replaceChildren(
    h('div', { class: 'pp-cap' }, q.trim() ? 'Wyniki' : 'Ostatnio dodane'),
    ...(results.length
      ? results.map((b, i) => h('button', {
          class: ['pp-row', i === active && 'active'],
          title: b.url,
          onClick: (e) => open(b, e.ctrlKey || e.metaKey || e.button === 1),
          onAuxclick: (e) => { if (e.button === 1) open(b, true); },
          onMouseenter: () => { active = i; list.querySelectorAll('.pp-row').forEach((r, j) => r.classList.toggle('active', j === i)); },
        },
        h('img', { class: 'fav', src: favicon(b.url), width: 16, height: 16, alt: '' }),
        h('span', { class: 't' }, h('b', null, b.title || domain(b.url)), h('small', null, (b.path ? b.path + ' · ' : '') + domain(b.url)))))
      : [h('div', { class: 'pp-empty' }, 'Nic nie pasuje.')]));
}

input.addEventListener('input', () => { active = 0; paintList(); });
input.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowDown') { e.preventDefault(); active = Math.min(active + 1, results.length - 1); paintList(); }
  else if (e.key === 'ArrowUp') { e.preventDefault(); active = Math.max(active - 1, 0); paintList(); }
  else if (e.key === 'Enter' && results[active]) { e.preventDefault(); open(results[active], e.ctrlKey || e.metaKey); }
});

function folderSelect(value) {
  const sel = h('select', { class: 'input' }, folders.map((f) => h('option', { value: f.id }, '\u00a0\u00a0'.repeat(f.depth) + f.title)));
  sel.value = folders.some((f) => f.id === value) ? value : (folders[0]?.id || '1');
  return sel;
}

async function lastFolder() {
  const { popupFolder } = await chrome.storage.local.get('popupFolder');
  return popupFolder || '1';
}

async function paintSave() {
  let tab;
  try {
    [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  } catch { /* brak dostępu */ }
  const url = tab?.url || '';
  if (!url || INTERNAL.test(url)) {
    saveBox.replaceChildren(h('div', { class: 'pp-note' }, 'Tej strony nie da się zapisać (strona przeglądarki).'));
    return;
  }
  const existing = await chrome.bookmarks.search({ url }).catch(() => []);
  const last = await lastFolder();
  if (existing.length) {
    const b = existing[0];
    const parent = folders.find((f) => f.id === b.parentId);
    const sel = folderSelect(b.parentId);
    saveBox.replaceChildren(
      h('div', { class: 'pp-saved' }, icon('check', 15), h('span', null, `Zapisana w „${parent?.title || 'folderze'}”`)),
      sel,
      h('div', { class: 'pp-actions' },
        h('button', { class: 'btn sm', onClick: async () => { await chrome.bookmarks.move(b.id, { parentId: sel.value }); await chrome.storage.local.set({ popupFolder: sel.value }); window.close(); } }, icon('move', 14), 'Przenieś'),
        h('button', { class: 'btn sm', onClick: async () => { await chrome.bookmarks.create({ parentId: sel.value, title: b.title, url }); await chrome.storage.local.set({ popupFolder: sel.value }); window.close(); } }, icon('copy', 14), 'Zapisz kopię')));
    return;
  }
  const tidy = global.tidy || {};
  const name = h('input', { class: 'input', value: tidy.saveShorten ? shortenTitle(tab.title || '', url) : tab.title || domain(url), placeholder: 'Nazwa' });
  const sel = folderSelect(last);
  const save = async () => {
    await chrome.bookmarks.create({ parentId: sel.value, title: name.value.trim() || domain(url), url: tidy.saveClean ? cleanUrl(url) : url });
    await chrome.storage.local.set({ popupFolder: sel.value });
    window.close();
  };
  name.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
  saveBox.replaceChildren(
    h('div', { class: 'pp-h' }, icon('bookmarkPlus', 15), 'Zapisz tę kartę', h('small', null, domain(url))),
    name,
    sel,
    h('div', { class: 'pp-actions' },
      h('button', { class: 'btn primary sm', onClick: save }, icon('check', 14), 'Zapisz'),
      h('button', { class: 'btn sm', 'data-tip': 'Wszystkie karty z tego okna w nowym folderze', onClick: () => saveAll(sel.value) }, icon('folderPlus', 14), 'Wszystkie karty')));
}

async function saveAll(parentId) {
  const has = await chrome.permissions.contains({ permissions: ['tabs'] }).catch(() => false);
  if (!has && !(await chrome.permissions.request({ permissions: ['tabs'] }).catch(() => false))) return;
  const tabs = (await chrome.tabs.query({ currentWindow: true })).filter((t) => t.url && !INTERNAL.test(t.url));
  if (!tabs.length) return;
  const d = new Date();
  const folder = await chrome.bookmarks.create({ parentId, title: `Karty ${d.toLocaleDateString('pl-PL')} ${d.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' })}` });
  for (const t of tabs) await chrome.bookmarks.create({ parentId: folder.id, title: t.title || domain(t.url), url: t.url });
  await chrome.storage.local.set({ popupFolder: parentId });
  window.close();
}

async function init() {
  await applyLook();
  await loadTree();
  root.replaceChildren(
    h('div', { class: 'pp-search' }, input),
    list,
    saveBox,
    h('div', { class: 'pp-foot' },
      h('button', { class: 'btn sm', onClick: () => { chrome.tabs.create({ url: BOARD }); window.close(); } }, icon('grid', 14), 'Otwórz Tablicę')));
  paintList();
  paintSave();
  input.focus();
}

init();

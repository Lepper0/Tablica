// Zakładki przeglądarki: pamięć podręczna drzewa, operacje, kosz, otwieranie.

import { S, commit, save, ws } from './store.js';
import { uid, cleanUrl, shortenTitle, urlKey } from './util.js';
import { markAnim, markAnims } from '../app.js';

export const B = { root: null, nodes: new Map(), parent: new Map() };

/** Wirtualny folder główny: kilka wybranych folderów naraz (każdy jako osobna sekcja tablicy). */
export const ALL = 'all';
let treeVer = 0;
let allCache = { key: '', node: null };

const subs = new Set();
export const onTreeChange = (fn) => subs.add(fn);

export async function refresh() {
  const [root] = await chrome.bookmarks.getTree();
  B.nodes.clear();
  B.parent.clear();
  (function walk(n) {
    B.nodes.set(n.id, n);
    for (const c of n.children || []) walk(c);
  })(root);
  B.root = root;
  treeVer++;
}

/** Foldery-sekcje przestrzeni z wieloma folderami (domyślnie: niepuste foldery najwyższego poziomu). */
export function groupsOf(w = ws()) {
  const g = (w?.groups || []).filter((id) => B.nodes.get(id) && !B.nodes.get(id).url);
  if (g.length) return g;
  return (B.root?.children || []).filter((c) => c.id === '1' || (c.children || []).length).map((c) => c.id);
}

function allNode() {
  if (!B.root) return undefined;
  const groups = groupsOf();
  const key = treeVer + '|' + groups.join(',');
  if (allCache.key !== key) {
    allCache = { key, node: {
      id: ALL,
      virtualRoot: true,
      get title() { return groups.map((id) => folderTitle(B.nodes.get(id))).join(' + '); },
      children: groups.flatMap((id) => B.nodes.get(id).children || []),
    } };
  }
  return allCache.node;
}

/** Prawdziwy folder, do którego trafia coś zapisane w wirtualnym folderze (pierwsza sekcja). */
export function realFolder(id) {
  if (id !== ALL) return id;
  return groupsOf()[0] || (get('1') ? '1' : B.root.children[0].id);
}

/** Zamienia (folder, pozycja) z „Wszystkich zakładek” na prawdziwy folder i pozycję w nim. */
function resolveTarget(parentId, index) {
  if (parentId !== ALL) return { parentId, index };
  const at = index != null ? get(ALL).children[index] : null;
  return at ? { parentId: at.parentId, index: at.index } : { parentId: realFolder(ALL), index: undefined };
}

/** Czy folder parentId to „poziom główny” tablicy (dla ALL: każdy z wybranych folderów). */
export function inRoot(parentId, rootId) {
  if (rootId === ALL) return groupsOf().includes(parentId);
  return parentId === rootId;
}

/** Ścieżka do elementu liczona od folderu głównego (bez niego); null, gdy element leży poza nim. */
export function relPath(id, rootId) {
  const path = pathTo(id);
  if (rootId === ALL) {
    const gs = groupsOf();
    let gi = -1;
    path.forEach((n, i) => { if (gs.includes(n.id)) gi = i; });
    return gi >= 0 ? path.slice(gi + 1) : null;
  }
  const ri = path.findIndex((n) => n.id === rootId);
  return ri >= 0 ? path.slice(ri + 1) : null;
}

let t;
let muted = 0;
function changed() {
  if (muted) return;
  clearTimeout(t);
  t = setTimeout(async () => {
    await refresh();
    subs.forEach((f) => f());
  }, 40);
}
/** Wiele operacji naraz bez odświeżania po każdej. */
export async function batch(fn) {
  muted++;
  try {
    return await fn();
  } finally {
    muted--;
    if (!muted) changed();
  }
}

if (globalThis.chrome?.bookmarks) {
  for (const ev of ['onCreated', 'onRemoved', 'onChanged', 'onMoved', 'onChildrenReordered', 'onImportEnded']) {
    chrome.bookmarks[ev]?.addListener(changed);
  }
}

export const get = (id) => (id === ALL ? allNode() : B.nodes.get(id));
export const isFolder = (n) => n && !n.url;
export const isRootLevel = (n) => !n || n.id === '0' || n.id === ALL || n.parentId === '0' || n.unmodifiable;

export function children(id) {
  return get(id)?.children || [];
}

export function pathTo(id) {
  const out = [];
  let n = get(id);
  while (n && n.id !== '0') {
    out.unshift(n);
    n = get(n.parentId);
  }
  return out;
}

export function isInside(id, ancestorId) {
  let n = get(id);
  while (n) {
    if (n.id === ancestorId) return true;
    n = get(n.parentId);
  }
  return false;
}

export function walk(node, fn, depth = 0) {
  for (const c of node?.children || []) {
    fn(c, depth);
    if (c.children) walk(c, fn, depth + 1);
  }
}

export function bookmarksIn(node) {
  const out = [];
  walk(node, (n) => n.url && out.push(n));
  return out;
}

export function countIn(node) {
  let n = 0;
  walk(node, (c) => c.url && n++);
  return n;
}

export function allBookmarks() {
  return bookmarksIn(B.root);
}

export function allFolders() {
  const out = [];
  walk(B.root, (n, depth) => !n.url && out.push({ node: n, depth }));
  return out;
}

export function folderTitle(n) {
  return S.meta[n.id]?.name || n.title || (n.url ? n.url : '(bez nazwy)');
}

/* ---------------- Operacje ---------------- */

export async function createBookmark({ parentId, title, url, index }, { applyTidy = false } = {}) {
  if (applyTidy) {
    if (S.global.tidy.saveClean) url = cleanUrl(url);
    if (S.global.tidy.saveShorten) title = shortenTitle(title, url);
  }
  ({ parentId, index } = resolveTarget(parentId, index));
  const n = await chrome.bookmarks.create({ parentId, title: title || url, url, ...(index != null ? { index } : {}) });
  markAnim('flash:' + n.id);
  return n;
}

export async function createFolder(parentId, title, index) {
  ({ parentId, index } = resolveTarget(parentId, index));
  const n = await chrome.bookmarks.create({ parentId, title, ...(index != null ? { index } : {}) });
  markAnim('flash:' + n.id);
  return n;
}

export function update(id, changes) {
  return chrome.bookmarks.update(id, changes);
}

/**
 * Przenosi elementy do folderu. `index` liczony jak w Chrome (pozycja przed usunięciem).
 * Kolejne elementy trafiają tuż za poprzednim.
 */
export async function moveMany(ids, { parentId, index }) {
  ({ parentId, index } = resolveTarget(parentId, index));
  ids = ids.filter((id) => id !== parentId && !isInside(parentId, id) && !isRootLevel(get(id)));
  if (!ids.length) return;
  markAnims('flash:', ids);
  await batch(async () => {
    let prev = null;
    for (const id of ids) {
      try {
        if (prev) {
          const [p] = await chrome.bookmarks.get(prev);
          await chrome.bookmarks.move(id, { parentId: p.parentId, index: p.index + 1 });
        } else {
          await chrome.bookmarks.move(id, index == null ? { parentId } : { parentId, index });
        }
        prev = id;
      } catch (e) {
        console.warn('Przenoszenie nie powiodło się', id, e.message);
      }
    }
  });
}

/* ---------------- Kosz ---------------- */

function collectMeta(node) {
  const out = {};
  const take = (n) => {
    if (S.meta[n.id]) out[n.id] = S.meta[n.id];
  };
  take(node);
  walk(node, take);
  return out;
}

function strip(node) {
  return {
    id: node.id,
    title: node.title,
    url: node.url,
    dateAdded: node.dateAdded,
    children: node.children ? node.children.map(strip) : undefined,
  };
}

/** Usuwa zakładki/foldery do kosza. Zwraca wpisy kosza (do „Cofnij”). */
export async function trashNodes(ids) {
  const entries = [];
  await batch(async () => {
    for (const id of ids) {
      const n = get(id);
      if (!n || isRootLevel(n)) continue;
      const [sub] = await chrome.bookmarks.getSubTree(id);
      const entry = {
        id: uid(),
        at: Date.now(),
        kind: sub.url ? 'bookmark' : 'folder',
        title: sub.title || sub.url,
        parentId: sub.parentId,
        index: sub.index,
        node: strip(sub),
        meta: collectMeta(sub),
        count: sub.url ? 1 : countIn(sub),
      };
      if (sub.url) await chrome.bookmarks.remove(id);
      else await chrome.bookmarks.removeTree(id);
      for (const mid of Object.keys(entry.meta)) delete S.meta[mid];
      S.global.pinned = S.global.pinned.filter((p) => p !== id);
      entries.push(entry);
    }
  });
  if (entries.length) {
    S.trash.unshift(...entries);
    enforceTrashLimits();
    commit(['trash', 'meta', 'global']);
  }
  return entries;
}

/** Wpis kosza dla elementu spoza zakładek (np. notatki). */
export function trashOther(kind, title, data) {
  const entry = { id: uid(), at: Date.now(), kind, title, data };
  S.trash.unshift(entry);
  enforceTrashLimits();
  commit('trash');
  return entry;
}

export function enforceTrashLimits() {
  const { days, max } = S.global.trash;
  const minAt = Date.now() - days * 864e5;
  S.trash = S.trash.filter((e) => e.at >= minAt).slice(0, max);
}

async function recreate(node, parentId, index, metaMap, newMeta) {
  const created = await chrome.bookmarks.create({
    parentId,
    title: node.title,
    ...(node.url ? { url: node.url } : {}),
    ...(index != null ? { index } : {}),
  });
  if (index != null) markAnim('flash:' + created.id);
  if (metaMap[node.id]) newMeta[created.id] = metaMap[node.id];
  for (const c of node.children || []) await recreate(c, created.id, null, metaMap, newMeta);
  return created;
}

export async function restoreEntry(entry, onRestoreOther) {
  if (entry.kind === 'bookmark' || entry.kind === 'folder') {
    let parentId = entry.parentId;
    if (!get(parentId)) parentId = get('2') ? '2' : B.root.children[0].id;
    const parent = get(parentId);
    const index = Math.min(entry.index ?? 0, parent?.children?.length ?? 0);
    const newMeta = {};
    await batch(() => recreate(entry.node, parentId, index, entry.meta || {}, newMeta));
    Object.assign(S.meta, newMeta);
  } else if (onRestoreOther) {
    onRestoreOther(entry);
  }
  S.trash = S.trash.filter((e) => e.id !== entry.id);
  commit(['trash', 'meta']);
}

export function purgeEntry(id) {
  S.trash = S.trash.filter((e) => e.id !== id);
  commit('trash');
}

/* ---------------- Otwieranie ---------------- */

const SPECIAL = /^(chrome|brave|edge|about|file|chrome-extension|view-source):/i;

export function recordVisit(id) {
  if (!id) return;
  S.visits[id] = (S.visits[id] || 0) + 1;
  save('visits');
}

/** how: current | tab | bg | window | incognito */
export async function openUrl(url, how = 'current') {
  if (!url || /^javascript:/i.test(url)) return;
  switch (how) {
    case 'tab':
      return chrome.tabs.create({ url, active: true });
    case 'bg':
      return chrome.tabs.create({ url, active: false });
    case 'window':
      return chrome.windows.create({ url });
    case 'incognito':
      return chrome.windows.create({ url, incognito: true });
    default:
      if (SPECIAL.test(url)) return chrome.tabs.update({ url });
      location.href = url;
  }
}

/** Otwiera wiele kart; opcjonalnie w grupie kart. */
export async function openMany(urls, { title = '', newWindow = false } = {}) {
  urls = urls.filter((u) => u && !/^javascript:/i.test(u));
  if (!urls.length) return;
  if (newWindow) {
    return chrome.windows.create({ url: urls });
  }
  const tabIds = [];
  for (const url of urls) {
    const tab = await chrome.tabs.create({ url, active: false });
    if (tab?.id != null) tabIds.push(tab.id);
  }
  if (S.global.groupTabs && chrome.tabs.group && tabIds.length > 1) {
    try {
      const gid = await chrome.tabs.group({ tabIds });
      if (chrome.tabGroups?.update) await chrome.tabGroups.update(gid, { title, collapsed: false });
    } catch (e) {
      console.warn('Grupowanie kart nie powiodło się', e.message);
    }
  }
}

/* ---------------- Pomocnicze dla porządków ---------------- */

export function findDuplicates(scopeNode = B.root) {
  const map = new Map();
  for (const b of bookmarksIn(scopeNode)) {
    const k = urlKey(b.url);
    if (!map.has(k)) map.set(k, []);
    map.get(k).push(b);
  }
  return [...map.values()].filter((g) => g.length > 1);
}

export function findEmptyFolders(scopeNode = B.root) {
  const out = [];
  walk(scopeNode, (n) => {
    if (!n.url && !isRootLevel(n) && countIn(n) === 0) out.push(n);
  });
  // tylko najwyższe puste (podfoldery i tak znikną razem z nimi)
  return out.filter((n) => !out.some((o) => o.id !== n.id && isInside(n.id, o.id)));
}

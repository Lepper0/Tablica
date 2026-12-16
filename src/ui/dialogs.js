// Okna: edycja, wybór folderu, tagi, komentarze, ikony, przypomnienia, usuwanie.

import { h } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { S, commit, getMeta, setMeta, tagById, FOLDER_COLORS } from '../lib/store.js';
import * as bm from '../lib/bm.js';
import { uid, normalizeUrl, toLocalInput, imageToDataUrl, pickFile, fmtDateTime, relTime } from '../lib/util.js';
import { modal, formDialog, toast, colorDots } from './kit.js';
import { undoable, markAnims } from '../app.js';

/* ---------------- Zakładki i foldery ---------------- */

export async function newBookmarkDialog(parentId, preset = {}) {
  parentId = bm.realFolder(parentId);
  const v = await formDialog({
    title: 'Nowa zakładka',
    fields: [
      { name: 'url', label: 'Adres', type: 'text', placeholder: 'https://…', value: preset.url || '', autofocus: true },
      { name: 'title', label: 'Nazwa', placeholder: 'Opcjonalnie', value: preset.title || '' },
      { name: 'parentId', label: 'Folder', type: 'select', value: parentId, options: folderOptions() },
    ],
    ok: 'Dodaj',
    validate: (v) => (!v.url.trim() ? 'Podaj adres.' : null),
  });
  if (!v) return;
  const url = normalizeUrl(v.url);
  const node = await bm.createBookmark({ parentId: v.parentId, title: v.title.trim() || url, url }, { applyTidy: true });
  toast('Dodano zakładkę', { icon: 'check' });
  return node;
}

export async function newFolderDialog(parentId, { index, title = 'Nowy folder' } = {}) {
  parentId = bm.realFolder(parentId);
  const v = await formDialog({
    title,
    fields: [
      { name: 'title', label: 'Nazwa', autofocus: true },
      { name: 'parentId', label: 'W folderze', type: 'select', value: parentId, options: folderOptions() },
    ],
    ok: 'Utwórz',
    validate: (v) => (!v.title.trim() ? 'Podaj nazwę.' : null),
  });
  if (!v) return null;
  return bm.createFolder(v.parentId, v.title.trim(), v.parentId === parentId ? index : undefined);
}

export async function editNodeDialog(id) {
  const n = bm.get(id);
  if (!n) return;
  const folder = !n.url;
  const v = await formDialog({
    title: folder ? 'Edytuj folder' : 'Edytuj zakładkę',
    fields: folder
      ? [{ name: 'title', label: 'Nazwa', value: n.title, autofocus: true }]
      : [
          { name: 'title', label: 'Nazwa', value: n.title, autofocus: true },
          { name: 'url', label: 'Adres', value: n.url },
        ],
  });
  if (!v) return;
  const changes = { title: v.title.trim() };
  if (!folder && v.url.trim()) changes.url = normalizeUrl(v.url);
  if (folder && S.meta[id]?.name) setMeta(id, { name: '' }, { render: false });
  await bm.update(id, changes);
}

export function folderOptions(excludeIds = []) {
  return bm.allFolders()
    .filter(({ node }) => !excludeIds.some((x) => bm.isInside(node.id, x)))
    .map(({ node, depth }) => ({ value: node.id, label: '   '.repeat(depth) + bm.folderTitle(node) }));
}

/** Okno wyboru folderu z wyszukiwarką. */
export function folderPicker({ title = 'Wybierz folder', exclude = [], current, ok = 'Wybierz', allowNew = true } = {}) {
  return new Promise((resolve) => {
    let picked = current || null;
    let done = false;
    const list = h('div', { class: 'picker-list' });
    const search = h('input', { type: 'search', placeholder: 'Szukaj folderu…', class: 'input' });
    function paint() {
      const q = search.value.trim().toLowerCase();
      list.innerHTML = '';
      for (const { node, depth } of bm.allFolders()) {
        if (exclude.some((x) => bm.isInside(node.id, x))) continue;
        const name = bm.folderTitle(node);
        if (q && !name.toLowerCase().includes(q)) continue;
        const meta = getMeta(node.id);
        list.appendChild(h('button', {
          class: ['picker-item', picked === node.id && 'active'],
          style: { paddingLeft: (q ? 10 : 10 + depth * 18) + 'px' },
          onClick: () => { picked = node.id; paint(); },
          onDblclick: () => { picked = node.id; finish(); },
        }, meta.icon ? h('span', { class: 'emoji' }, meta.icon) : icon('folder', 15), h('span', null, name), h('small', { class: 'muted' }, String(bm.countIn(node)))));
      }
    }
    search.addEventListener('input', paint);
    paint();
    function finish() {
      if (!picked) return;
      done = true;
      resolve(picked);
      m.close();
    }
    const m = modal({
      title,
      width: 460,
      body: [search, list],
      footer: [
        allowNew ? h('button', { class: 'btn ghost', style: { marginRight: 'auto' }, onClick: async () => {
          const f = await newFolderDialog(picked || '1');
          if (f) { await bm.refresh(); picked = f.id; paint(); }
        } }, icon('folderPlus', 15), 'Nowy folder') : null,
        h('button', { class: 'btn ghost', onClick: () => m.close() }, 'Anuluj'),
        h('button', { class: 'btn primary', onClick: finish }, ok),
      ],
      onClose: () => { if (!done) resolve(null); },
    });
  });
}

/**
 * Wybór folderów pokazywanych na tablicy: jeden albo kilka (ptaszki).
 * Kilka folderów = każdy jako osobna sekcja z własnymi kolumnami. Zwraca tablicę id w kolejności drzewa albo null.
 */
export function rootPicker({ title = 'Foldery na tablicy', current = [], ok = 'Pokaż' } = {}) {
  return new Promise((resolve) => {
    const picked = new Set(current);
    let done = false;
    const list = h('div', { class: 'picker-list' });
    const search = h('input', { type: 'search', placeholder: 'Szukaj folderu…', class: 'input' });
    const info = h('div', { class: 'caption picker-info' });
    function paint() {
      const q = search.value.trim().toLowerCase();
      list.innerHTML = '';
      for (const { node, depth } of bm.allFolders()) {
        const name = bm.folderTitle(node);
        if (q && !name.toLowerCase().includes(q)) continue;
        const on = picked.has(node.id);
        const meta = getMeta(node.id);
        list.appendChild(h('button', {
          class: ['picker-item', 'picker-check', on && 'active'],
          role: 'checkbox',
          'aria-checked': String(on),
          style: { paddingLeft: (q ? 10 : 10 + depth * 18) + 'px' },
          onClick: () => { if (on) picked.delete(node.id); else picked.add(node.id); paint(); },
        },
        h('i', { class: ['pc-box', on && 'on'] }, on ? icon('check', 12) : null),
        meta.icon ? h('span', { class: 'emoji' }, meta.icon) : icon('folder', 15), h('span', null, name), h('small', { class: 'muted' }, String(bm.countIn(node)))));
      }
      const n = picked.size;
      info.textContent = !n ? 'Zaznacz co najmniej jeden folder.'
        : n === 1 ? 'Jeden folder: jego zawartość wypełnia całą tablicę.'
          : `${n} foldery: każdy będzie osobną sekcją z nagłówkiem i własnymi kolumnami.`;
      okBtn.disabled = !n;
    }
    const okBtn = h('button', { class: 'btn primary', onClick: finish }, ok);
    const quick = h('div', { class: 'row-gap picker-quick' },
      h('button', { class: 'btn sm', onClick: () => { picked.clear(); for (const c of bm.B.root.children || []) if (c.id === '1' || (c.children || []).length) picked.add(c.id); paint(); } }, icon('layers', 14), 'Główne foldery'),
      h('button', { class: 'btn sm ghost', onClick: () => { picked.clear(); paint(); } }, 'Wyczyść'));
    search.addEventListener('input', paint);
    function finish() {
      if (!picked.size) return;
      done = true;
      resolve(bm.allFolders().map(({ node }) => node.id).filter((id) => picked.has(id)));
      m.close();
    }
    const m = modal({
      title,
      width: 460,
      body: [search, quick, list, info],
      footer: [
        h('button', { class: 'btn ghost', onClick: () => m.close() }, 'Anuluj'),
        okBtn,
      ],
      onClose: () => { if (!done) resolve(null); },
    });
    paint();
  });
}

export async function moveDialog(ids) {
  const target = await folderPicker({ title: 'Przenieś do…', exclude: ids.filter((id) => !bm.get(id)?.url), ok: 'Przenieś' });
  if (!target) return;
  const undo = moveUndo(ids);
  await bm.moveMany(ids, { parentId: target });
  toast(`Przeniesiono do „${bm.folderTitle(bm.get(target))}”`, { icon: 'check', action: undo });
}

/** Usuwa do kosza z możliwością cofnięcia. */
export async function deleteWithUndo(ids) {
  ids = ids.filter((id) => !bm.isRootLevel(bm.get(id)));
  if (!ids.length) {
    toast('Folderów głównych przeglądarki nie można usunąć.');
    return;
  }
  const entries = await bm.trashNodes(ids);
  if (!entries.length) return;
  const label = entries.length === 1 ? `„${entries[0].title}” w koszu` : `${entries.length} elementy w koszu`;
  toast(label, {
    icon: 'trash',
    action: undoable(entries.length === 1 ? 'usunięcie „' + entries[0].title + '”' : 'usunięcie ' + entries.length + ' elementów', async () => {
      for (const e of [...entries].reverse()) if (S.trash.some((t) => t.id === e.id)) await bm.restoreEntry(e);
    }),
  });
}

/** Zapamiętuje, gdzie były elementy – i zwraca akcję „Cofnij” przenoszenia. */
export function moveUndo(ids) {
  const orig = ids.map((id) => bm.get(id)).filter(Boolean).map((n) => ({ id: n.id, parentId: n.parentId, index: n.index }));
  orig.sort((a, b) => a.index - b.index);
  return undoable('przeniesienie', async () => {
    await bm.batch(async () => {
      for (const o of orig) {
        if (!bm.get(o.parentId)) continue;
        try {
          await chrome.bookmarks.move(o.id, { parentId: o.parentId, index: o.index });
        } catch {
          /* element mógł zniknąć */
        }
      }
    });
    markAnims('flash:', orig.map((o) => o.id));
  });
}

/* ---------------- Tagi ---------------- */

export function tagChip(tag, { onClick, active, small } = {}) {
  return h('button', {
    class: ['chip', active && 'active', small && 'small'],
    style: { '--c': tag.color || 'var(--accent)' },
    onClick,
  }, h('i', { class: 'chip-dot' }), tag.name);
}

export function tagsDialog(ids) {
  const common = new Set(getMeta(ids[0]).tags || []);
  for (const id of ids.slice(1)) for (const t of [...common]) if (!(getMeta(id).tags || []).includes(t)) common.delete(t);
  const selected = new Set(common);
  const list = h('div', { class: 'chips' });
  const name = h('input', { class: 'input', placeholder: 'Nowy tag…' });
  let color = FOLDER_COLORS[(S.tags.length * 3) % FOLDER_COLORS.length];
  function paint() {
    list.innerHTML = '';
    if (!S.tags.length) list.appendChild(h('p', { class: 'muted' }, 'Nie masz jeszcze tagów – dodaj pierwszy poniżej.'));
    for (const t of S.tags) {
      list.appendChild(tagChip(t, { active: selected.has(t.id), onClick: () => { selected.has(t.id) ? selected.delete(t.id) : selected.add(t.id); paint(); } }));
    }
  }
  function add() {
    const n = name.value.trim().replace(/^#/, '');
    if (!n) return;
    let t = S.tags.find((x) => x.name.toLowerCase() === n.toLowerCase());
    if (!t) {
      t = { id: uid(), name: n, color };
      S.tags.push(t);
      commit('tags', { render: false });
    }
    selected.add(t.id);
    name.value = '';
    paint();
  }
  name.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
  paint();
  const m = modal({
    title: ids.length > 1 ? `Tagi (${ids.length} elementy)` : 'Tagi',
    width: 460,
    body: [
      list,
      h('div', { class: 'tag-new' }, name, colorDots(FOLDER_COLORS.slice(0, 8), color, (c) => { color = c; }), h('button', { class: 'btn', onClick: add }, icon('plus', 15), 'Dodaj')),
    ],
    footer: [
      h('button', { class: 'btn ghost', onClick: () => m.close() }, 'Anuluj'),
      h('button', { class: 'btn primary', onClick: () => {
        for (const id of ids) {
          const cur = new Set(getMeta(id).tags || []);
          for (const t of common) if (!selected.has(t)) cur.delete(t);
          for (const t of selected) cur.add(t);
          S.meta[id] = { ...(S.meta[id] || {}), tags: [...cur] };
          if (!cur.size) delete S.meta[id].tags;
          if (!Object.keys(S.meta[id]).length) delete S.meta[id];
        }
        commit(['meta', 'tags']);
        m.close();
      } }, 'Zapisz'),
    ],
  });
}

export function tagsOf(id) {
  return (getMeta(id).tags || []).map(tagById).filter(Boolean);
}

/* ---------------- Komentarz ---------------- */

export async function commentDialog(id) {
  const n = bm.get(id);
  const v = await formDialog({
    title: 'Komentarz',
    subtitle: n ? bm.folderTitle(n) : '',
    fields: [{ name: 'comment', label: 'Treść', type: 'textarea', value: getMeta(id).comment || '', autofocus: true, hint: 'Ctrl/⌘ + Enter zapisuje' }],
  });
  if (v) setMeta(id, { comment: v.comment.trim() });
}

/* ---------------- Ikony ---------------- */

const EMOJI = '⭐ 🔥 💼 🏠 🎮 🎵 🎬 📺 📚 📖 📝 📌 📎 🗂️ 📁 💡 🧠 🛒 💰 💳 📈 🧾 🏦 ✈️ 🚗 🍕 ☕ 🍔 🏋️ ⚽ 🏀 🎨 📷 🖼️ 🧩 🛠️ 💻 🖥️ 📱 ⌨️ 🐙 🐍 🦊 🐱 🐶 🐹 🌍 🌙 ☀️ ⚡ ❤️ 💜 💙 💚 💛 🧡 ✅ ❗ ❓ 🔒 🔑 🔔 📅 ⏰ 🎓 🏫 🧪 🔬 💊 🩺 🎁 🎉 👶 👨‍💻 🤖 👾 🎧 🎤 📰 🗞️ 🌐 🔗 🧭 🗺️ 🏝️ 🎯 🏆 💎'.split(' ');

/** Wybór ikony: emoji albo obrazek. onPick('') = przywróć domyślną. */
export function iconPicker({ title = 'Ikona', current = '', onPick }) {
  const custom = h('input', { class: 'input', placeholder: 'Wpisz lub wklej emoji…', value: current && !current.startsWith('data:') ? current : '' });
  const grid = h('div', { class: 'emoji-grid' }, EMOJI.map((e) => h('button', { class: ['emoji-btn', current === e && 'active'], onClick: () => { onPick(e); m.close(); } }, e)));
  const m = modal({
    title,
    width: 460,
    body: [grid, h('div', { class: 'row-gap' }, custom, h('button', { class: 'btn', onClick: () => { if (custom.value.trim()) { onPick(custom.value.trim()); m.close(); } } }, 'Użyj'))],
    footer: [
      h('button', { class: 'btn ghost', style: { marginRight: 'auto' }, onClick: () => { onPick(''); m.close(); } }, icon('rotate', 15), 'Domyślna'),
      h('button', { class: 'btn', onClick: async () => {
        const f = await pickFile('image/*');
        if (!f) return;
        onPick(await imageToDataUrl(f, 96));
        m.close();
      } }, icon('image', 15), 'Wgraj obrazek'),
    ],
  });
}

export function nodeIconPicker(id) {
  iconPicker({ current: getMeta(id).icon || '', onPick: (v) => setMeta(id, { icon: v }) });
}

export function colorPicker(id) {
  const m = modal({
    title: 'Kolor',
    width: 420,
    body: colorDots(FOLDER_COLORS, getMeta(id).color || '', (c) => { setMeta(id, { color: c }); m.close(); }, { none: true, custom: true }),
  });
}

/* ---------------- Przypomnienia ---------------- */

export function addReminder({ title, url = '', bookmarkId = null, when, repeat = 'none' }) {
  const r = { id: uid(), title, url, bookmarkId, when, repeat, done: false, created: Date.now() };
  S.reminders.push(r);
  commit('reminders');
  chrome.alarms.create('rem:' + r.id, { when });
  return r;
}

export function removeReminder(id) {
  chrome.alarms.clear('rem:' + id);
  S.reminders = S.reminders.filter((r) => r.id !== id);
  commit('reminders');
}

export function reminderDialog({ title = '', url = '', bookmarkId = null, edit = null, when = null } = {}) {
  const at = (d) => d.getTime();
  const presets = [
    ['Za 1 godz.', () => at(new Date(Date.now() + 36e5))],
    ['Dziś 18:00', () => { const d = new Date(); d.setHours(18, 0, 0, 0); if (d < new Date()) d.setDate(d.getDate() + 1); return at(d); }],
    ['Jutro 9:00', () => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); return at(d); }],
    ['W weekend', () => { const d = new Date(); d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7 || 7)); d.setHours(10, 0, 0, 0); return at(d); }],
    ['Za tydzień', () => { const d = new Date(); d.setDate(d.getDate() + 7); d.setHours(9, 0, 0, 0); return at(d); }],
  ];
  const whenInput = h('input', { type: 'datetime-local', class: 'input' });
  whenInput.value = toLocalInput(new Date(edit ? edit.when : when || Date.now() + 36e5));
  const titleInput = h('input', { class: 'input', value: edit ? edit.title : title, placeholder: 'O czym przypomnieć?' });
  const urlInput = h('input', { class: 'input', value: edit ? edit.url : url, placeholder: 'https://… (opcjonalnie)' });
  const repeat = h('select', { class: 'input' },
    [['none', 'Nie powtarzaj'], ['daily', 'Codziennie'], ['weekly', 'Co tydzień'], ['monthly', 'Co miesiąc']].map(([v, l]) => h('option', { value: v }, l)));
  repeat.value = edit?.repeat || 'none';
  const err = h('div', { class: 'form-error' });
  const m = modal({
    title: edit ? 'Edytuj przypomnienie' : 'Przypomnienie',
    width: 480,
    body: [
      h('label', { class: 'field' }, h('span', null, 'Treść'), titleInput),
      h('div', { class: 'field' }, h('span', null, 'Kiedy'), h('div', { class: 'chips' }, presets.map(([l, f]) => h('button', { class: 'chip', onClick: () => { whenInput.value = toLocalInput(new Date(f())); } }, l))), whenInput),
      h('label', { class: 'field' }, h('span', null, 'Powtarzanie'), repeat),
      h('label', { class: 'field' }, h('span', null, 'Link'), urlInput),
      err,
    ],
    footer: [
      h('button', { class: 'btn ghost', onClick: () => m.close() }, 'Anuluj'),
      h('button', { class: 'btn primary', onClick: () => {
        const when = new Date(whenInput.value).getTime();
        if (!titleInput.value.trim()) return (err.textContent = 'Wpisz treść.');
        if (!when || (when <= Date.now() && repeat.value === 'none')) return (err.textContent = 'Wybierz datę w przyszłości.');
        if (edit) removeReminder(edit.id);
        addReminder({ title: titleInput.value.trim(), url: urlInput.value.trim() ? normalizeUrl(urlInput.value) : '', bookmarkId: edit?.bookmarkId ?? bookmarkId, when, repeat: repeat.value });
        toast(`Przypomnę ${relTime(when)} (${fmtDateTime(when)})`, { icon: 'bell' });
        m.close();
      } }, edit ? 'Zapisz' : 'Ustaw'),
    ],
  });
}

export function upcomingReminders() {
  return [...S.reminders].filter((r) => !r.done).sort((a, b) => a.when - b.when);
}

export function reminderFor(bookmarkId) {
  return S.reminders.find((r) => r.bookmarkId === bookmarkId && !r.done);
}

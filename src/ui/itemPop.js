// Okienko elementu (zakładki lub folderu): nazwa, adres, ikona, ulubione, komentarz,
// przypomnienie, przypięcie, kolor, tagi, układanie strzałkami, ukrywanie i usuwanie.

import { h } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { S, ws, commit, getMeta, setMeta, FOLDER_COLORS } from '../lib/store.js';
import * as bm from '../lib/bm.js';
import { uid, domain, copyText, normalizeUrl, shortenTitle, cleanUrl } from '../lib/util.js';
import { ui, markAnim, undoable } from '../app.js';
import { popover, openMenu, toast, colorDots } from './kit.js';
import { nodeIcon, togglePin, openAllIn, toggleSelect, treeText } from './items.js';
import { commentDialog, reminderDialog, reminderFor, nodeIconPicker, moveDialog, deleteWithUndo, newBookmarkDialog, newFolderDialog, tagChip } from './dialogs.js';
import { sortFolder } from './tidy.js';
import { laneCanArrange, laneArrange } from './lanes.js';

const isMac = navigator.platform.includes('Mac');
const MOD = isMac ? '⌘' : 'Ctrl+';

/* ---------------- Akcje (używane też ze skrótów klawiszowych) ---------------- */

export function toggleFav(id) {
  const on = !getMeta(id).fav;
  setMeta(id, { fav: on ? Date.now() : null });
  if (on) markAnim('flash:' + id);
  return on;
}

/** Chowa (albo pokazuje) elementy na tablicy – bez usuwania. */
export function setHidden(ids, hidden) {
  for (const id of ids) {
    const m = { ...(S.meta[id] || {}) };
    if (hidden) m.hidden = true;
    else delete m.hidden;
    if (Object.keys(m).length) S.meta[id] = m;
    else delete S.meta[id];
  }
  commit('meta');
  if (hidden) {
    const n = bm.get(ids[0]);
    const label = ids.length === 1 ? `Ukryto „${n ? bm.folderTitle(n) || n.url : ''}”` : `Ukryto ${ids.length} elementy`;
    toast(label, { icon: 'eyeOff', action: undoable('ukrycie', () => setHidden(ids, false)) });
  } else {
    markAnims(ids);
  }
}

function markAnims(ids) {
  for (const id of ids) markAnim('flash:' + id);
}

/** Kolejność kolumn do przesuwania ←/→ na tablicy: najbliższa kolumna w danym kierunku (po położeniu na ekranie). */
function neighbourSection(id, dir) {
  const w = ws();
  const el = document.querySelector(`#stage [data-id="${CSS.escape(id)}"]`);
  const sec = el?.closest('[data-section]');
  if (!sec) return null;
  const r = sec.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + Math.min(r.height, 200) / 2;
  let best = null;
  let bestScore = Infinity;
  for (const s of document.querySelectorAll('#stage [data-section]')) {
    if (s === sec) continue;
    const key = s.dataset.section;
    const folderId = key === 'root' ? w.rootId : bm.get(key) && !bm.get(key).url ? key : null;
    if (!folderId) continue;
    const b = s.getBoundingClientRect();
    const dx = b.left + b.width / 2 - cx;
    const dy = b.top + Math.min(b.height, 200) / 2 - cy;
    if (dir === 'left' ? dx >= -4 : dx <= 4) continue;
    const score = Math.abs(dx) + Math.abs(dy) * 1.5;
    if (score < bestScore) {
      bestScore = score;
      best = folderId;
    }
  }
  return best;
}

/** Sąsiedni folder poza tablicą: rodzeństwo folderu, w którym leży element. */
function neighbourFolder(node, dir) {
  const parent = bm.get(node.parentId);
  if (!parent || bm.isRootLevel(parent) || parent.id === '0') return null;
  const gp = bm.get(parent.parentId);
  const sibs = (gp?.children || []).filter((c) => !c.url && c.id !== node.id);
  const i = sibs.findIndex((c) => c.id === parent.id);
  const t = sibs[i + (dir === 'left' ? -1 : 1)];
  return t?.id || null;
}

export function canArrange(node, dir) {
  if (!node || bm.isRootLevel(node)) return false;
  const lane = laneCanArrange(node, dir);
  if (lane != null) return lane;
  const parent = bm.get(node.parentId);
  const sibs = parent?.children || [];
  const i = sibs.findIndex((c) => c.id === node.id);
  if (dir === 'up') return i > 0;
  if (dir === 'down') return i >= 0 && i < sibs.length - 1;
  return !!(ws().view === 'board' ? neighbourSection(node.id, dir) : neighbourFolder(node, dir));
}

/** Przesuwa element: ↑/↓ w obrębie folderu, ←/→ do sąsiedniej kolumny (albo folderu). */
export async function arrangeItem(id, dir) {
  const n = bm.get(id);
  if (!n || !canArrange(n, dir)) return false;
  if (laneCanArrange(n, dir) != null) {
    const ok = await laneArrange(id, dir);
    if (ok) ui.focusId = id;
    return ok;
  }
  const parent = bm.get(n.parentId);
  if (dir === 'up' || dir === 'down') {
    const i = parent.children.findIndex((c) => c.id === id);
    // Chrome liczy indeks sprzed wyjęcia elementu – w dół trzeba +2
    await chrome.bookmarks.move(id, { parentId: parent.id, index: dir === 'up' ? i - 1 : i + 2 });
    if (ws().sort.mode !== 'manual') toast('Kolejność zmieniona – widać ją przy sortowaniu ręcznym.', { icon: 'sort', timeout: 3000 });
  } else {
    const target = ws().view === 'board' ? neighbourSection(id, dir) : neighbourFolder(n, dir);
    if (!target) return false;
    const undo = undoableMove(n);
    await chrome.bookmarks.move(id, { parentId: target });
    toast(`Przeniesiono do „${bm.folderTitle(bm.get(target))}”`, { icon: dir === 'left' ? 'arrowLeft' : 'arrowRight', action: undo, timeout: 3000 });
  }
  markAnim('flash:' + id);
  ui.focusId = id;
  return true;
}

function undoableMove(n) {
  const orig = { parentId: n.parentId, index: n.index };
  return undoable('przeniesienie', async () => {
    await chrome.bookmarks.move(n.id, orig);
    markAnim('flash:' + n.id);
  });
}

/** Różdżka: porządkuje nazwę (licznik „(3)”, nazwa strony na końcu, zbędne spacje). */
export function magicTitle(title, url) {
  let t = shortenTitle(title || '', url || '');
  t = t.replace(/\s+/g, ' ').replace(/^[\s|·•\-–—:]+|[\s|·•\-–—:]+$/g, '').trim();
  if (!t && url) t = domain(url);
  return t;
}

/* ---------------- Okienko ---------------- */

export function itemPopover(node, anchor, { focus = false } = {}) {
  const id = node.id;
  const isF = !node.url;
  const root = bm.isRootLevel(node);
  let p;
  let tagEdit = false;

  /* --- nazwa i adres (pola żyją przez cały czas otwarcia, nie są przerysowywane) --- */
  const title = h('input', {
    class: 'input ip-title',
    value: isF ? bm.folderTitle(node) : node.title || '',
    placeholder: isF ? 'Nazwa folderu' : 'Nazwa zakładki',
    spellcheck: 'false',
  });
  const url = isF ? null : h('input', { class: 'input ip-url', value: node.url, spellcheck: 'false', placeholder: 'https://…' });
  for (const inp of [title, url].filter(Boolean)) {
    inp.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); save(); p.close(); }
      e.stopPropagation(); // nie odpalaj skrótów okienka podczas pisania
      if (e.key === 'Escape') p.close();
    });
  }

  function save() {
    const t = title.value.trim();
    if (root) {
      // folderów głównych przeglądarki nie da się przemianować – trzymamy własną nazwę
      if (t !== bm.folderTitle(node)) setMeta(id, { name: t && t !== node.title ? t : null });
      return;
    }
    const ch = {};
    if (t && t !== node.title) ch.title = t;
    if (url) {
      const u = normalizeUrl(url.value.trim());
      if (u && u !== node.url) ch.url = u;
    }
    if (Object.keys(ch).length) {
      chrome.bookmarks.update(id, ch).then(() => markAnim('flash:' + id)).catch((e) => toast('Nie udało się zapisać: ' + e.message));
      Object.assign(node, ch);
    }
  }

  const wand = isF ? null : h('button', {
    class: 'icon-btn boxed ip-wand',
    'data-tip': 'Uporządkuj nazwę (usuń licznik i nazwę strony)',
    onClick: () => {
      const before = title.value;
      const after = magicTitle(before, url.value);
      if (after === before) {
        toast('Nazwa jest już czysta ✨', { icon: 'wand', timeout: 2000 });
      } else {
        title.value = after;
        save();
      }
      wand.classList.remove('zap');
      void wand.offsetWidth;
      wand.classList.add('zap');
    },
  }, icon('wand', 18));

  const iconBtn = h('button', { class: 'icon-btn boxed ip-icon', 'data-tip': 'Ikona (emoji lub obrazek)', onClick: () => { save(); nodeIconPicker(id); } });
  const paintIcon = () => iconBtn.replaceChildren(getMeta(id).icon ? nodeIcon(bm.get(id) || node, 20) : isF ? icon('folder', 19) : nodeIcon(node, 20));
  paintIcon();

  const copyBtn = isF ? null : h('button', {
    class: 'icon-btn boxed ip-copy',
    'data-tip': `Kopiuj link (${MOD}C)`,
    onClick: () => copyLink(),
  }, icon('copy', 17));

  async function copyLink() {
    await copyText(url.value.trim() || node.url);
    copyBtn.replaceChildren(icon('check', 17));
    copyBtn.classList.add('done');
    setTimeout(() => { copyBtn.replaceChildren(icon('copy', 17)); copyBtn.classList.remove('done'); }, 1200);
  }

  const moreItems = () => isF
    ? [
        { icon: 'external', label: `Otwórz wszystkie (${bm.countIn(node)})`, run: () => openAllIn(id) },
        { icon: 'windowNew', label: 'Otwórz wszystkie w nowym oknie', run: () => openAllIn(id, { newWindow: true }) },
        { icon: 'copy', label: 'Kopiuj jako drzewo (Markdown)', run: async () => { await copyText(treeText([node])); toast('Skopiowano jako drzewo', { icon: 'check', timeout: 2000 }); } },
        '-',
        { icon: 'bookmarkPlus', label: 'Nowa zakładka tutaj…', run: () => newBookmarkDialog(id) },
        { icon: 'folderPlus', label: 'Nowy podfolder…', run: () => newFolderDialog(id) },
        '-',
        { icon: 'sort', label: 'Sortuj A→Z', run: () => sortFolder(id, 'name') },
        { icon: 'sort', label: 'Sortuj według strony', run: () => sortFolder(id, 'site') },
        { icon: 'sort', label: 'Sortuj według daty', run: () => sortFolder(id, 'date') },
        '-',
        { icon: 'checkSquare', label: 'Zaznacz', run: () => { ui.selectMode = true; toggleSelect(id); } },
      ]
    : [
        { icon: 'external', label: 'Otwórz w nowej karcie', run: () => { bm.recordVisit(id); bm.openUrl(node.url, 'tab'); } },
        { icon: 'arrowDown', label: 'Otwórz w tle', run: () => bm.openUrl(node.url, 'bg') },
        { icon: 'windowNew', label: 'Otwórz w nowym oknie', run: () => bm.openUrl(node.url, 'window') },
        { icon: 'incognito', label: 'Otwórz w trybie prywatnym', run: () => bm.openUrl(node.url, 'incognito') },
        '-',
        { icon: 'link', label: 'Kopiuj jako Markdown', run: async () => { await copyText(`[${node.title || domain(node.url)}](${node.url})`); toast('Skopiowano jako Markdown', { icon: 'check', timeout: 2000 }); } },
        { icon: 'copy', label: 'Kopiuj nazwę i link', run: async () => { await copyText(`${node.title}\n${node.url}`); toast('Skopiowano', { icon: 'check', timeout: 2000 }); } },
        { icon: 'sparkles', label: 'Wyczyść link ze śledzenia', disabled: cleanUrl(node.url) === node.url, run: () => { url.value = cleanUrl(node.url); save(); toast('Usunięto parametry śledzące', { icon: 'sparkles', timeout: 2500 }); } },
        '-',
        { icon: 'checkSquare', label: 'Zaznacz', run: () => { ui.selectMode = true; toggleSelect(id); } },
      ];
  const moreBtn = h('button', { class: 'icon-btn boxed ip-more', 'data-tip': 'Więcej', onClick: (e) => openMenu(e.currentTarget, moreItems(), { keep: true, placement: 'bottom-end' }) }, icon('chevronDown', 16));

  const head = h('div', { class: 'ip-head' },
    h('div', { class: 'ip-line' }, title, wand, iconBtn),
    isF
      ? h('div', { class: 'ip-line' },
          h('button', { class: 'btn grow ip-openall', onClick: () => { p.close(); openAllIn(id); } }, icon('external', 15), `Otwórz wszystkie`, h('span', { class: 'muted' }, String(bm.countIn(node)))),
          moreBtn)
      : h('div', { class: 'ip-line ip-urlline' }, url, h('div', { class: 'ip-join' }, copyBtn, moreBtn)));

  /* --- część przerysowywana po każdej zmianie --- */
  const dyn = h('div', { class: 'ip-dyn' });

  function tile(ic, label, { active, onClick, kbd, tip, disabled } = {}) {
    return h('button', { class: ['ip-btn', active && 'on'], disabled, 'data-tip': tip, 'data-k': ic, onClick }, icon(ic, 17), h('span', null, label), kbd ? h('kbd', null, kbd) : null);
  }

  function paint() {
    const cur = bm.get(id) || node;
    const m = getMeta(id);
    const pinned = S.global.pinned.includes(id);
    const rem = !isF && reminderFor(id);
    const remember = isF
      ? [
          tile('comment', m.comment ? 'Komentarz ✓' : 'Komentarz', { active: !!m.comment, tip: m.comment || 'Notatka do folderu', onClick: () => { save(); commentDialog(id); } }),
          tile('pin', pinned ? 'Przypięty' : 'Przypnij', { active: pinned, kbd: 'P', onClick: () => { togglePin(id); paint(); } }),
          tile('bookmarkPlus', 'Nowa zakładka', { onClick: () => { save(); newBookmarkDialog(id); } }),
          tile('folderPlus', 'Podfolder', { onClick: () => { save(); newFolderDialog(id); } }),
        ]
      : [
          tile('star', m.fav ? 'W ulubionych' : 'Ulubione', { active: !!m.fav, kbd: 'F', onClick: () => { toggleFav(id); paint(); } }),
          tile('comment', m.comment ? 'Komentarz ✓' : 'Komentarz', { active: !!m.comment, tip: m.comment || 'Notatka do zakładki', onClick: () => { save(); commentDialog(id); } }),
          tile('bell', rem ? 'Przypomnienie ✓' : 'Przypomnij', { active: !!rem, tip: rem ? new Date(rem.when).toLocaleString('pl-PL') : 'Powiadomienie o wybranej porze', onClick: () => { save(); reminderDialog({ title: cur.title, url: cur.url, bookmarkId: id }); } }),
          tile('pin', pinned ? 'Przypięta' : 'Przypnij', { active: pinned, kbd: 'P', onClick: () => { togglePin(id); paint(); } }),
        ];

    // tagi przypisane + dodawanie inline
    const mine = (m.tags || []).map((t) => S.tags.find((x) => x.id === t)).filter(Boolean);
    const tagRow = h('div', { class: 'chips ip-tags' },
      mine.map((t) => tagChip(t, { active: true, small: true, onClick: () => { setMeta(id, { tags: (getMeta(id).tags || []).filter((x) => x !== t.id) }); paint(); } })),
      tagEdit ? null : h('button', { class: 'chip small dashed', onClick: () => { tagEdit = true; paint(); setTimeout(() => dyn.querySelector('.ip-taginput')?.focus(), 0); } }, icon('plus', 12), 'Tag'));
    let tagBox = null;
    if (tagEdit) {
      const others = S.tags.filter((t) => !(m.tags || []).includes(t.id));
      const inp = h('input', { class: 'input sm ip-taginput', placeholder: 'Nazwa tagu i Enter…' });
      const addTag = (name) => {
        const n = name.trim().replace(/^#/, '');
        if (!n) return;
        let t = S.tags.find((x) => x.name.toLowerCase() === n.toLowerCase());
        if (!t) {
          t = { id: uid(), name: n, color: FOLDER_COLORS[(S.tags.length * 3) % FOLDER_COLORS.length] };
          S.tags.push(t);
          commit('tags', { render: false });
        }
        setMeta(id, { tags: [...new Set([...(getMeta(id).tags || []), t.id])] });
        paint();
        setTimeout(() => dyn.querySelector('.ip-taginput')?.focus(), 0);
      };
      inp.addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.key === 'Enter') { e.preventDefault(); addTag(inp.value); }
        if (e.key === 'Escape') { e.preventDefault(); tagEdit = false; paint(); }
      });
      tagBox = h('div', { class: 'ip-tagedit' }, inp,
        others.length ? h('div', { class: 'chips' }, others.map((t) => tagChip(t, { small: true, onClick: () => addTag(t.name) }))) : null);
    }

    const arrows = h('div', { class: 'seg ip-arrows' },
      [['up', 'chevronUp', 'Wyżej'], ['down', 'chevronDown', 'Niżej'], ['left', 'chevronLeft', ws().view === 'board' ? 'Do kolumny po lewej' : 'Do poprzedniego folderu'], ['right', 'chevronRight', ws().view === 'board' ? 'Do kolumny po prawej' : 'Do następnego folderu']]
        .map(([d, ic, tip]) => h('button', {
          class: 'seg-btn',
          disabled: !canArrange(cur, d),
          'data-tip': tip + ' (strzałka)',
          onClick: async () => { save(); if (await arrangeItem(id, d)) setTimeout(paint, 120); },
        }, icon(ic, 16))));

    const hidden = !!m.hidden;
    dyn.replaceChildren(
      h('div', { class: 'ip-sep' }),
      h('div', { class: 'ip-label' }, isF ? 'Folder' : 'Zapamiętaj'),
      h('div', { class: 'ip-grid' }, remember),
      h('div', { class: 'ip-sep' }),
      h('div', { class: 'ip-label' }, 'Kolor i tagi'),
      colorDots(FOLDER_COLORS, m.color || '', (c) => { setMeta(id, { color: c }); paint(); }, { none: true, custom: true }),
      tagRow,
      tagBox,
      root ? null : [
        h('div', { class: 'ip-sep' }),
        h('div', { class: 'ip-label' }, 'Ułóż'),
        h('div', { class: 'ip-line' }, arrows,
          h('button', { class: 'btn grow ip-move', onClick: () => { save(); p.close(); moveDialog([id]); } }, icon('move', 16), h('span', { class: 'grow', style: { textAlign: 'left' } }, 'Przenieś do…'), h('kbd', null, 'M'))),
      ],
      h('div', { class: 'ip-foot' },
        h('button', { class: 'btn ip-hide', disabled: root, onClick: () => { save(); p.close(); setHidden([id], !hidden); } },
          icon(hidden ? 'eye' : 'eyeOff', 16), h('span', { class: 'grow', style: { textAlign: 'left' } }, hidden ? 'Pokaż' : 'Ukryj'), h('kbd', null, 'H')),
        h('button', { class: 'btn danger ip-del', disabled: root, onClick: () => { p.close(); deleteWithUndo([id]); } },
          icon('trash', 16), h('span', { class: 'grow', style: { textAlign: 'left' } }, 'Usuń'), h('kbd', null, 'Del'))));
    paintIcon();
  }
  paint();

  const box = h('div', { class: ['item-pop', isF && 'is-folder'], tabindex: -1 }, head, dyn);

  // skróty, gdy kursor nie jest w polu tekstowym
  box.addEventListener('keydown', (e) => {
    if (/INPUT|TEXTAREA/.test(e.target.tagName)) return;
    const k = e.key;
    const arrowsMap = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' };
    let handled = true;
    if (arrowsMap[k] && !e.target.closest('.menu')) {
      if (!root) arrangeItem(id, arrowsMap[k]).then((ok) => ok && setTimeout(paint, 120));
    } else if (k === 'Delete' || k === 'Backspace') { if (!root) { p.close(); deleteWithUndo([id]); } }
    else if (k.toLowerCase() === 'h' && !e.metaKey && !e.ctrlKey) { if (!root) { p.close(); setHidden([id], !getMeta(id).hidden); } }
    else if (k.toLowerCase() === 'm' && !e.metaKey && !e.ctrlKey) { if (!root) { p.close(); moveDialog([id]); } }
    else if (k.toLowerCase() === 'f' && !e.metaKey && !e.ctrlKey && !isF) { toggleFav(id); paint(); }
    else if (k.toLowerCase() === 'p' && !e.metaKey && !e.ctrlKey) { togglePin(id); paint(); }
    else if (k.toLowerCase() === 'c' && (e.metaKey || e.ctrlKey) && !isF && !String(getSelection())) { copyLink(); }
    else handled = false;
    if (handled) { e.preventDefault(); e.stopPropagation(); }
  });

  p = popover(anchor, box, { placement: 'bottom-start', className: 'pop-item', onClose: save });
  if (focus) requestAnimationFrame(() => box.focus({ preventScroll: true }));
  return p;
}


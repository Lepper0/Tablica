// Kopie zapasowe: eksport/import pliku, codzienne zrzuty, kopia do folderu na dysku, eksport zakładek HTML.

import { S, STORAGE_KEYS, commit } from '../lib/store.js';
import * as bm from '../lib/bm.js';
import { download, escapeHtml, idbGet, idbSet, idbDel, pickFile } from '../lib/util.js';
import { confirmDialog, toast } from './kit.js';
import { canPickFolder, noPickerMessage } from '../lib/update.js';

export async function collectData() {
  const data = await chrome.storage.local.get(STORAGE_KEYS);
  return { app: 'tablica', version: 2, exportedAt: Date.now(), data };
}

const fileName = () => `tablica-kopia-${new Date().toISOString().slice(0, 10)}.json`;

export async function exportBackup() {
  const payload = await collectData();
  download(fileName(), JSON.stringify(payload, null, 2));
  S.global.backup.lastExport = Date.now();
  commit('global');
  toast('Zapisano plik kopii', { icon: 'check' });
}

async function applyData(data) {
  // obrazki tła zostają, jeśli kopia ich nie zawiera (np. dzienne zrzuty)
  // obrazki tła i kalendarze zostają, jeśli kopia ich nie zawiera (np. dzienne zrzuty)
  await chrome.storage.local.remove(STORAGE_KEYS.filter((k) => !['images', 'calendars'].includes(k) || k in data));
  await chrome.storage.local.set(data);
  // przypomnienia → alarmy
  const now = Date.now();
  for (const r of data.reminders || []) if (!r.done) chrome.alarms.create('rem:' + r.id, { when: Math.max(r.when, now + 2000) });
  location.reload();
}

export async function importBackup() {
  const f = await pickFile('application/json,.json');
  if (!f) return;
  let payload;
  try {
    payload = JSON.parse(await f.text());
  } catch {
    return toast('To nie jest prawidłowy plik kopii.');
  }
  const data = payload?.data || payload;
  if (!data || typeof data !== 'object' || !('global' in data || 'workspaces' in data)) return toast('Ten plik nie wygląda na kopię Tablicy.');
  const ok = await confirmDialog({
    title: 'Przywrócić kopię?',
    message: `Obecne ustawienia, przestrzenie, notatki, tagi, przypomnienia i sesje zostaną zastąpione danymi z pliku${payload.exportedAt ? ' z ' + new Date(payload.exportedAt).toLocaleString('pl-PL') : ''}. Zakładek to nie dotyczy.`,
    ok: 'Przywróć',
    danger: true,
  });
  if (ok) await applyData(data);
}

export async function listSnapshots() {
  const { snapshots = [] } = await chrome.storage.local.get('snapshots');
  return snapshots;
}

export async function takeSnapshot() {
  const snaps = await listSnapshots();
  const { data } = await collectData();
  snaps.unshift({ at: Date.now(), data });
  await chrome.storage.local.set({ snapshots: snaps.slice(0, 7) });
  toast('Zrobiono zrzut', { icon: 'check' });
}

export async function restoreSnapshot(snap) {
  const ok = await confirmDialog({ title: 'Przywrócić zrzut?', message: `Stan z ${new Date(snap.at).toLocaleString('pl-PL')} zastąpi obecne dane (bez zakładek).`, ok: 'Przywróć', danger: true });
  if (ok) await applyData(snap.data);
}

/* ---------------- Folder kopii na dysku ---------------- */

export async function mirrorHandle() {
  return idbGet('mirrorDir');
}

export async function chooseMirrorFolder() {
  if (!canPickFolder()) return toast(noPickerMessage(), { timeout: 15000 });
  try {
    const dir = await window.showDirectoryPicker({ id: 'tablica-backup', mode: 'readwrite' });
    await idbSet('mirrorDir', dir);
    S.global.backup.mirror = true;
    commit('global');
    await writeMirror(true);
  } catch (e) {
    if (e.name !== 'AbortError') toast('Nie udało się wybrać folderu: ' + e.message);
  }
}

export async function forgetMirrorFolder() {
  await idbDel('mirrorDir');
  S.global.backup.mirror = false;
  commit('global');
}

/** Zapisuje kopię do wybranego folderu. interactive=true może poprosić o zgodę. */
export async function writeMirror(interactive = false) {
  const dir = await mirrorHandle();
  if (!dir) return false;
  let perm = await dir.queryPermission({ mode: 'readwrite' });
  if (perm !== 'granted' && interactive) perm = await dir.requestPermission({ mode: 'readwrite' });
  if (perm !== 'granted') return false;
  const payload = await collectData();
  const fh = await dir.getFileHandle(fileName(), { create: true });
  const wr = await fh.createWritable();
  await wr.write(JSON.stringify(payload, null, 2));
  await wr.close();
  // zostaw 10 najnowszych plików
  const files = [];
  for await (const [name] of dir.entries()) if (/^tablica-kopia-.*\.json$/.test(name)) files.push(name);
  files.sort().reverse().slice(10).forEach((n) => dir.removeEntry(n).catch(() => {}));
  S.global.backup.lastMirror = Date.now();
  commit('global', { render: false });
  if (interactive) toast('Zapisano kopię w folderze', { icon: 'check' });
  return true;
}

/** Automatycznie przy otwarciu nowej karty (najwyżej raz na ~20 godzin). */
export async function autoMirror() {
  if (!S.global.backup.mirror) return;
  if (Date.now() - (S.global.backup.lastMirror || 0) < 20 * 36e5) return;
  try {
    await writeMirror(false);
  } catch (e) {
    console.warn('Kopia do folderu nie powiodła się', e);
  }
}

/* ---------------- Zakładki jako HTML (format wszystkich przeglądarek) ---------------- */

export function exportBookmarksHtml() {
  const lines = ['<!DOCTYPE NETSCAPE-Bookmark-file-1>', '<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8">', '<TITLE>Bookmarks</TITLE>', '<H1>Bookmarks</H1>', '<DL><p>'];
  const ts = (n) => Math.floor((n.dateAdded || Date.now()) / 1000);
  (function walk(node, ind) {
    for (const c of node.children || []) {
      if (c.url) lines.push(`${ind}<DT><A HREF="${escapeHtml(c.url)}" ADD_DATE="${ts(c)}">${escapeHtml(c.title || c.url)}</A>`);
      else {
        lines.push(`${ind}<DT><H3 ADD_DATE="${ts(c)}">${escapeHtml(c.title)}</H3>`, `${ind}<DL><p>`);
        walk(c, ind + '    ');
        lines.push(`${ind}</DL><p>`);
      }
    }
  })(bm.B.root, '    ');
  lines.push('</DL><p>');
  download(`zakladki-${new Date().toISOString().slice(0, 10)}.html`, lines.join('\n'), 'text/html');
  toast('Wyeksportowano zakładki', { icon: 'check' });
}

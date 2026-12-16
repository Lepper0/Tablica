// Aktualizacja z GitHuba: sprawdzanie najnowszego wydania, pobranie paczki ZIP
// i podmiana plików w folderze, z którego Tablica jest załadowana („Załaduj rozpakowane”).
// Rozszerzenie nie może samo pisać do swojego folderu – użytkownik raz wskazuje ten folder
// (File System Access API), a Tablica pamięta go w IndexedDB.

import { idbGet, idbSet, idbDel } from './util.js';

export const REPO = 'Lepper0/Tablica';
export const REPO_URL = 'https://github.com/' + REPO;
const API = 'https://api.github.com';
/** Opcjonalne uprawnienie: zapytania do GitHuba i pobranie paczki (przekierowanie na codeload). */
export const ORIGINS = ['https://api.github.com/*', 'https://codeload.github.com/*'];
const STATE_KEY = 'updateState';  // { lastCheck, latest: { version, tag, notes, url, date }, error }
const DIR_KEY = 'appDir';
const GIT_OK_KEY = 'appDirGitOk';  // użytkownik potwierdził aktualizację folderu z .git

export class UpdateError extends Error {}
/** Folder jest repozytorium Git (ma ukryty folder .git) – aktualizacja możliwa po potwierdzeniu. */
export class GitFolderError extends UpdateError {}

export const currentVersion = () => chrome.runtime.getManifest().version;

/** Porównanie wersji „1.2.3” (z „v” lub bez): >0 gdy a nowsza. */
export function cmpVersions(a, b) {
  const pa = String(a).replace(/^v/i, '').split('.').map((x) => parseInt(x, 10) || 0);
  const pb = String(b).replace(/^v/i, '').split('.').map((x) => parseInt(x, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length, 3); i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}

/** Aktualizacja z GitHuba ma sens tylko dla wersji załadowanej z folderu (nie ze sklepu). */
export async function isUnpacked() {
  try {
    const me = await chrome.management.getSelf();
    return me.installType === 'development';
  } catch {
    return true;
  }
}

export async function getState() {
  const { [STATE_KEY]: s } = await chrome.storage.local.get(STATE_KEY);
  return s || { lastCheck: 0, latest: null, error: '' };
}

async function setState(patch) {
  const s = { ...(await getState()), ...patch };
  await chrome.storage.local.set({ [STATE_KEY]: s });
  return s;
}

export const hasAccess = () => chrome.permissions.contains({ origins: ORIGINS }).catch(() => false);

/** Wersja z manifest.json na dysku – różna od działającej, gdy pliki podmieniono bez przeładowania. */
export async function diskVersion() {
  try {
    return (await (await fetch(chrome.runtime.getURL('manifest.json'), { cache: 'no-store' })).json()).version;
  } catch {
    return null;
  }
}

/** Uprawnienie do GitHuba z manifestu, który faktycznie działa (bez przeładowania go tam nie ma). */
const accessDeclared = () => (chrome.runtime.getManifest().optional_host_permissions || []).some((o) => o.includes('api.github.com'));

/** Prośba o dostęp do GitHuba (wymaga kliknięcia). Rzuca UpdateError z wyjaśnieniem, gdy się nie da. */
export async function askAccess() {
  if (!accessDeclared()) throw new UpdateError('Przeładuj Tablicę, żeby włączyć aktualizacje (przycisk „Przeładuj” wyżej albo ↻ przy Tablicy w ustawieniach rozszerzeń).');
  let ok;
  try {
    ok = await chrome.permissions.request({ origins: ORIGINS });
  } catch (e) {
    throw new UpdateError('Przeglądarka nie pozwoliła poprosić o dostęp: ' + e.message);
  }
  if (!ok) throw new UpdateError('Bez dostępu do GitHuba nie da się sprawdzić ani pobrać nowej wersji.');
  return true;
}

/** Przeładowanie rozszerzenia z plików na dysku; po nim otworzy się nowa karta z „Co nowego”. */
export async function reloadFromDisk(notes = '') {
  const to = await diskVersion();
  if (to) await chrome.storage.local.set({ justUpdated: { from: currentVersion(), to, notes, at: Date.now() } });
  chrome.runtime.reload();
}

/** Czy przeglądarka pozwala wybrać folder (Brave domyślnie nie pozwala). */
export const canPickFolder = () => typeof window.showDirectoryPicker === 'function';
export const isBrave = () => !!navigator.brave;
export const FS_FLAG = 'brave://flags/#file-system-access-api';

export function noPickerMessage() {
  return isBrave()
    ? `Brave ma domyślnie wyłączony wybór folderów. Otwórz ${FS_FLAG}, ustaw „File System Access API” na Enabled i uruchom przeglądarkę ponownie.`
    : 'Ta przeglądarka nie pozwala wybrać folderu.';
}

async function gh(path) {
  let r;
  try {
    r = await fetch(API + path, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
  } catch {
    throw new UpdateError('Brak połączenia z GitHubem.');
  }
  if (r.status === 404) throw new UpdateError('Nie znaleziono wydań Tablicy na GitHubie (repozytorium jest prywatne albo nie ma jeszcze żadnego wydania).');
  if (r.status === 403 || r.status === 429) throw new UpdateError('GitHub chwilowo ogranicza liczbę zapytań – spróbuj za godzinę.');
  if (!r.ok) throw new UpdateError('GitHub odpowiedział błędem ' + r.status + '.');
  return r;
}

/** Sprawdza najnowsze wydanie. Zwraca { version, tag, notes, url, date, newer }. */
export async function checkForUpdate() {
  try {
    const rel = await (await gh(`/repos/${REPO}/releases/latest`)).json();
    const latest = {
      version: String(rel.tag_name || '').replace(/^v/i, ''),
      tag: rel.tag_name,
      notes: rel.body || '',
      url: rel.html_url,
      date: rel.published_at,
    };
    await setState({ lastCheck: Date.now(), latest, error: '' });
    return { ...latest, newer: cmpVersions(latest.version, currentVersion()) > 0 };
  } catch (e) {
    await setState({ lastCheck: Date.now(), error: e.message });
    throw e;
  }
}

/* ---------------- Folder Tablicy ---------------- */

export const getFolder = () => idbGet(DIR_KEY);
export const forgetFolder = () => Promise.all([idbDel(DIR_KEY), idbDel(GIT_OK_KEY)]);

async function readText(dir, name) {
  const fh = await dir.getFileHandle(name);
  return (await fh.getFile()).text();
}

/**
 * Upewnia się, że wskazany folder to dokładnie ta Tablica, która właśnie działa.
 * Folder z .git przechodzi tylko z allowGit (po potwierdzeniu użytkownika).
 */
export async function verifyFolder(dir, allowGit = false) {
  let disk;
  try {
    disk = await readText(dir, 'manifest.json');
  } catch {
    throw new UpdateError(`W folderze „${dir.name}” nie ma pliku manifest.json. Wskaż folder, w którym leży Tablica (ten sam, który wybrano przy „Załaduj rozpakowane”).`);
  }
  const mine = await (await fetch(chrome.runtime.getURL('manifest.json'), { cache: 'no-store' })).text();
  if (disk.replace(/\r\n/g, '\n') !== mine.replace(/\r\n/g, '\n')) {
    throw new UpdateError(`Folder „${dir.name}” zawiera inną Tablicę niż ta, która działa. Wskaż folder, z którego Tablica jest załadowana w ustawieniach rozszerzeń.`);
  }
  if (!allowGit) {
    let isGit = true;
    try { await dir.getDirectoryHandle('.git'); } catch { isGit = false; }
    if (isGit) throw new GitFolderError(`W folderze „${dir.name}” jest ukryty folder .git, więc wygląda na repozytorium Git (np. z git clone albo GitHub Desktop). Jeśli nie aktualizujesz go Gitem, możesz spokojnie aktualizować przyciskiem.`);
  }
}

/** Zgoda na aktualizację folderu z .git (zapamiętana razem z folderem). */
export const gitAllowed = async () => !!(await idbGet(GIT_OK_KEY));
export const allowGit = () => idbSet(GIT_OK_KEY, true);

/**
 * Okno wyboru folderu (wymaga kliknięcia). Zapamiętuje folder tylko, gdy to właściwa Tablica.
 * confirmGit(message) – pytanie, czy aktualizować folder z .git (zwraca true/false).
 */
export async function chooseFolder(confirmGit = async () => false) {
  if (!canPickFolder()) throw new UpdateError(noPickerMessage());
  const dir = await window.showDirectoryPicker({ id: 'tablica-app', mode: 'readwrite' });
  let git = false;
  try {
    await verifyFolder(dir);
  } catch (e) {
    if (!(e instanceof GitFolderError)) throw e;
    if (!(await confirmGit(e.message))) throw new UpdateError('Nie zapamiętano folderu.');
    git = true;
  }
  await idbSet(DIR_KEY, dir);
  if (git) await allowGit(); else await idbDel(GIT_OK_KEY);
  return dir;
}

/** Zgoda na zapis do folderu – po restarcie przeglądarki trzeba ją potwierdzić (kliknięciem). */
export async function folderPermission(dir, ask = false) {
  let p = await dir.queryPermission({ mode: 'readwrite' });
  if (p !== 'granted' && ask) p = await dir.requestPermission({ mode: 'readwrite' });
  return p === 'granted';
}

/* ---------------- Paczka ZIP ---------------- */

async function inflateRaw(bytes) {
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Minimalny czytnik ZIP (bez szyfrowania i ZIP64): Map ścieżka → Uint8Array. */
export async function unzip(buffer) {
  const u8 = new Uint8Array(buffer);
  const dv = new DataView(buffer);
  let e = u8.length - 22;
  while (e >= 0 && dv.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new UpdateError('Paczka jest uszkodzona (brak spisu plików).');
  const count = dv.getUint16(e + 10, true);
  let p = dv.getUint32(e + 16, true);
  const dec = new TextDecoder();
  const out = new Map();
  for (let i = 0; i < count; i++) {
    if (dv.getUint32(p, true) !== 0x02014b50) throw new UpdateError('Paczka jest uszkodzona (zły spis plików).');
    const method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true);
    const nlen = dv.getUint16(p + 28, true);
    const xlen = dv.getUint16(p + 30, true);
    const clen = dv.getUint16(p + 32, true);
    const off = dv.getUint32(p + 42, true);
    const name = dec.decode(u8.subarray(p + 46, p + 46 + nlen));
    p += 46 + nlen + xlen + clen;
    if (name.endsWith('/')) continue;
    if (dv.getUint32(off, true) !== 0x04034b50) throw new UpdateError('Paczka jest uszkodzona (plik ' + name + ').');
    const start = off + 30 + dv.getUint16(off + 26, true) + dv.getUint16(off + 28, true);
    const data = u8.subarray(start, start + csize);
    if (method === 0) out.set(name, data.slice());
    else if (method === 8) out.set(name, await inflateRaw(data));
    else throw new UpdateError('Nieznany sposób kompresji w paczce.');
  }
  return out;
}

/** Ścieżki w paczce GitHuba zaczynają się od folderu „Wlasciciel-Repo-sha/” – zdejmuje go. */
function stripTopFolder(files) {
  const tops = new Set([...files.keys()].map((n) => n.split('/')[0]));
  if (tops.size !== 1 || [...files.keys()].some((n) => !n.includes('/'))) return files;
  const out = new Map();
  for (const [n, d] of files) out.set(n.slice(n.indexOf('/') + 1), d);
  return out;
}

const SAFE_PATH = /^(?!.*(^|\/)\.\.?(\/|$))[\w .()+-]+(\/[\w .()+-]+)*$/;

/** Pobiera paczkę wydania i sprawdza ją w całości, zanim cokolwiek zostanie zapisane. */
async function fetchPackage(latest) {
  const r = await gh(`/repos/${REPO}/zipball/${encodeURIComponent(latest.tag)}`);
  const files = stripTopFolder(await unzip(await r.arrayBuffer()));
  for (const n of files.keys()) if (!SAFE_PATH.test(n)) throw new UpdateError('Paczka zawiera nieprawidłową ścieżkę: ' + n);
  const mf = files.get('manifest.json');
  if (!mf) throw new UpdateError('W paczce brakuje pliku manifest.json.');
  let manifest;
  try { manifest = JSON.parse(new TextDecoder().decode(mf)); } catch { throw new UpdateError('Plik manifest.json w paczce jest uszkodzony.'); }
  if (manifest.name !== chrome.runtime.getManifest().name) throw new UpdateError('Paczka nie zawiera Tablicy.');
  if (cmpVersions(manifest.version, currentVersion()) <= 0) throw new UpdateError(`Paczka ma wersję ${manifest.version}, a zainstalowana jest ${currentVersion()}.`);
  const needed = [manifest.chrome_url_overrides?.newtab, manifest.background?.service_worker].filter(Boolean);
  for (const n of needed) if (!files.has(n)) throw new UpdateError('W paczce brakuje pliku ' + n + '.');
  return { files, manifest };
}

/** Wykonuje fn dla elementów, najwyżej `limit` naraz. */
async function pool(items, limit, fn) {
  let i = 0;
  const worker = async () => {
    while (i < items.length) await fn(items[i++]);
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

/** Podfoldery tworzone raz, także gdy kilka zapisów naraz prosi o ten sam folder. */
const dirCache = new WeakMap();
function subdir(parent, name) {
  let m = dirCache.get(parent);
  if (!m) dirCache.set(parent, (m = new Map()));
  if (!m.has(name)) m.set(name, parent.getDirectoryHandle(name, { create: true }));
  return m.get(name);
}

async function writeFile(dir, path, data) {
  const parts = path.split('/');
  let d = dir;
  for (const seg of parts.slice(0, -1)) d = await subdir(d, seg);
  const fh = await d.getFileHandle(parts[parts.length - 1], { create: true });
  const w = await fh.createWritable();
  await w.write(data);
  await w.close();
}

/** Pliki programu, których nowa wersja już nie ma (tylko w folderach src, css, icons). */
async function staleFiles(dir, keep) {
  const out = [];
  async function walk(d, prefix) {
    for await (const [name, handle] of d.entries()) {
      const p = prefix + name;
      if (handle.kind === 'directory') await walk(handle, p + '/');
      else if (!keep.has(p)) out.push(p);
    }
  }
  for (const top of ['src', 'css', 'icons']) {
    try { await walk(await dir.getDirectoryHandle(top), top + '/'); } catch { /* brak folderu */ }
  }
  return out;
}

async function removeFile(dir, path) {
  const parts = path.split('/');
  let d = dir;
  for (const seg of parts.slice(0, -1)) d = await d.getDirectoryHandle(seg);
  await d.removeEntry(parts[parts.length - 1]);
}

/**
 * Instaluje wydanie `latest` do folderu Tablicy i przeładowuje rozszerzenie.
 * Zgodę na zapis (folderPermission(dir, true)) trzeba uzyskać wcześniej, w kliknięciu.
 */
export async function installUpdate(latest, onStep = () => {}) {
  const dir = await getFolder();
  if (!dir) throw new UpdateError('Najpierw wskaż folder Tablicy.');
  if (!(await folderPermission(dir))) throw new UpdateError('Brak zgody na zapis w folderze Tablicy.');
  await verifyFolder(dir, await gitAllowed());
  onStep('Pobieranie wersji ' + latest.version + '…');
  const { files, manifest } = await fetchPackage(latest);
  const from = currentVersion();
  // manifest.json na końcu: przerwany zapis zostawia starą wersję w manifeście.
  // Zapis równoległy: przeglądarka (zwłaszcza Brave) skanuje każdy zapisany .js/.html
  // i potrafi czekać na to kilka sekund na plik – po kolei trwałoby to minuty.
  const todo = [...files].filter(([path]) => path !== 'manifest.json');
  let done = 0;
  onStep(`Zapisywanie plików… 0/${todo.length}`);
  await pool(todo, 12, async ([path, data]) => {
    await writeFile(dir, path, data);
    onStep(`Zapisywanie plików… ${++done}/${todo.length}`);
  });
  for (const p of await staleFiles(dir, new Set(files.keys()))) await removeFile(dir, p).catch(() => {});
  await writeFile(dir, 'manifest.json', files.get('manifest.json'));
  await chrome.storage.local.set({ justUpdated: { from, to: manifest.version, notes: latest.notes, url: latest.url, at: Date.now() } });
  await setState({ latest: { ...latest }, error: '' });
  onStep('Ponowne uruchamianie…');
  setTimeout(() => chrome.runtime.reload(), 400);
}

/** Po aktualizacji: dane do okienka „Co nowego” (jednorazowo). */
export async function takeJustUpdated() {
  const { justUpdated } = await chrome.storage.local.get('justUpdated');
  if (!justUpdated) return null;
  await chrome.storage.local.remove('justUpdated');
  return justUpdated.to === currentVersion() ? justUpdated : null;
}

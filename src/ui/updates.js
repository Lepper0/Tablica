// Ustawienia → Aktualizacje, okienko „Co nowego” i codzienne sprawdzanie nowej wersji.

import { h } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { S, commit } from '../lib/store.js';
import { relTime } from '../lib/util.js';
import { modal, toggle, row, group, toast } from './kit.js';
import * as up from '../lib/update.js';

/* ---------------- Lista zmian (prosty Markdown z opisu wydania) ---------------- */

function inline(text) {
  // **pogrubienie** i `kod`; reszta jako zwykły tekst (bez HTML z zewnątrz)
  const out = [];
  const re = /\*\*([^*]+)\*\*|`([^`]+)`/g;
  let last = 0;
  let m;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(m[1] ? h('strong', null, m[1]) : h('code', null, m[2]));
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function notesView(md) {
  const box = h('div', { class: 'update-notes' });
  let list = null;
  for (const raw of String(md || '').split(/\r?\n/)) {
    const line = raw.trim();
    if (/^[-*] /.test(line)) {
      if (!list) box.append((list = h('ul')));
      list.append(h('li', null, inline(line.slice(2))));
      continue;
    }
    list = null;
    if (!line || line.startsWith('🤖')) continue;
    const hm = line.match(/^#{1,4}\s+(.*)$/);
    box.append(hm ? h('h4', null, inline(hm[1])) : h('p', null, inline(line)));
  }
  if (!box.childNodes.length) box.append(h('p', { class: 'muted' }, 'Brak opisu zmian.'));
  return box;
}

/* ---------------- Okienko „Co nowego” po aktualizacji ---------------- */

export async function showWhatsNew() {
  const info = await up.takeJustUpdated();
  if (!info) return;
  const m = modal({
    title: `Tablica ${info.to}`,
    subtitle: `Zaktualizowano z wersji ${info.from}`,
    width: 520,
    body: notesView(info.notes),
    footer: [
      info.url ? h('a', { class: 'btn ghost', href: info.url, target: '_blank', rel: 'noopener', style: { marginRight: 'auto' } }, icon('external', 15), 'Na GitHubie') : null,
      h('button', { class: 'btn primary', onClick: () => m.close() }, 'Super'),
    ],
  });
}

/* ---------------- Codzienne sprawdzanie ---------------- */

export async function autoCheck() {
  if (S.global.updates?.auto === false) return;
  if (!(await up.isUnpacked()) || !(await up.hasAccess())) return;
  const st = await up.getState();
  if (Date.now() - (st.lastCheck || 0) < 20 * 36e5) return;
  try {
    const r = await up.checkForUpdate();
    if (r.newer) {
      const { openSettings } = await import('./settings.js');
      toast(`Dostępna nowa wersja Tablicy: ${r.version}`, { icon: 'download', timeout: 12000, action: { label: 'Zobacz', run: () => openSettings('updates') } });
    }
  } catch (e) {
    console.warn('Sprawdzanie aktualizacji nie powiodło się', e);
  }
}

/* ---------------- Ustawienia → Aktualizacje ---------------- */

export function updatesSection(repaint) {
  const box = h('div', null, h('p', { class: 'muted' }, 'Wczytywanie…'));
  build(box, repaint);
  return box;
}

async function build(box, repaint) {
  const cur = up.currentVersion();
  if (!(await up.isUnpacked())) {
    box.replaceChildren(h('div', { class: 'backup-status' },
      h('span', { class: 'backup-ico' }, icon('check', 20)),
      h('div', { class: 'grow' }, h('strong', null, 'Wersja ' + cur), h('div', { class: 'caption' }, 'Ta Tablica pochodzi ze sklepu z rozszerzeniami – aktualizuje się sama.'))));
    return;
  }
  const [access, st, dir] = await Promise.all([up.hasAccess(), up.getState(), up.getFolder()]);
  const dirOk = dir ? await up.folderPermission(dir) : false;
  const latest = st.latest;
  const newer = latest && up.cmpVersions(latest.version, cur) > 0;
  const status = h('div', { class: 'caption' });
  let busy = false;

  const setBusy = (text) => {
    busy = !!text;
    status.textContent = text || '';
    box.querySelectorAll('button').forEach((b) => { b.disabled = busy; });
  };

  async function check() {
    if (busy) return;
    if (!(await up.hasAccess()) && !(await up.askAccess())) return toast('Bez dostępu do GitHuba nie da się sprawdzić wersji.');
    setBusy('Sprawdzanie…');
    try {
      const r = await up.checkForUpdate();
      toast(r.newer ? `Dostępna wersja ${r.version}` : 'Masz najnowszą wersję', { icon: r.newer ? 'download' : 'check' });
    } catch (e) {
      toast(e.message, { timeout: 8000 });
    }
    setBusy('');
    repaint();
  }

  async function pickFolder() {
    try {
      await up.chooseFolder();
      toast('Zapamiętano folder Tablicy', { icon: 'check' });
    } catch (e) {
      if (e.name !== 'AbortError') toast(e.message, { timeout: 9000 });
    }
    repaint();
  }

  async function install() {
    if (busy || !latest) return;
    let folder = await up.getFolder();
    if (!folder) {
      try { folder = await up.chooseFolder(); } catch (e) {
        if (e.name !== 'AbortError') toast(e.message, { timeout: 9000 });
        return repaint();
      }
    } else if (!(await up.folderPermission(folder, true))) {
      return toast('Bez zgody na zapis w folderze Tablicy nie da się zaktualizować.');
    }
    if (!(await up.hasAccess()) && !(await up.askAccess())) return toast('Bez dostępu do GitHuba nie da się pobrać nowej wersji.');
    try {
      await up.installUpdate(latest, setBusy);
    } catch (e) {
      setBusy('');
      toast('Aktualizacja nie powiodła się: ' + e.message, { timeout: 10000 });
      repaint();
    }
  }

  const head = h('div', { class: 'backup-status' },
    h('span', { class: 'backup-ico' }, icon(newer ? 'download' : 'check', 20)),
    h('div', { class: 'grow' },
      h('strong', null, newer ? `Dostępna wersja ${latest.version}` : 'Wersja ' + cur),
      h('div', { class: 'caption' },
        newer ? `Masz ${cur}.` + (latest.date ? ` Wydana ${relTime(new Date(latest.date).getTime())}.` : '')
          : st.lastCheck && !st.error ? `To najnowsza wersja · sprawdzono ${relTime(st.lastCheck)}` : 'Jeszcze nie sprawdzano'),
      status),
    h('div', { class: 'row-gap' },
      h('button', { class: ['btn', !newer && 'primary'], onClick: check }, icon('refresh', 15), 'Sprawdź'),
      newer ? h('button', { class: 'btn primary', onClick: install }, icon('download', 15), 'Aktualizuj') : null));

  box.replaceChildren(
    head,
    st.error ? h('p', { class: 'update-error' }, icon('info', 15), st.error) : null,
    newer ? group('Co nowego w ' + latest.version, null, [notesView(latest.notes)]) : null,
    group('Ustawienia', null, [
      row('Sprawdzaj automatycznie', 'Raz dziennie przy otwarciu nowej karty. Tablica pobiera tylko informację o najnowszej wersji z GitHuba – nic nie wysyła.',
        toggle(S.global.updates?.auto !== false, (v) => { S.global.updates = { ...(S.global.updates || {}), auto: v }; commit('global'); })),
      row('Dostęp do GitHuba', access ? 'Przyznany (api.github.com i codeload.github.com)' : 'Przeglądarka zapyta o niego przy pierwszym sprawdzeniu',
        access ? h('span', { class: 'chip ok' }, icon('check', 13), 'Jest') : h('button', { class: 'btn sm', onClick: () => up.askAccess().then(repaint) }, 'Zezwól')),
      row('Folder Tablicy', dir
        ? `Wybrany: „${dir.name}”.` + (dirOk ? '' : ' Po restarcie przeglądarki potwierdź zgodę na zapis przy aktualizacji.')
        : 'Folder, z którego Tablica jest załadowana („Załaduj rozpakowane”). Tam trafią nowe pliki – ustawienia i dane zostają.',
      h('div', { class: 'row-gap' },
        h('button', { class: 'btn sm', onClick: pickFolder }, icon('folder', 14), dir ? 'Zmień' : 'Wybierz folder'),
        dir ? h('button', { class: 'icon-btn sm', 'data-tip': 'Zapomnij folder', onClick: () => up.forgetFolder().then(repaint) }, icon('x', 14)) : null)),
    ]),
    h('details', { class: 'steps' },
      h('summary', null, 'Jak to działa'),
      h('ol', null,
        h('li', null, 'Tablica pyta GitHuba o najnowsze wydanie i pokazuje listę zmian.'),
        h('li', null, '„Aktualizuj” pobiera paczkę i najpierw sprawdza ją w całości – jeśli coś się nie zgadza, nic nie jest zmieniane.'),
        h('li', null, 'Nowe pliki trafiają do folderu Tablicy, a rozszerzenie samo się przeładowuje. Ustawienia, układ i notatki zostają.'),
        h('li', null, 'Kto ma Tablicę z „git clone”, aktualizuje ją poleceniem git pull.'))),
    h('p', { class: 'muted small' }, h('a', { href: up.REPO_URL + '/releases', target: '_blank', rel: 'noopener' }, 'Wszystkie wersje na GitHubie')));
}

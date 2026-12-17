// Okienka „Kod przenosin”: utworzenie kodu i wczytanie go na drugim komputerze.

import { h } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { fmtDateTime, copyText } from '../lib/util.js';
import { modal, toggle, toast } from './kit.js';
import * as tr from '../lib/transfer.js';

const fmtLen = (n) => n.toLocaleString('pl-PL');

function check(label, desc, value, onChange) {
  return h('label', { class: 'tx-opt' },
    toggle(value, onChange),
    h('span', null, h('strong', null, label), desc ? h('small', { class: 'muted' }, desc) : null));
}

/* ---------------- Utwórz kod ---------------- */

export function createCodeDialog() {
  const opts = { bookmarks: true, iconImages: true, bgImages: true };
  const pass = h('input', { class: 'input', type: 'password', placeholder: 'Hasło (opcjonalnie)', autocomplete: 'new-password' });
  const pass2 = h('input', { class: 'input', type: 'password', placeholder: 'Powtórz hasło', autocomplete: 'new-password' });
  const out = h('div');
  const go = h('button', { class: 'btn primary', onClick: build }, icon('sparkles', 15), 'Utwórz kod');

  async function build() {
    if (pass.value !== pass2.value) return toast('Hasła się różnią.');
    go.disabled = true;
    go.textContent = 'Tworzenie…';
    try {
      const payload = await tr.collect(opts);
      const code = await tr.encode(payload, pass.value);
      const s = tr.summary(payload);
      const area = h('textarea', { class: 'input tx-code', readonly: true, spellcheck: 'false' }, code);
      area.addEventListener('focus', () => area.select());
      out.replaceChildren(
        h('div', { class: 'tx-done' },
          h('div', { class: 'tx-stats' },
            `${fmtLen(code.length)} znaków · ${s.bookmarks} zakładek, ${s.folders} folderów, ${s.workspaces} ${s.workspaces === 1 ? 'przestrzeń' : 'przestrzenie'}`,
            pass.value ? h('span', { class: 'chip ok' }, icon('lock', 12), 'zaszyfrowany') : null),
          area,
          s.droppedImages ? h('p', { class: 'muted small' }, `Bez ${s.droppedImages} obrazków (wyłączone powyżej). Na drugim komputerze ustaw je ponownie albo utwórz kod z włączonymi obrazkami.`) : null,
          h('button', { class: 'btn primary wide', onClick: async () => { await copyText(code); toast('Skopiowano kod', { icon: 'copy' }); } }, icon('copy', 15), 'Kopiuj kod')));
      go.textContent = 'Utwórz ponownie';
    } catch (e) {
      toast('Nie udało się utworzyć kodu: ' + e.message, { timeout: 8000 });
      go.textContent = 'Utwórz kod';
    }
    go.disabled = false;
  }

  modal({
    title: 'Kod przenosin',
    subtitle: 'Skopiuj kod i wklej go w Tablicy na drugim komputerze (Ustawienia → Kopia zapasowa → Wklej kod).',
    width: 540,
    body: [
      h('div', { class: 'tx-opts' },
        check('Zakładki', 'Na drugim komputerze utworzą się brakujące zakładki i foldery', opts.bookmarks, (v) => { opts.bookmarks = v; }),
        check('Obrazek tła', 'Zmniejszony do Full HD – wydłuża kod, ale tło będzie takie samo', opts.bgImages, (v) => { opts.bgImages = v; }),
        check('Ikonki-obrazki', 'Własne obrazki zamiast ikonek stron i kolumn', opts.iconImages, (v) => { opts.iconImages = v; })),
      h('div', { class: 'tx-pass' }, pass, pass2),
      h('p', { class: 'muted small' }, 'Z hasłem kod jest zaszyfrowany – bez hasła nikt go nie odczyta. Bez hasła każdy, kto ma kod, zobaczy Twoje zakładki i notatki.'),
      out,
    ],
    footer: [go],
  });
}

/* ---------------- Wklej kod ---------------- */

export function pasteCodeDialog() {
  const area = h('textarea', { class: 'input tx-code', placeholder: 'Wklej tu kod zaczynający się od TABLICA1-…', spellcheck: 'false' });
  const pass = h('input', { class: 'input', type: 'password', placeholder: 'Hasło do kodu', autocomplete: 'off', hidden: true });
  const out = h('div');
  const next = h('button', { class: 'btn primary', onClick: read }, 'Dalej');
  let payload = null;
  let mode = 'merge';

  area.addEventListener('input', () => {
    pass.hidden = !tr.needsPassword(area.value);
    payload = null;
    out.replaceChildren();
    next.textContent = 'Dalej';
  });

  async function read() {
    if (payload) return apply();
    next.disabled = true;
    try {
      payload = await tr.decode(area.value, pass.value);
    } catch (e) {
      next.disabled = false;
      return toast(e.message, { timeout: 8000 });
    }
    next.disabled = false;
    const s = tr.summary(payload);
    const modes = [
      ['merge', 'Dołącz do moich zakładek', 'Dopasuje zakładki po folderze i adresie, utworzy tylko brakujące. Nic nie usuwa.'],
      ['exact', 'Zrób dokładnie tak samo', 'Jak wyżej, a do tego ułoży kolejność jak w kodzie i przeniesie do kosza Tablicy zakładki, których w kodzie nie ma.'],
      ['settings', 'Tylko ustawienia', 'Nie tworzy zakładek – układ dopasuje się do tych, które już są na tym komputerze.'],
    ].filter(([v]) => s.withBookmarks || v === 'settings');
    if (!s.withBookmarks) mode = 'settings';
    const radios = h('div', { class: 'tx-modes' }, modes.map(([v, label, desc]) => h('label', { class: 'tx-mode' },
      h('input', { type: 'radio', name: 'tx-mode', value: v, checked: v === mode, onChange: () => { mode = v; } }),
      h('span', null, h('strong', null, label), h('small', { class: 'muted' }, desc)))));
    out.replaceChildren(
      h('div', { class: 'tx-preview' },
        h('strong', null, `Kod z ${fmtDateTime(s.at)} · Tablica ${s.ver}`),
        h('ul', null,
          h('li', null, `${s.bookmarks} zakładek w ${s.folders} folderach${s.withBookmarks ? '' : ' (tylko do dopasowania układu)'}`),
          h('li', null, `${s.workspaces} ${s.workspaces === 1 ? 'przestrzeń' : 'przestrzenie'}, ${s.tags} tagów, ${s.notes} notatek, ${s.reminders} przypomnień, ${s.sessions} sesji`),
          s.bgImages ? h('li', null, s.bgImages === 1 ? 'obrazek tła' : `${s.bgImages} obrazki tła`) : null,
          s.droppedImages ? h('li', { class: 'muted' }, `${s.droppedImages} obrazków (tło, ikonki) nie było w kodzie`) : null)),
      radios,
      h('p', { class: 'muted small' }, 'Ustawienia Tablicy na tym komputerze zostaną zastąpione. Przed zmianą Tablica robi zrzut – cofniesz go w „Automatyczne zrzuty”.'));
    next.textContent = 'Wczytaj';
  }

  async function apply() {
    next.disabled = true;
    area.disabled = true;
    try {
      const r = await tr.applyPayload(payload, { mode, onStep: (t) => { next.textContent = t; } });
      const parts = [r.created ? `utworzono ${r.created} zakładek i folderów` : 'bez nowych zakładek'];
      if (r.trashed) parts.push(`${r.trashed} do kosza`);
      toast('Wczytano kod: ' + parts.join(', '), { icon: 'check', timeout: 6000 });
      setTimeout(() => location.reload(), 900);
    } catch (e) {
      next.disabled = false;
      area.disabled = false;
      next.textContent = 'Wczytaj';
      toast('Nie udało się wczytać kodu: ' + e.message, { timeout: 10000 });
    }
  }

  modal({
    title: 'Wklej kod przenosin',
    subtitle: 'Kod z drugiego komputera (Ustawienia → Kopia zapasowa → Utwórz kod).',
    width: 540,
    body: [area, pass, out],
    footer: [next],
  });
  setTimeout(() => area.focus(), 50);
}

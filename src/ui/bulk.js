// Zmiana nazw wielu zakładek naraz (z podglądem).

import { h } from '../lib/dom.js';
import * as bm from '../lib/bm.js';
import { shortenTitle, cleanUrl } from '../lib/util.js';
import { modal, toast } from './kit.js';

export function bulkRename(ids) {
  const nodes = ids.map(bm.get).filter(Boolean);
  const find = h('input', { class: 'input', placeholder: 'Znajdź' });
  const repl = h('input', { class: 'input', placeholder: 'Zamień na' });
  const regex = h('input', { type: 'checkbox' });
  const prefix = h('input', { class: 'input', placeholder: 'Przedrostek' });
  const suffix = h('input', { class: 'input', placeholder: 'Przyrostek' });
  const shorten = h('input', { type: 'checkbox' });
  const clean = h('input', { type: 'checkbox' });
  const preview = h('div', { class: 'preview-list compact' });

  function compute(n) {
    let t = n.title || '';
    if (shorten.checked && n.url) t = shortenTitle(t, n.url);
    if (find.value) {
      try {
        t = regex.checked ? t.replace(new RegExp(find.value, 'gi'), repl.value) : t.split(find.value).join(repl.value);
      } catch { /* zły regex */ }
    }
    t = prefix.value + t + suffix.value;
    return { title: t.trim() || n.title, url: n.url && clean.checked ? cleanUrl(n.url) : n.url };
  }
  function paint() {
    preview.replaceChildren(...nodes.slice(0, 30).map((n) => {
      const r = compute(n);
      const changed = r.title !== n.title || r.url !== n.url;
      return h('div', { class: ['preview-row', changed && 'changed'] },
        h('span', { class: 'preview-text' }, h('span', { class: 'label' }, r.title), changed && r.title !== n.title ? h('span', { class: 'caption' }, 'było: ' + n.title) : null));
    }), nodes.length > 30 ? h('div', { class: 'muted' }, `…i ${nodes.length - 30} więcej`) : '');
  }
  for (const i of [find, repl, prefix, suffix]) i.addEventListener('input', paint);
  for (const i of [regex, shorten, clean]) i.addEventListener('change', paint);
  paint();

  const m = modal({
    title: `Zmień nazwy (${nodes.length})`,
    width: 600,
    body: [
      h('div', { class: 'grid2' }, find, repl, prefix, suffix),
      h('div', { class: 'checks' },
        h('label', null, regex, 'Wyrażenie regularne'),
        h('label', null, shorten, 'Skróć tytuły'),
        h('label', null, clean, 'Wyczyść linki')),
      h('div', { class: 'cm-label' }, 'Podgląd'),
      preview,
    ],
    footer: [
      h('button', { class: 'btn ghost', onClick: () => m.close() }, 'Anuluj'),
      h('button', { class: 'btn primary', onClick: async () => {
        let n = 0;
        await bm.batch(async () => {
          for (const node of nodes) {
            const r = compute(node);
            const ch = {};
            if (r.title !== node.title) ch.title = r.title;
            if (node.url && r.url !== node.url) ch.url = r.url;
            if (Object.keys(ch).length) {
              await bm.update(node.id, ch);
              n++;
            }
          }
        });
        m.close();
        toast(`Zmieniono ${n} elementów`, { icon: 'check' });
      } }, 'Zastosuj'),
    ],
  });
}

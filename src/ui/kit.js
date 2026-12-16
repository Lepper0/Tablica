// Klocki interfejsu: wyskakujące panele, menu, okna, powiadomienia, kontrolki.

import { h } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { S } from '../lib/store.js';
import { clamp } from '../lib/util.js';

const layers = () => document.getElementById('layers');

/* ---------------- Popover ---------------- */

const openPops = [];

export function closeAllPopovers() {
  while (openPops.length) openPops.pop().close();
}

/**
 * anchor: element lub {x, y}. Zwraca { el, close }.
 */
export function popover(anchor, content, { placement = 'bottom-start', className = '', keep = false, onClose } = {}) {
  if (!keep) closeAllPopovers();
  const el = h('div', { class: ['pop', className], role: 'dialog' }, content);
  layers().appendChild(el);

  function place() {
    const r = anchor instanceof Element
      ? anchor.getBoundingClientRect()
      : { left: anchor.x, right: anchor.x, top: anchor.y, bottom: anchor.y, width: 0, height: 0 };
    const pw = el.offsetWidth, ph = el.offsetHeight;
    const vw = innerWidth, vh = innerHeight;
    let x, y;
    const [side, align] = placement.split('-');
    if (side === 'bottom' || side === 'top') {
      x = align === 'end' ? r.right - pw : align === 'center' ? r.left + r.width / 2 - pw / 2 : r.left;
      y = side === 'bottom' ? r.bottom + 6 : r.top - ph - 6;
      if (side === 'bottom' && y + ph > vh - 8 && r.top - ph - 6 > 8) y = r.top - ph - 6;
      if (side === 'top' && y < 8) y = r.bottom + 6;
    } else {
      y = r.top;
      x = side === 'right' ? r.right + 6 : r.left - pw - 6;
      if (side === 'right' && x + pw > vw - 8) x = r.left - pw - 6;
    }
    const fx = clamp(x, 8, vw - pw - 8);
    const fy = clamp(y, 8, Math.max(8, vh - ph - 8));
    el.style.left = fx + 'px';
    el.style.top = fy + 'px';
    // animacja „wyrasta” z przycisku, który ją otworzył
    const ox = clamp(r.left + r.width / 2 - fx, 0, pw);
    const oy = fy >= r.bottom - 1 ? 0 : fy + ph <= r.top + 1 ? ph : ph / 2;
    el.style.transformOrigin = `${ox}px ${oy}px`;
  }
  place();
  requestAnimationFrame(() => el.classList.add('in'));

  const api = {
    el,
    place,
    close() {
      const i = openPops.indexOf(api);
      if (i >= 0) openPops.splice(i, 1);
      el.classList.remove('in');
      el.classList.add('out');
      setTimeout(() => el.remove(), 110);
      document.removeEventListener('mousedown', outside, true);
      removeEventListener('resize', api.close);
      onClose?.();
    },
  };
  function outside(e) {
    if (el.contains(e.target)) return;
    if (openPops.some((p) => p !== api && p.el.contains(e.target))) return;
    if (anchor instanceof Element && anchor.contains(e.target)) {
      // klik w ten sam przycisk – zamknij bez ponownego otwarcia
      e.stopPropagation();
      setTimeout(api.close);
      anchor.addEventListener('click', (ev) => ev.stopImmediatePropagation(), { once: true, capture: true });
      return;
    }
    api.close();
  }
  setTimeout(() => document.addEventListener('mousedown', outside, true));
  addEventListener('resize', api.close);
  openPops.push(api);
  return api;
}

/* ---------------- Menu ---------------- */

export function menu(items, close) {
  const box = h('div', { class: 'menu', role: 'menu' });
  box.addEventListener('keydown', (e) => {
    const btns = [...box.querySelectorAll('.menu-item:not(:disabled)')];
    const i = btns.indexOf(document.activeElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      e.stopPropagation();
      const n = e.key === 'ArrowDown' ? (i + 1) % btns.length : (i - 1 + btns.length) % btns.length;
      btns[n]?.focus();
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      btns[e.key === 'Home' ? 0 : btns.length - 1]?.focus();
    }
  });
  for (const it of items) {
    if (!it) continue;
    if (it === '-') {
      box.appendChild(h('div', { class: 'menu-sep' }));
      continue;
    }
    if (it.header) {
      box.appendChild(h('div', { class: 'menu-header' }, it.header));
      continue;
    }
    if (it.el) {
      box.appendChild(it.el);
      continue;
    }
    box.appendChild(
      h('button', {
        class: ['menu-item', it.danger && 'danger', it.active && 'active'],
        disabled: it.disabled,
        role: 'menuitem',
        onClick: (e) => {
          e.stopPropagation();
          close?.();
          it.run?.(e);
        },
      },
      it.icon ? icon(it.icon, 15) : h('span', { class: 'ico-sp' }),
      h('span', { class: 'menu-label' }, it.label),
      it.check != null ? (it.check ? icon('check', 14, 'menu-check') : null) : null,
      it.kbd ? h('kbd', null, it.kbd) : null,
      it.sub ? icon('chevronRight', 14) : null)
    );
  }
  return box;
}

export function openMenu(anchor, items, opts = {}) {
  const viaKeyboard = opts.focus ?? (document.activeElement && document.activeElement !== document.body && document.activeElement.matches(':focus-visible'));
  const back = document.activeElement;
  let p;
  p = popover(anchor, menu(items, () => p.close()), {
    placement: opts.placement || 'bottom-start',
    className: 'pop-menu',
    ...opts,
    onClose: () => {
      opts.onClose?.();
      const lost = document.activeElement === document.body || p?.el.contains(document.activeElement);
      if (viaKeyboard && lost && back && document.contains(back)) back.focus({ preventScroll: true });
    },
  });
  if (viaKeyboard) requestAnimationFrame(() => p.el.querySelector('.menu-item:not(:disabled)')?.focus());
  p.el.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); p.close(); } });
  return p;
}

/* ---------------- Okna modalne ---------------- */

const modals = [];

export function modal({ title, subtitle, body, footer, width = 460, className = '', onClose, closeOnBackdrop = true }) {
  closeAllPopovers();
  const prevFocus = document.activeElement;
  const box = h('div', { class: ['modal', className], style: { width: typeof width === 'number' ? width + 'px' : width }, role: 'dialog', 'aria-modal': 'true' });
  const back = h('div', { class: 'modal-back' }, box);
  if (title) {
    box.appendChild(
      h('div', { class: 'modal-head' },
        h('div', null, h('h2', null, title), subtitle ? h('p', { class: 'muted' }, subtitle) : null),
        h('button', { class: 'icon-btn', 'data-tip': 'Zamknij (Esc)', onClick: () => api.close() }, icon('x', 18)))
    );
  }
  const bodyEl = h('div', { class: 'modal-body' }, body);
  box.appendChild(bodyEl);
  if (footer) box.appendChild(h('div', { class: 'modal-foot' }, footer));
  back.addEventListener('mousedown', (e) => {
    if (e.target === back && closeOnBackdrop) api.close();
  });
  layers().appendChild(back);
  requestAnimationFrame(() => back.classList.add('in'));
  const api = {
    el: box,
    body: bodyEl,
    close(result) {
      const i = modals.indexOf(api);
      if (i < 0) return;
      modals.splice(i, 1);
      back.classList.remove('in');
      back.classList.add('out');
      setTimeout(() => back.remove(), 160);
      if (document.contains(prevFocus) && (box.contains(document.activeElement) || document.activeElement === document.body)) prevFocus.focus({ preventScroll: true });
      onClose?.(result);
    },
  };
  modals.push(api);
  const first = box.querySelector('[autofocus], input:not([type=hidden]):not([type=checkbox]), textarea, select');
  setTimeout(() => first?.focus(), 30);
  return api;
}

export const hasModal = () => modals.length > 0;
export function closeTopModal() {
  const m = modals[modals.length - 1];
  if (m) {
    m.close();
    return true;
  }
  return false;
}

export function confirmDialog({ title = 'Na pewno?', message = '', ok = 'OK', danger = false, cancel = 'Anuluj' }) {
  return new Promise((resolve) => {
    let done = false;
    const m = modal({
      title,
      width: 420,
      body: h('p', { class: 'confirm-text' }, message),
      footer: [
        h('button', { class: 'btn ghost', onClick: () => m.close(false) }, cancel),
        h('button', { class: ['btn', danger ? 'danger-solid' : 'primary'], autofocus: true, onClick: () => m.close(true) }, ok),
      ],
      onClose: (r) => {
        if (!done) {
          done = true;
          resolve(!!r);
        }
      },
    });
  });
}

/**
 * fields: [{name, label, type:text|url|textarea|select|datetime-local|color|number, value, placeholder, options:[{value,label}], hint}]
 */
export function formDialog({ title, subtitle, fields, ok = 'Zapisz', width = 460, extra, validate }) {
  return new Promise((resolve) => {
    let done = false;
    const inputs = {};
    const form = h('form', { class: 'form', onSubmit: (e) => { e.preventDefault(); submit(); } },
      fields.map((f) => {
        let input;
        if (f.type === 'textarea') {
          input = h('textarea', { rows: f.rows || 5, placeholder: f.placeholder || '' });
          input.value = f.value ?? '';
          input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submit();
          });
        } else if (f.type === 'select') {
          input = h('select', null, f.options.map((o) => h('option', { value: o.value }, o.label)));
          input.value = f.value ?? f.options[0]?.value;
        } else {
          input = h('input', { type: f.type || 'text', placeholder: f.placeholder || '', autocomplete: 'off' });
          input.value = f.value ?? '';
        }
        if (f.autofocus) input.setAttribute('autofocus', '');
        inputs[f.name] = input;
        return h('label', { class: 'field' }, h('span', null, f.label), input, f.hint ? h('small', { class: 'muted' }, f.hint) : null);
      }),
      extra || null,
      h('button', { type: 'submit', hidden: true })
    );
    const err = h('div', { class: 'form-error' });
    function values() {
      const v = {};
      for (const [k, i] of Object.entries(inputs)) v[k] = i.value;
      return v;
    }
    function submit() {
      const v = values();
      const msg = validate?.(v);
      if (msg) {
        err.textContent = msg;
        return;
      }
      done = true;
      resolve(v);
      m.close();
    }
    const m = modal({
      title,
      subtitle,
      width,
      body: [form, err],
      footer: [
        h('button', { class: 'btn ghost', type: 'button', onClick: () => m.close() }, 'Anuluj'),
        h('button', { class: 'btn primary', type: 'button', onClick: submit }, ok),
      ],
      onClose: () => {
        if (!done) resolve(null);
      },
    });
  });
}

/* ---------------- Powiadomienia w stronie ---------------- */

export function toast(message, { action, timeout = 5000, icon: ic, kind = '' } = {}) {
  let box = document.getElementById('toasts');
  if (!box) {
    box = h('div', { id: 'toasts', 'aria-live': 'polite' });
    layers().appendChild(box);
  }
  // nie więcej niż 4 naraz – najstarszy odchodzi
  const live = [...box.querySelectorAll('.toast:not(.leaving)')];
  if (live.length >= 4) live[0]._close?.();
  const bar = timeout ? h('i', { class: 'toast-bar', style: { animationDuration: timeout + 'ms' } }) : null;
  const el = h('div', { class: ['toast', kind], role: 'status' },
    ic ? h('span', { class: 'toast-ico' }, icon(ic, 16)) : null,
    h('span', { class: 'toast-msg' }, message),
    action ? h('button', { class: 'toast-act', onClick: () => { action.run(); close(); } }, action.label) : null,
    h('button', { class: 'toast-x', 'aria-label': 'Zamknij', onClick: () => close() }, icon('x', 14)),
    bar);
  box.appendChild(el);
  requestAnimationFrame(() => el.classList.add('in'));
  // licznik z pauzą, gdy kursor jest nad powiadomieniem
  let remaining = timeout;
  let started = performance.now();
  let t = timeout ? setTimeout(close, timeout) : null;
  el.addEventListener('mouseenter', () => {
    if (!timeout) return;
    clearTimeout(t);
    remaining -= performance.now() - started;
    el.classList.add('paused');
  });
  el.addEventListener('mouseleave', () => {
    if (!timeout) return;
    started = performance.now();
    t = setTimeout(close, Math.max(600, remaining));
    el.classList.remove('paused');
  });
  function close() {
    clearTimeout(t);
    if (el.classList.contains('leaving')) return;
    el.classList.add('leaving');
    el.classList.remove('in');
    el.style.height = el.offsetHeight + 'px';
    requestAnimationFrame(() => { el.style.height = '0px'; el.style.marginTop = '-8px'; });
    setTimeout(() => el.remove(), 260);
  }
  el._close = close;
  action?.attach?.(close);
  return close;
}

/* ---------------- Kontrolki ---------------- */

export function toggle(value, onChange, { disabled } = {}) {
  const b = h('button', {
    class: ['toggle', value && 'on'],
    role: 'switch',
    'aria-checked': String(!!value),
    disabled,
    onClick: () => {
      value = !value;
      b.classList.toggle('on', value);
      b.setAttribute('aria-checked', String(value));
      onChange(value);
    },
  }, h('span'));
  return b;
}

export function seg(options, value, onChange, { size = '', wide = false } = {}) {
  const box = h('div', { class: ['seg', size, wide && 'wide'] });
  for (const o of options) {
    const b = h('button', {
      class: ['seg-btn', o.value === value && 'active'],
      disabled: o.disabled,
      'data-tip': o.tip,
      onClick: () => {
        box.querySelectorAll('.seg-btn').forEach((x) => x.classList.remove('active'));
        b.classList.add('active');
        onChange(o.value);
      },
    }, o.icon ? icon(o.icon, 15) : null, o.label != null ? h('span', null, o.label) : null);
    box.appendChild(b);
  }
  return box;
}

export function stepper(value, min, max, onChange) {
  const val = h('span', { class: 'stepper-val' }, String(value));
  const set = (v) => {
    v = clamp(v, min, max);
    if (v === value) return;
    if (onChange(v) === false) return; // zmiana odrzucona
    value = v;
    val.textContent = String(v);
  };
  return h('div', { class: 'stepper' },
    h('button', { onClick: () => set(value - 1), 'aria-label': 'Mniej' }, icon('minus', 15)),
    val,
    h('button', { onClick: () => set(value + 1), 'aria-label': 'Więcej' }, icon('plus', 15)));
}

export function slider(value, min, max, onChange, { step = 1, fmt = (v) => v + '%' } = {}) {
  const out = h('span', { class: 'slider-val' }, fmt(value));
  const input = h('input', { type: 'range', min, max, step, value });
  const paint = () => input.style.setProperty('--p', ((input.value - min) / (max - min)) * 100 + '%');
  paint();
  input.addEventListener('input', () => {
    paint();
    out.textContent = fmt(Number(input.value));
    onChange(Number(input.value));
  });
  return h('div', { class: 'slider' }, input, out);
}

export function colorDots(colors, value, onChange, { none = false, custom = false } = {}) {
  const box = h('div', { class: 'dots' });
  const mk = (c) => h('button', {
    class: ['dot', c === value && 'active', !c && 'none'],
    style: c ? { '--c': c } : null,
    'data-tip': c ? c : 'Brak koloru',
    onClick: () => {
      box.querySelectorAll('.dot').forEach((d) => d.classList.remove('active'));
      onChange(c);
      box.querySelector(`[data-c="${c}"]`)?.classList.add('active');
    },
    'data-c': c,
  }, !c ? icon('x', 12) : null);
  if (none) box.appendChild(mk(''));
  colors.forEach((c) => box.appendChild(mk(c)));
  if (custom) {
    const inp = h('input', { type: 'color', value: value && value.startsWith('#') ? value : '#888888' });
    inp.addEventListener('input', () => onChange(inp.value));
    box.appendChild(h('label', { class: ['dot', 'custom', value && !colors.includes(value) && 'active'], 'data-tip': 'Własny kolor', style: value && !colors.includes(value) ? { '--c': value } : null }, icon('pipette', 13), inp));
  }
  return box;
}

/** Wiersz ustawień: etykieta + opis po lewej, kontrolka po prawej. */
export function row(label, desc, control, { stack = false, keywords = '' } = {}) {
  if (control?.matches?.('[role=switch]')) control.setAttribute('aria-label', label);
  return h('div', { class: ['set-row', stack && 'stack'], 'data-search': (label + ' ' + (desc || '') + ' ' + keywords).toLowerCase() },
    h('div', { class: 'set-text' }, h('div', { class: 'set-label' }, label), desc ? h('div', { class: 'set-desc' }, desc) : null),
    control ? h('div', { class: 'set-ctrl' }, control) : null);
}

export function group(title, desc, rows) {
  return h('section', { class: 'set-group' },
    title ? h('h3', { class: 'set-group-title' }, title) : null,
    desc ? h('p', { class: 'set-group-desc' }, desc) : null,
    h('div', { class: 'set-card' }, rows));
}

/* ---------------- Podpowiedzi (tooltip) ---------------- */

export function setupTooltips() {
  const tip = h('div', { class: 'tooltip', role: 'tooltip' });
  layers().appendChild(tip);
  let timer, current;
  let lastHide = 0;
  const hide = () => {
    if (tip.classList.contains('in')) lastHide = performance.now();
    tip.classList.remove('in');
  };
  function fill(text) {
    // „Ustawienia (,)” → tekst + klawisz na chipie
    const m = /^(.*?)\s*\(([^()]{1,12})\)$/.exec(text);
    if (m && !/\s/.test(m[2].replace(/Alt\+|Ctrl\+|⌘|Shift\+/g, ''))) tip.replaceChildren(m[1], h('kbd', null, m[2]));
    else tip.replaceChildren(text);
  }
  function show(t) {
    if (!document.contains(t)) return;
    fill(t.dataset.tip);
    const r = t.getBoundingClientRect();
    tip.style.left = '0px';
    tip.style.top = '0px';
    tip.classList.remove('below', 'above');
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    let y = r.bottom + 8;
    let below = true;
    if (y + th > innerHeight - 6) { y = r.top - th - 8; below = false; }
    tip.classList.add(below ? 'below' : 'above', 'in');
    tip.style.left = clamp(r.left + r.width / 2 - tw / 2, 6, innerWidth - tw - 6) + 'px';
    tip.style.top = y + 'px';
  }
  document.addEventListener('mouseover', (e) => {
    const t = e.target.closest?.('[data-tip]');
    if (t === current) return;
    current = t;
    clearTimeout(timer);
    hide();
    if (!t || !S.global.tooltips) return;
    // gdy podpowiedź była przed chwilą widoczna, następna pojawia się od razu
    const warm = performance.now() - lastHide < 400;
    timer = setTimeout(() => show(t), warm ? 30 : 450);
  });
  document.addEventListener('mousedown', () => {
    clearTimeout(timer);
    hide();
    lastHide = 0;
  }, true);
  addEventListener('scroll', hide, true);
}

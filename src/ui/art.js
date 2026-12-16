// Małe ilustracje do pustych stanów (rysowane w SVG, kolor z akcentu i motywu).

import { h } from '../lib/dom.js';

const A = 'var(--accent)';
const S1 = 'rgb(var(--surface))';
const S2 = 'var(--surface-2)';
const S3 = 'var(--surface-3)';
const BD = 'var(--border-strong)';
const MU = 'var(--faint)';

const ART = {
  // stos kart z zakładkami
  board: `
    <ellipse cx="80" cy="112" rx="52" ry="6" fill="${A}" opacity=".12"/>
    <g class="art-float">
      <rect x="34" y="30" width="64" height="74" rx="10" fill="${S2}" stroke="${BD}" transform="rotate(-8 66 67)"/>
      <rect x="58" y="22" width="68" height="80" rx="11" fill="${S1}" stroke="${BD}"/>
      <rect x="70" y="36" width="12" height="12" rx="3.5" fill="${A}"/>
      <rect x="88" y="38" width="28" height="4" rx="2" fill="${MU}"/>
      <rect x="88" y="45" width="18" height="3" rx="1.5" fill="${S3}"/>
      <rect x="70" y="56" width="12" height="12" rx="3.5" fill="${A}" opacity=".55"/>
      <rect x="88" y="58" width="24" height="4" rx="2" fill="${MU}"/>
      <rect x="88" y="65" width="14" height="3" rx="1.5" fill="${S3}"/>
      <rect x="70" y="76" width="12" height="12" rx="3.5" fill="${A}" opacity=".3"/>
      <rect x="88" y="78" width="20" height="4" rx="2" fill="${MU}"/>
    </g>
    <g class="art-twinkle"><path d="M132 24v8M128 28h8" stroke="${A}" stroke-width="2" stroke-linecap="round"/></g>
    <g class="art-twinkle d2"><path d="M26 22v6M23 25h6" stroke="${A}" stroke-width="2" stroke-linecap="round" opacity=".6"/></g>`,
  // lupa nad pustą kartką
  search: `
    <ellipse cx="80" cy="112" rx="46" ry="6" fill="${A}" opacity=".12"/>
    <rect x="40" y="26" width="62" height="78" rx="10" fill="${S1}" stroke="${BD}"/>
    <rect x="52" y="40" width="38" height="4" rx="2" fill="${S3}"/>
    <rect x="52" y="50" width="28" height="4" rx="2" fill="${S3}"/>
    <rect x="52" y="60" width="33" height="4" rx="2" fill="${S3}"/>
    <g class="art-float">
      <circle cx="102" cy="66" r="20" fill="${A}" fill-opacity=".1" stroke="${A}" stroke-width="5"/>
      <path d="M116 80l14 14" stroke="${A}" stroke-width="7" stroke-linecap="round"/>
      <path d="M94 60q4-6 12-4" stroke="#fff" stroke-opacity=".5" stroke-width="3" fill="none" stroke-linecap="round"/>
    </g>`,
  // kosz z iskierkami czystości
  trash: `
    <ellipse cx="80" cy="112" rx="40" ry="6" fill="${A}" opacity=".12"/>
    <g class="art-float">
      <path d="M54 44h52l-5 58a8 8 0 0 1-8 7H67a8 8 0 0 1-8-7z" fill="${S1}" stroke="${BD}"/>
      <rect x="48" y="34" width="64" height="10" rx="5" fill="${S2}" stroke="${BD}"/>
      <rect x="72" y="27" width="16" height="7" rx="3.5" fill="${S2}" stroke="${BD}"/>
      <path d="M70 58v36M80 58v36M90 58v36" stroke="${S3}" stroke-width="4" stroke-linecap="round"/>
    </g>
    <g class="art-twinkle"><path d="M124 40v10M119 45h10" stroke="${A}" stroke-width="2.5" stroke-linecap="round"/></g>
    <g class="art-twinkle d2"><path d="M36 62v7M32.5 65.5h7" stroke="${A}" stroke-width="2" stroke-linecap="round"/></g>
    <g class="art-twinkle d3"><circle cx="118" cy="76" r="2.5" fill="${A}"/></g>`,
  // okna kart ułożone w stos
  sessions: `
    <ellipse cx="80" cy="112" rx="50" ry="6" fill="${A}" opacity=".12"/>
    <g class="art-float">
      <rect x="30" y="40" width="74" height="54" rx="9" fill="${S2}" stroke="${BD}"/>
      <rect x="48" y="28" width="84" height="62" rx="10" fill="${S1}" stroke="${BD}"/>
      <path d="M48 44h84" stroke="${BD}"/>
      <circle cx="58" cy="36" r="2.5" fill="#f87171"/><circle cx="66" cy="36" r="2.5" fill="#fbbf24"/><circle cx="74" cy="36" r="2.5" fill="#34d399"/>
      <rect x="58" y="54" width="18" height="18" rx="5" fill="${A}"/>
      <rect x="82" y="54" width="18" height="18" rx="5" fill="${A}" opacity=".55"/>
      <rect x="106" y="54" width="18" height="18" rx="5" fill="${A}" opacity=".3"/>
    </g>`,
  // klocki widżetów
  widgets: `
    <ellipse cx="80" cy="112" rx="48" ry="6" fill="${A}" opacity=".12"/>
    <g class="art-float">
      <rect x="38" y="30" width="40" height="40" rx="10" fill="${S1}" stroke="${BD}"/>
      <circle cx="58" cy="50" r="11" fill="none" stroke="${A}" stroke-width="3"/>
      <path d="M58 44v6l4 3" stroke="${A}" stroke-width="3" stroke-linecap="round" fill="none"/>
      <rect x="84" y="30" width="40" height="40" rx="10" fill="${S1}" stroke="${BD}"/>
      <path d="M93 44l4 4 8-8" stroke="${A}" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
      <rect x="93" y="55" width="22" height="4" rx="2" fill="${S3}"/>
      <rect x="38" y="76" width="86" height="26" rx="10" fill="${S2}" stroke="${BD}"/>
      <rect x="48" y="86" width="46" height="5" rx="2.5" fill="${MU}"/>
    </g>
    <g class="art-twinkle"><path d="M134 30v8M130 34h8" stroke="${A}" stroke-width="2" stroke-linecap="round"/></g>`,
  // błyszczy – porządek zrobiony
  clean: `
    <ellipse cx="80" cy="112" rx="44" ry="6" fill="${A}" opacity=".12"/>
    <g class="art-float">
      <circle cx="80" cy="62" r="34" fill="${A}" fill-opacity=".12" stroke="${A}" stroke-opacity=".4"/>
      <path d="M64 63l11 11 22-24" stroke="${A}" stroke-width="7" fill="none" stroke-linecap="round" stroke-linejoin="round"/>
    </g>
    <g class="art-twinkle"><path d="M122 28l3 7 7 3-7 3-3 7-3-7-7-3 7-3z" fill="${A}"/></g>
    <g class="art-twinkle d2"><path d="M36 80l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="${A}" opacity=".7"/></g>
    <g class="art-twinkle d3"><circle cx="128" cy="86" r="3" fill="${A}" opacity=".6"/></g>`,
  // pusty folder
  folder: `
    <ellipse cx="80" cy="112" rx="46" ry="6" fill="${A}" opacity=".12"/>
    <g class="art-float">
      <path d="M38 40a8 8 0 0 1 8-8h22l8 9h38a8 8 0 0 1 8 8v44a8 8 0 0 1-8 8H46a8 8 0 0 1-8-8z" fill="${S2}" stroke="${BD}"/>
      <path d="M38 56a8 8 0 0 1 8-8h68a8 8 0 0 1 8 8v37a8 8 0 0 1-8 8H46a8 8 0 0 1-8-8z" fill="${S1}" stroke="${BD}"/>
      <path d="M80 64v20M70 74h20" stroke="${A}" stroke-width="4" stroke-linecap="round"/>
    </g>`,
};

export function art(name, size = 140) {
  return h('div', {
    class: 'art',
    style: { width: size + 'px', height: Math.round(size * 0.78) + 'px' },
    html: `<svg viewBox="0 0 160 124" width="100%" height="100%" fill="none" aria-hidden="true">${ART[name] || ART.board}</svg>`,
  });
}

/** Gotowy pusty stan: ilustracja + tytuł + opis + opcjonalne przyciski. */
export function emptyArt(name, title, text, actions, { small = false } = {}) {
  return h('div', { class: ['empty-state', small && 'small'] },
    art(name, small ? 112 : 150),
    title ? h('strong', { class: 'empty-title' }, title) : null,
    text ? h('p', null, text) : null,
    actions ? h('div', { class: 'row-gap empty-actions' }, actions) : null);
}

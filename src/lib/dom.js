// Mały pomocnik do budowania DOM: h('div', {class:'x', onClick}, ...dzieci)

export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  if (props) setProps(el, props);
  append(el, kids);
  return el;
}

export function setProps(el, props) {
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') {
      el.className = Array.isArray(v) ? v.filter(Boolean).join(' ') : v;
    } else if (k === 'style') {
      if (typeof v === 'string') el.style.cssText = v;
      else for (const [sk, sv] of Object.entries(v)) {
        if (sv == null) continue;
        if (sk.startsWith('--')) el.style.setProperty(sk, sv);
        else el.style[sk] = sv;
      }
    } else if (k === 'dataset') {
      Object.assign(el.dataset, v);
    } else if (k.startsWith('on') && typeof v === 'function') {
      el.addEventListener(k.slice(2).toLowerCase(), v);
    } else if (k === 'html') {
      el.innerHTML = v;
    } else if (k === 'value' || k === 'checked' || k === 'selected' || k === 'disabled' || k === 'indeterminate') {
      el[k] = v;
    } else if (k === 'ref') {
      v(el);
    } else {
      el.setAttribute(k, v === true ? '' : v);
    }
  }
}

export function append(el, kids) {
  for (const k of kids.flat(Infinity)) {
    if (k == null || k === false || k === true) continue;
    el.append(k instanceof Node ? k : String(k));
  }
  return el;
}

export const $ = (s, el = document) => el.querySelector(s);
export const $$ = (s, el = document) => [...el.querySelectorAll(s)];

export function frag(...kids) {
  return append(document.createDocumentFragment(), kids);
}

// replaceChildren/append z pominięciem null/false i spłaszczeniem tablic – żeby warunkowe elementy nie wypisywały "null".
const clean = (kids) => kids.flat(Infinity).filter((k) => k != null && k !== false && k !== true);
for (const proto of [Element.prototype, DocumentFragment.prototype]) {
  const rc = proto.replaceChildren;
  const ap = proto.append;
  proto.replaceChildren = function (...kids) { return rc.apply(this, clean(kids)); };
  proto.append = function (...kids) { return ap.apply(this, clean(kids)); };
}

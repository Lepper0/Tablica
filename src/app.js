// Stan interfejsu (nie zapisywany) + harmonogram odświeżania + animacje odporne na przerysowania.

export const ui = {
  query: '',
  selectMode: false,
  selection: new Set(),
  folder: {},          // wsId -> id folderu otwartego w galerii/widoku wyśrodkowanym
  openIds: new Set(),  // adresy otwartych kart (gdy jest uprawnienie „tabs”)
  hoverId: null,       // element pod kursorem (dla klawisza Del)
  sceneAt: 0,          // kiedy zmienił się widok (animacja wejścia)
  focusId: null,       // element z fokusem klawiatury – przywracany po przerysowaniu
};

let renderFn = null;
let scheduled = false;

export function setRenderer(fn) {
  renderFn = fn;
}

export function rerender() {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(() => {
    scheduled = false;
    renderFn?.();
  });
}

/* ---------------- Animacje ----------------
 * Interfejs jest przerysowywany w całości, więc animacja CSS zaczynałaby się od nowa
 * przy każdym odświeżeniu. Zapamiętujemy więc, KIEDY animacja się zaczęła, a nowy element
 * dostaje ujemne opóźnienie – i kontynuuje dokładnie od tego samego miejsca.
 */

const anims = new Map(); // klucz -> czas startu

export function markAnim(key) {
  anims.set(key, performance.now());
}

export function markAnims(prefix, ids) {
  const t = performance.now();
  for (const id of ids) anims.set(prefix + id, t);
}

export function animsOn() {
  return !document.documentElement.classList.contains('no-anim');
}

/** Dodaje klasę animacji, jeśli animacja o tym kluczu nadal trwa. */
export function applyAnim(el, key, cls, duration, delay = 0) {
  const t0 = anims.get(key);
  if (t0 == null) return el;
  const elapsed = performance.now() - t0;
  if (elapsed > duration + delay) {
    anims.delete(key);
    return el;
  }
  el.classList.add(cls);
  el.style.animationDelay = delay - elapsed + 'ms';
  return el;
}

/* ---------------- Cofanie (Ctrl/⌘+Z) ---------------- */

const undoStack = [];

/** Rejestruje operację do cofnięcia. Zwraca akcję „Cofnij” gotową do toastu. */
export function undoable(label, fn) {
  const entry = { label, fn, done: false };
  undoStack.push(entry);
  if (undoStack.length > 25) undoStack.shift();
  const run = async () => {
    if (entry.done) return;
    entry.done = true;
    const i = undoStack.indexOf(entry);
    if (i >= 0) undoStack.splice(i, 1);
    await fn();
  };
  entry.run = run;
  // toast z tym „Cofnij” znika, gdy cofniesz skrótem klawiszowym
  return { label: 'Cofnij', run, attach: (close) => { entry.closeToast = close; } };
}

export async function undoLast() {
  const entry = undoStack.pop();
  if (!entry) return null;
  entry.done = true;
  entry.closeToast?.();
  await entry.fn();
  return entry;
}

// Kleine Helfer für Oberfläche und Formatierung. Texte landen immer als Textknoten im DOM.

const SVG_TAGS = new Set(['svg', 'path', 'line', 'circle', 'rect', 'g', 'text']);

export const h = (tag, props = {}, ...children) => {
  const svg = SVG_TAGS.has(tag);
  const el = svg ? document.createElementNS('http://www.w3.org/2000/svg', tag) : document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'value') el.value = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  el.append(...children.flat(Infinity).filter(c => c !== null && c !== undefined && c !== false));
  return el;
};

const ICONS = {
  train: 'M3 9v6M6 6v12M18 6v12M21 9v6M6 12h12',
  history: 'M12 7v5l3 2M4 12a8 8 0 1 0 2.5-5.8L4 8.5M4 4v4.5h4.5',
  stats: 'M4 20h16M7 16v-5M12 16V6M17 16v-8',
  plan: 'M9 6h11M9 12h11M9 18h11M4.5 6h.01M4.5 12h.01M4.5 18h.01',
  gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  back: 'M15 5l-7 7 7 7',
  next: 'M9 5l7 7-7 7',
  up: 'M6 14l6-6 6 6',
  down: 'M6 10l6 6 6-6',
  trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13',
  reset: 'M4 12a8 8 0 1 0 2.5-5.8L4 8.5M4 4v4.5h4.5',
  swap: 'M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4',
  close: 'M6 6l12 12M18 6L6 18',
  list: 'M4 6h16M4 12h16M4 18h16'
};
export const icon = name =>
  h('svg', { viewBox: '0 0 24 24', class: 'icon', 'aria-hidden': 'true' }, h('path', { d: ICONS[name] }));

const num = (v, max) => new Intl.NumberFormat('de-AT', { maximumFractionDigits: max, useGrouping: 'always' }).format(v);
export const fmt = {
  kg: v => num(v, 2),
  one: v => num(v, 1),
  int: v => num(v, 0),
  weight: v => (v > 0 ? `${num(v, 2)} kg` : 'Körpergewicht'),
  date: s => new Intl.DateTimeFormat('de-AT', { day: 'numeric', month: 'short', year: 'numeric' }).format(toDate(s)),
  dateShort: s => new Intl.DateTimeFormat('de-AT', { day: 'numeric', month: 'numeric' }).format(toDate(s)),
  dateLong: s => new Intl.DateTimeFormat('de-AT', { weekday: 'long', day: 'numeric', month: 'long' }).format(toDate(s)),
  clock: sec => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, '0')}`,
  reps: e => (e.repMin === e.repMax ? `${e.repMin}` : `${e.repMin} bis ${e.repMax}`),
  count: (n, one, many) => `${num(n, 0)} ${n === 1 ? one : many}`
};
const toDate = s => {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d, 12);
};

/** Liest Zahlen mit Komma oder Punkt, leere oder ungültige Eingabe ergibt null. */
export const parseNum = text => {
  const t = String(text).trim().replace(',', '.');
  if (!/^\d+(\.\d*)?$|^\.\d+$/.test(t)) return null;
  return Math.round(parseFloat(t) * 100) / 100;
};

let toastTimer;
export const toast = text => {
  const el = document.getElementById('toast');
  el.textContent = text;
  clearTimeout(toastTimer);
  // Als Popover liegt die Meldung auch über geöffneten Dialogen.
  if (el.matches(':popover-open')) el.hidePopover();
  el.showPopover();
  toastTimer = setTimeout(() => el.hidePopover(), 3000);
};

/** Öffnet ein Blatt von unten. Die Zurück-Geste von Android schließt es. */
export const sheet = (title, build) => {
  const dialog = h('dialog', { 'aria-label': title });
  const close = () => dialog.close();
  dialog.append(
    h('header', { class: 'sheet-head' }, h('h2', {}, title),
      h('button', { class: 'icon-btn', 'aria-label': 'Schließen', onclick: close }, icon('close'))),
    h('div', { class: 'sheet-body' }, build(close))
  );
  dialog.addEventListener('click', e => { if (e.target === dialog) close(); });
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
};

export const confirmSheet = (title, text, action, onConfirm) =>
  sheet(title, close => [
    h('p', {}, text),
    h('div', { class: 'btn-row' },
      h('button', { class: 'btn', onclick: close }, 'Abbrechen'),
      h('button', { class: 'btn danger', onclick: () => { close(); onConfirm(); } }, action))
  ]);

// Linien- und Säulendiagramm als SVG, jeweils mit Ablesehilfe und Tabellenansicht.
import { h, fmt } from './dom.js';
import { parseDate } from './stats.js';

const HEIGHT = 190;
const EDGE = { top: 22, right: 14, bottom: 24 };

const ticks = (min, max, count = 4) => {
  const raw = (max - min || Math.abs(max) || 1) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= raw);
  const from = Math.floor(min / step) * step;
  const out = [];
  for (let v = from; v < max + step * 0.999; v += step) out.push(Math.round(v * 1e6) / 1e6);
  return out;
};

/**
 * @param {{type:'line'|'bar', points:{date:string,value:number}[], unit:string, label:string,
 *          format?:Function, dateLabel?:Function, width:number}} o
 */
export const chart = o => {
  const { type, points, unit, label, width } = o;
  const format = o.format || fmt.one;
  const dateLabel = o.dateLabel || fmt.date;
  const values = points.map(p => p.value);
  const t = type === 'bar' ? ticks(0, Math.max(...values, 1)) : ticks(Math.min(...values), Math.max(...values));
  const [lo, hi] = [t[0], t.length > 1 ? t[t.length - 1] : t[0] + 1];
  const PAD = { ...EDGE, left: 14 + 7 * Math.max(...t.map(v => format(v).length)) };
  const innerW = width - PAD.left - PAD.right;
  const innerH = HEIGHT - PAD.top - PAD.bottom;
  const y = v => PAD.top + innerH * (1 - (v - lo) / (hi - lo));

  const times = points.map(p => parseDate(p.date).getTime());
  const span = times[times.length - 1] - times[0];
  const band = innerW / points.length;
  const x = i => {
    if (type === 'bar') return PAD.left + band * (i + 0.5);
    return span ? PAD.left + 6 + (innerW - 12) * ((times[i] - times[0]) / span) : PAD.left + innerW / 2;
  };

  const svg = h('svg', {
    viewBox: `0 0 ${width} ${HEIGHT}`, width, height: HEIGHT, class: 'chart', role: 'img', tabindex: 0,
    'aria-label': `${label}, ${points.length} Werte, zuletzt ${format(values[values.length - 1])} ${unit}`
  });
  for (const v of t) {
    svg.append(
      h('line', { x1: PAD.left, x2: width - PAD.right, y1: y(v), y2: y(v), class: v === lo ? 'axis' : 'grid' }),
      h('text', { x: PAD.left - 8, y: y(v) + 4, class: 'tick', 'text-anchor': 'end' }, format(v))
    );
  }
  const last = points.length - 1;
  svg.append(h('text', { x: last ? PAD.left : x(0), y: HEIGHT - 6, class: 'tick', 'text-anchor': last ? 'start' : 'middle' }, dateLabel(points[0].date)));
  if (last) svg.append(h('text', { x: width - PAD.right, y: HEIGHT - 6, class: 'tick', 'text-anchor': 'end' }, dateLabel(points[last].date)));

  const marks = [];
  if (type === 'bar') {
    const w = Math.min(24, Math.max(2, band - 2));
    points.forEach((p, i) => {
      const top = y(p.value);
      const height = y(lo) - top;
      const r = Math.min(4, w / 2, height);
      const left = x(i) - w / 2;
      const d = height <= 0 ? '' :
        `M${left} ${y(lo)}V${top + r}Q${left} ${top} ${left + r} ${top}H${left + w - r}Q${left + w} ${top} ${left + w} ${top + r}V${y(lo)}Z`;
      marks.push(h('path', { d, class: 'col' }));
    });
    svg.append(...marks);
  } else {
    svg.append(h('path', { class: 'line', d: points.map((p, i) => `${i ? 'L' : 'M'}${x(i)} ${y(p.value)}`).join('') }));
    svg.append(h('circle', { cx: x(last), cy: y(values[last]), r: 5, class: 'dot' }));
  }

  const cross = h('line', { y1: PAD.top, y2: y(lo), class: 'cross' });
  const dot = h('circle', { r: 5, class: 'dot' });
  const tipValue = h('strong');
  const tipDate = h('span');
  const tip = h('div', { class: 'tip' }, tipValue, tipDate);
  const hover = h('g', { visibility: 'hidden' }, type === 'line' ? [cross, dot] : []);
  svg.append(hover);

  let selected = -1;
  const show = i => {
    selected = i;
    const px = x(i);
    cross.setAttribute('x1', px);
    cross.setAttribute('x2', px);
    dot.setAttribute('cx', px);
    dot.setAttribute('cy', y(values[i]));
    hover.setAttribute('visibility', 'visible');
    marks.forEach((m, j) => m.classList.toggle('on', j === i));
    tipValue.textContent = `${format(values[i])} ${unit}`;
    tipDate.textContent = dateLabel(points[i].date);
    tip.classList.add('show');
    tip.style.left = `${Math.min(width - 60, Math.max(60, px))}px`;
  };
  const hide = () => {
    selected = -1;
    hover.setAttribute('visibility', 'hidden');
    marks.forEach(m => m.classList.remove('on'));
    tip.classList.remove('show');
  };
  const pick = e => {
    const px = (e.clientX - svg.getBoundingClientRect().left) * (width / svg.getBoundingClientRect().width);
    let best = 0;
    points.forEach((_, i) => { if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i; });
    show(best);
  };
  svg.addEventListener('pointerdown', pick);
  svg.addEventListener('pointermove', pick);
  svg.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') hide(); });
  svg.addEventListener('blur', hide);
  svg.addEventListener('keydown', e => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
    if (!step) return;
    e.preventDefault();
    show(Math.min(last, Math.max(0, selected < 0 ? last : selected + step)));
  });

  return h('div', { class: 'chart-wrap' }, tip, svg,
    h('details', {}, h('summary', {}, 'Werte als Tabelle'),
      h('table', {},
        h('thead', {}, h('tr', {}, h('th', {}, 'Datum'), h('th', { class: 'num' }, unit))),
        h('tbody', {}, [...points].reverse().map(p =>
          h('tr', {}, h('td', {}, dateLabel(p.date)), h('td', { class: 'num' }, format(p.value))))))));
};

/** Kleine Verlaufslinie ohne Achsen, der aktuelle Wert ist hervorgehoben. Die Zahlen stehen daneben. */
export const sparkline = points => {
  const [w, hgt, pad] = [72, 30, 5];
  const values = points.map(p => p.value);
  const times = points.map(p => parseDate(p.date).getTime());
  const [lo, hi] = [Math.min(...values), Math.max(...values)];
  const span = times[times.length - 1] - times[0];
  const x = i => (span ? pad + (w - 2 * pad) * ((times[i] - times[0]) / span) : w - pad);
  const y = v => (hi > lo ? pad + (hgt - 2 * pad) * (1 - (v - lo) / (hi - lo)) : hgt / 2);
  const last = values.length - 1;
  return h('svg', { viewBox: `0 0 ${w} ${hgt}`, width: w, height: hgt, class: 'spark', 'aria-hidden': 'true' },
    last > 0 && h('path', { d: values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('') }),
    h('circle', { cx: x(last), cy: y(values[last]), r: 4 }));
};

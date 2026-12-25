// Progress over time: a point is the average of a day, a week or a month
import { t, locale } from './i18n.js';
import { report, STAGES } from './steps.js';
import { stageAverages } from './report.js';
import { weekStart } from './periods.js';
import { el, svg, mean, hover, solvesText } from './ui.js';

const START = {
  day: (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()),
  week: weekStart,
  month: (d) => new Date(d.getFullYear(), d.getMonth(), 1),
};
const clean = (s) => { const r = s.raw && report(s); return r && r.exec > 0 ? r : null; };
const METRICS = {
  time: ['Solve time, s', (s) => s.time / 1000, 1],
  tps: ['TPS without pauses', (s) => { const r = clean(s); return r && s.turns / (r.exec / 1000); }, 1],
  full: ['TPS with pauses', (s) => (s.time > 0 ? s.turns / (s.time / 1000) : null), 1],
  turns: ['Turns per solve', (s) => s.turns, 0],
  pauses: ['Share of pauses, %', (s) => { const r = clean(s); return r && (r.think / (r.think + r.exec)) * 100; }, 0],
};

/** [{ at, solves }] oldest first, empty periods are left out */
export function buckets(solves, unit) {
  const map = new Map();
  for (const s of solves) { const at = +START[unit](new Date(s.date)); if (!map.has(at)) map.set(at, []); map.get(at).push(s); }
  return [...map].sort((a, b) => a[0] - b[0]).map(([at, list]) => ({ at, solves: list }));
}
export const average = (list, id) => mean(list.map(METRICS[id][1]).filter((v) => v !== null));

const nice = (range) => { const p = 10 ** Math.floor(Math.log10(range)); return [1, 2, 5, 10].map((k) => k * p).find((s) => range / s <= 4) ?? p * 10; };

/** lines: [{ className, name, points: [[bucket, value], ...] }]. All charts share one date axis, so they line up */
function chart(title, lines, all, unit, digits, last) {
  const W = 960, L = 44, R = 20, T = 10, B = last ? 26 : 8, H = (lines.length > 1 ? 220 : 124) + B;
  const values = lines.flatMap((l) => l.points.map((p) => p[1]));
  let lo = Math.min(...values), hi = Math.max(...values);
  if (hi - lo < hi * 0.1) { lo -= hi * 0.05; hi += hi * 0.05; }
  const step = nice(hi - lo || 1), y0 = Math.max(0, Math.floor(lo / step) * step), y1 = Math.ceil(hi / step) * step || step;
  const from = all[0].at, span = all.at(-1).at - from;
  const x = (at) => (span ? L + 8 + ((at - from) / span) * (W - L - R - 16) : (L + W - R) / 2);
  const y = (v) => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
  const g = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': title });
  for (let v = y0; v <= y1 + step / 1e6; v += step) {
    g.append(svg('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'grid' }), svg('text', { x: L - 8, y: y(v) + 4, 'text-anchor': 'end' }, String(+v.toFixed(2))));
  }
  const day = (at) => new Date(at).toLocaleDateString(locale(), unit === 'month' ? { month: 'short', year: 'numeric' } : { day: 'numeric', month: 'short' });
  if (last) {
    let free = -Infinity;
    for (const b of all) if (x(b.at) - free > 78) { free = x(b.at); g.append(svg('text', { x: free, y: H - 6, 'text-anchor': free < L + 30 ? 'start' : free > W - R - 30 ? 'end' : 'middle' }, day(b.at))); }
  }
  for (const l of lines) {
    const line = svg('g', { class: `trend ${l.className}` });
    line.append(svg('path', { d: l.points.map(([b, v], i) => `${i ? 'L' : 'M'}${x(b.at).toFixed(1)} ${y(v).toFixed(1)}`).join('') }));
    for (const [b, v] of l.points) {
      const dot = svg('circle', { cx: x(b.at), cy: y(v), r: 4 }), hit = svg('circle', { cx: x(b.at), cy: y(v), r: 11, class: 'hit' });
      hover(hit, () => [v.toFixed(digits), l.name, unit === 'week' ? t('week from {date}', { date: day(b.at) }) : day(b.at), solvesText(b.solves.length)]);
      line.append(dot, hit);
    }
    g.append(line);
  }
  return el('figure', { className: 'growth' }, el('figcaption', { textContent: title }), g);
}

const view = { unit: 'day', on: new Set(['time', 'tps', 'pauses']) };
/** solves without a DNF, mine - those of the method whose stages are shown */
export function growthPage(solves, mine, rerender) {
  const all = buckets(solves, view.unit);
  const press = (text, on, run) => el('button', { textContent: text, ariaPressed: String(on), onclick: () => { run(); rerender(); } });
  const units = el('div', { className: 'segment fit', role: 'group', ariaLabel: t('Average over') }, ...[['day', t('By day')], ['week', t('By week')], ['month', t('By month')]].map(([id, name]) => press(name, view.unit === id, () => { view.unit = id; })));
  const flip = (id) => () => { if (!view.on.delete(id)) view.on.add(id); };
  const toggles = el('div', { className: 'chips', role: 'group', ariaLabel: t('What to show') }, ...Object.entries(METRICS).map(([id, [name]]) => press(t(name), view.on.has(id), flip(id))), press(t('Stages, s'), view.on.has('stages'), flip('stages')));

  const shown = Object.entries(METRICS).filter(([id]) => view.on.has(id)).map(([id, [name, , digits]]) => [t(name), [{ className: 'main', name: t(name), points: all.map((b) => [b, average(b.solves, id)]).filter((p) => p[1] !== null) }], digits]);
  let legend = null;
  if (view.on.has('stages')) {
    const own = new Set(mine), parts = all.map((b) => [b, stageAverages(b.solves.filter((s) => own.has(s) && s.raw))]).filter(([, list]) => list.length);
    const ids = Object.keys(STAGES).filter((id) => parts.some(([, list]) => list.some((s) => s.id === id)));
    if (ids.length) {
      shown.push([t('Stages, s'), ids.map((id) => ({ className: id, name: STAGES[id], points: parts.map(([b, list]) => [b, (list.find((s) => s.id === id)?.ms ?? 0) / 1000]) })), 1]);
      legend = el('div', { className: 'keys' }, ...ids.map((id) => el('span', {}, el('i', { className: `key ${id}` }), STAGES[id])));
    }
  }
  const charts = shown.filter(([, lines]) => lines.some((l) => l.points.length));
  return [units, toggles, ...charts.map(([title, lines, digits], i) => chart(title, lines, all, view.unit, digits, i === charts.length - 1)), legend,
    all.length === 1 ? el('p', { className: 'note', textContent: t('One point so far. The line appears when there are solves from different days.') }) : null].filter(Boolean);
}

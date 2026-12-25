// Solving modes: what they are called, series of five, and what is shown about them
import { averageOf } from './cube.js';
import { t } from './i18n.js';
import { CASES } from './cases.js';
import { STAGES, LEVELS, METHODS } from './steps.js';
import { el, fmt, mean } from './ui.js';

export const MODES = { timer: 'Timer', ao5: 'Series of five', comp: 'Competition', stage: 'Stage training', oll: 'OLL trainer', pll: 'PLL trainer', race: 'Race against yourself', calm: 'No pauses' };
export const isSeries = (mode) => mode === 'ao5' || mode === 'comp';
export const isCase = (mode) => mode === 'oll' || mode === 'pll';

/** Five solves in a row, the best and the worst are dropped. A DNF is Infinity, two of them make the average a DNF */
export class Series {
  constructor(mode) { this.mode = mode; this.times = []; }
  add(ms) { this.times.push(ms); }
  get done() { return this.times.length === 5; }
  get average() { return averageOf(this.times, 5); }
  /** [lowest, highest] average that can still come out. Before the fourth solve the lowest means the rest go at best speed */
  outlook(best) {
    const left = 5 - this.times.length, ao5 = (fill) => averageOf([...this.times, ...Array(left).fill(fill)], 5);
    if (left === 1) return [ao5(0), ao5(Infinity)];
    return [best ? ao5(best) : null, null];
  }
}

const chip = (text, className = '') => el('span', { className: `try ${className}`, textContent: text });
export function seriesInfo(series, best, record) {
  const { times } = series, lo = times.indexOf(Math.min(...times)), hi = times.lastIndexOf(Math.max(...times));
  const chips = Array.from({ length: 5 }, (_, i) => (i >= times.length ? chip('', 'empty') : series.done && (i === lo || i === hi) ? chip(`(${fmt(times[i])})`, 'dropped') : chip(fmt(times[i]))));
  let text;
  if (series.done) text = t('Average {x}', { x: fmt(series.average) }) + (record !== null && series.average <= record ? `, ${t('the best series')}` : record !== null ? `, ${t('the best was {x}', { x: fmt(record) })}` : '');
  else if (!times.length) text = record === null ? t('Five solves, the best and the worst are dropped') : t('Best series {x}', { x: fmt(record) });
  else {
    const [low, high] = series.outlook(best);
    text = high !== null ? t('Average will be from {a} to {b}', { a: fmt(low), b: fmt(high) }) : low !== null ? t('At your record pace the average will be {x}', { x: fmt(low) }) : '';
  }
  return [el('span', { className: 'tries' }, ...chips), el('span', { className: series.done ? 'total' : '', textContent: text })];
}

const times = (list) => list.map((d) => d.time);
export function stageInfo(drills, stage, method, last) {
  const own = drills.filter((d) => d.kind === 'stage' && d.stage === stage && d.method === method);
  if (!own.length) return [el('span', { textContent: t('The whole cube is solved, but only the stage is timed') })];
  const parts = [[t('Best'), Math.min(...times(own))], ['ao5', averageOf(times(own), 5)], [t('Attempts'), null]];
  return [last ? el('b', { textContent: fmt(last.time) }) : null, ...parts.map(([k, v]) => el('span', { textContent: `${k} ${v === null && k !== 'ao5' ? own.length : fmt(v)}` }))].filter(Boolean);
}

export function caseInfo(set, last) {
  if (!last) return [el('span', { textContent: t(set === 'oll' ? 'Hold the last layer up and turn it to one colour' : 'Hold the last layer up and finish the cube') })];
  return [el('b', { textContent: `${set.toUpperCase()} ${last.case}` }), el('span', { textContent: t('recognised in {a}, done in {b}', { a: fmt(last.look), b: fmt(last.time - last.look) }) }), el('span', { className: 'alg', textContent: CASES[set][last.case] })];
}

export const calmInfo = (now, usual) => [el('b', { textContent: t('Pauses before the last layer: {n}', { n: now ?? 0 }) }), usual === null ? null : el('span', { textContent: t('usually {x}', { x: usual.toFixed(1) }) })].filter(Boolean);
export const signedTime = (ms) => (ms > 0 ? '+' : '-') + fmt(Math.abs(ms));

/** Training part of the statistics */
export function trainingPage(drills, series) {
  const out = [], cell = (text) => el('td', { className: 'num', textContent: text });
  const table = (names, rows) => el('table', { className: 'report' }, el('thead', {}, el('tr', {}, ...names.map((n, i) => el('th', { textContent: n, className: i ? 'num' : '' })))), el('tbody', {}, ...rows.map((r) => el('tr', {}, el('td', { textContent: r[0] }), ...r.slice(1).map(cell)))));
  const avg5 = (l) => mean(l.slice(-5));

  const kinds = ['ao5', 'comp'].map((m) => [m, series.filter((s) => s.mode === m)]).filter(([, l]) => l.length);
  if (kinds.length) out.push(el('h3', { textContent: t('Series') }), table([t('Mode'), t('Count'), t('Best'), t('Last')], kinds.map(([m, l]) => [t(MODES[m]), l.length, fmt(Math.min(...l.map((s) => s.average ?? Infinity))), fmt(l.at(-1).average ?? Infinity)])));

  const stages = Object.entries(LEVELS).flatMap(([m, ids]) => ids.map((id) => [m, id, times(drills.filter((d) => d.kind === 'stage' && d.method === m && d.stage === id))])).filter(([, , l]) => l.length);
  if (stages.length) out.push(el('h3', { textContent: t('Stage training') }), table([t('Stage'), t('Count'), t('Best'), t('Average of the last 5')], stages.map(([m, id, l]) => [`${STAGES[id]}, ${METHODS[m]}`, l.length, fmt(Math.min(...l)), fmt(avg5(l))])));

  for (const set of ['oll', 'pll']) {
    const by = Map.groupBy(drills.filter((d) => d.kind === set), (d) => d.case);
    if (!by.size) continue;
    const rows = [...by].map(([id, l]) => [id, l, avg5(times(l))]).sort((a, b) => b[2] - a[2]);
    out.push(el('h3', { textContent: `${t(MODES[set])}: ${t('slowest first')}` }), table([t('Case'), t('Count'), t('Recognition'), t('Execution'), t('Average of the last 5')],
      rows.map(([id, l, a]) => [id, l.length, fmt(avg5(l.map((d) => d.look))), fmt(avg5(l.map((d) => d.time - d.look))), fmt(a)])));
  }
  return out;
}

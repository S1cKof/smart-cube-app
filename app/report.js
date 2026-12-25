// Single solve screen and overall statistics
import { t, locale } from './i18n.js';
import { report, methodOf, METHODS, STAGES, FACE_COLOR, PAUSE_MS } from './steps.js';
import { averageOf } from './cube.js';
import { insights } from './insights.js';
import { growthPage } from './growth.js';
import { el, fmt, movesText, mean, hover, hideTip, solvesText, svg, medal } from './ui.js';

const pct = (a, b) => (b ? Math.round((a / b) * 100) + '%' : '-');
const signed = (ms) => (ms > 0 ? '+' : '-') + fmt(Math.abs(ms));
const cell = (text, className = 'num') => el('td', { className, textContent: text });
const head = (...names) => el('tr', {}, ...names.map((n, i) => el('th', { textContent: n, scope: 'col', className: i ? 'num' : '' })));

/** TPS without pauses, with pauses in brackets: 7.4 (3.5). Without move times only the second is known */
export const tpsPair = (solves) => {
  const clean = solves.map((s) => [s, report(s)]).filter(([, r]) => r?.exec > 0).map(([s, r]) => s.turns / (r.exec / 1000));
  const full = solves.filter((s) => s.time > 0).map((s) => s.turns / (s.time / 1000));
  return `${clean.length ? mean(clean).toFixed(1) : '-'} (${full.length ? mean(full).toFixed(1) : '-'})`;
};

/** Stage averages. A stage with no moves counts as 0 so that the averages add up to the total time */
export function stageAverages(solves) {
  const reps = solves.map(report).filter(Boolean);
  return Object.keys(STAGES).map((id) => {
    const all = reps.map((r) => r.stages.find((s) => s.id === id));
    const had = all.filter(Boolean);
    const avg = (k) => mean(all.map((s) => s?.[k] ?? 0));
    return { id, n: had.length, of: reps.length, ms: avg('ms'), think: avg('think'), exec: avg('exec'), turns: avg('turns'), pauses: avg('pauses'),
      typical: mean(had.map((s) => s.ms)), best: had.length ? Math.min(...had.map((s) => s.ms)) : null };
  }).filter((s) => s.n);
}

/** Solve timeline: pauses are pale, moves are bright */
function timeline(r, total) {
  const bar = el('div', { className: 'timeline' });
  for (const s of r.steps) {
    const box = el('div', { className: `step ${s.stage}` });
    box.style.flex = `${Math.max(s.ms, 1)} 0 0`;
    let kind = null, sum = 0;
    const push = () => { if (kind === null) return; const i = el('i', { className: kind }); i.style.flex = `${Math.max(sum, 1)} 0 0`; box.append(i); };
    for (let i = s.from; i < s.to; i++) {
      const g = r.times[i + 1] - r.times[i], k = g > PAUSE_MS ? 'pause' : 'go';
      if (k !== kind) { push(); kind = k; sum = 0; }
      sum += g;
    }
    push();
    hover(box, () => [fmt(s.ms), s.name, t('thinking {a}, turning {b}', { a: fmt(s.think), b: fmt(s.exec) }), s.moves]);
    bar.append(box);
  }
  const secs = total / 1000, every = [1, 2, 5, 10, 20, 30, 60].find((x) => secs / x <= 9) || 120;
  const axis = el('div', { className: 'time-axis' });
  for (let at = 0; at <= secs; at += every) { const m = el('span', { textContent: t('{x} s', { x: at }) }); m.style.left = `${(at / secs) * 100}%`; axis.append(m); }
  return el('div', {}, bar, axis);
}

const facts = (rows) => el('dl', { className: 'facts' }, ...rows.map(([k, v]) => el('div', {}, el('dt', { textContent: k }), el('dd', { textContent: v }))));

/** Place among all solves: 1 is the best */
export const placeOf = (solve, all) => 1 + all.filter((s) => s !== solve && !s.dnf && s.time < solve.time).length;

/** Thin stage bar for the list. Its length is the time relative to the longest solve */
export function miniBar(solve, longest) {
  const r = report(solve);
  if (!r) return null;
  const bar = el('span', { className: 'mini' }, ...r.stages.map((g) => { const i = el('i', { className: g.id }); i.style.flex = `${Math.max(g.ms, 1)} 0 0`; return i; }));
  bar.style.width = `${Math.max(12, (solve.time / longest) * 100)}%`;
  return bar;
}

/** Result of the solve that has just ended in one phrase */
export function verdict(solve, others) {
  others = others.filter((s) => !s.dnf);
  if (solve.dnf) return { place: Infinity, earned: [], record: false, node: el('div', { className: 'verdict' }, el('div', {}, el('b', { textContent: 'DNF' }), el('span', { textContent: t('This solve does not count in records and averages') }))) };
  const place = placeOf(solve, others), avg = mean(others.map((s) => s.time));
  const prev = others.length ? Math.min(...others.map((s) => s.time)) : null;
  const vsAvg = avg === null ? '' : Math.abs(solve.time - avg) < 10 ? t('Exactly your average time') : t(solve.time < avg ? '{x} faster than your average' : '{x} slower than your average', { x: fmt(Math.abs(solve.time - avg)) });
  let title, text = vsAvg;
  if (prev === null) { title = t('First solve recorded'); text = t('The next ones will be compared with it'); }
  else if (place === 1) { title = t('New record'); text = t('{x} faster than the previous record {y}', { x: fmt(prev - solve.time), y: fmt(prev) }); }
  else if (place <= 3) title = t(place === 2 ? 'Second best time ever' : 'Third best time ever');
  else title = solve.time < avg ? t('Faster than usual') : t('Place {n} of {all}', { n: place, all: others.length + 1 });
  const earned = newBadges(solve, others);
  return { place, earned, record: prev !== null && place === 1, node: el('div', { className: 'verdict' }, place <= 3 ? medal(place, 42) : null, el('div', {}, el('b', { textContent: title }), el('span', { textContent: text }), earned.length ? el('span', { className: 'earned', textContent: t(earned.length > 1 ? 'New achievements: {list}' : 'New achievement: {list}', { list: earned.join(', ') }) }) : null)) };
}

/** Achievements: [title, note, earned or not, sticker colour] */
function badgeList(all) {
  const solves = all.filter((s) => !s.dnf);
  if (!solves.length) return [];
  const best = Math.min(...solves.map((s) => s.time)) / 1000, n = solves.length;
  const turns = Math.min(...solves.map((s) => s.turns)), reps = solves.map((s) => [s, report(s)]).filter(([, r]) => r);
  const calm = Math.min(1, ...reps.map(([, r]) => r.think / r.times.at(-1))), crossed = reps.filter(([s]) => methodOf(s) !== 'roux'), paired = reps.filter(([s]) => methodOf(s) === 'cfop'), cross = Math.min(Infinity, ...crossed.map(([, r]) => r.stages.find((g) => g.id === 'cross')?.ms ?? Infinity)) / 1000;
  const pairs = Math.max(0, ...paired.map(([, r]) => r.steps.filter((x) => x.kind === 'pair').length));
  const left = (goal) => t('{x} to go', { x: fmt((best - goal) * 1000 + 10) });
  const time = [40, 35, 30, 25, 20, 15, 10], next = time.findIndex((x) => best >= x);
  const count = [10, 50, 100, 500, 1000], nextN = count.findIndex((c) => n < c);
  const out = [];
  time.slice(0, next < 0 ? time.length : next).slice(-2).forEach((x) => out.push([t('Under {x}\u00a0s', { x }), t('Best {x}', { x: fmt(best * 1000) }), true, '#ffd21c']));
  if (next >= 0) out.push([t('Under {x}\u00a0s', { x: time[next] }), left(time[next]), false, '#ffd21c']);
  count.slice(0, nextN < 0 ? count.length : nextN).slice(-1).forEach((c) => out.push([t('{n} solves', { n: c }), t('{n} in total', { n }), true, '#1f62d6']));
  if (nextN >= 0) out.push([t('{n} solves', { n: count[nextN] }), t('{n} done', { n }), false, '#1f62d6']);
  const one = (title, ok, now, color) => out.push([title, now, ok, color]);
  one(t('Under 100 moves'), turns < 100, t('Best {x}', { x: turns }), '#13a24a');
  if (turns < 100) one(t('Under 80 moves'), turns < 80, t('Best {x}', { x: turns }), '#13a24a');
  if (reps.length) {
    one(t('Pauses under 40%'), calm < 0.4, t('Best {x}', { x: `${Math.round(calm * 100)}%` }), '#ff7a1a');
  }
  // Goals of a method are only shown to those who use it
  if (crossed.length) {
    one(t('Cross in 3 s'), cross < 3, t('Best {x}', { x: fmt(cross * 1000) }), '#f4f5f2');
  }
  if (paired.length) {
    one(t('F2L with 4 pairs'), pairs >= 4, t('Best {n} of 4', { n: pairs }), '#d9262e');
  }
  return out;
}

/** Achievements earned by this very solve */
export function newBadges(solve, others) {
  if (!others.length) return [];
  const titles = (l) => badgeList(l).filter((b) => b[2]).map((b) => b[0]);
  const had = titles(others);
  return titles([...others, solve]).filter((x) => !had.includes(x));
}

function badges(solves) {
  return el('div', { className: 'badges' }, ...badgeList(solves).map(([title, text, ok, color]) => el('div', { className: `badge${ok ? '' : ' locked'}` },
    svg('svg', { width: 34, height: 34, viewBox: '0 0 34 34', 'aria-hidden': 'true' },
      svg('rect', { x: 1, y: 1, width: 32, height: 32, rx: 8, fill: ok ? color : 'none', stroke: ok ? color : 'var(--dim)', 'stroke-width': 2 }),
      ok ? svg('path', { d: 'M10 17.5l5 5 9.5-11', fill: 'none', stroke: 'var(--ink)', 'stroke-width': 3.5, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })
        : svg('path', { d: 'M11 16v-3a6 6 0 0 1 12 0v3M10 16h14v9H10z', fill: 'none', stroke: 'var(--dim)', 'stroke-width': 2.2, 'stroke-linejoin': 'round' })),
    el('div', {}, el('b', { textContent: title }), el('small', { textContent: ok ? t('Earned') : text })))));
}

let spoilerOpen = false; // until the app is closed
/** Detailed breakdown of one solve. others - the solves to compare with */
export function solveReport(solve, others, extra = null) {
  let r = null;
  try { r = report(solve); } catch (e) { console.warn(e); }
  if (!r) return [el('p', { className: 'note', textContent: t('Move times were not saved for this solve, so there is no breakdown.') }), extra].filter(Boolean);
  // Stages are only compared with solves of the same method
  const same = others.filter((s) => methodOf(s) === methodOf(solve) && !s.dnf);
  others = others.filter((s) => !s.dnf);
  const usual = Object.fromEntries(stageAverages(same).map((s) => [s.id, s]));
  const avg = mean(others.map((s) => s.time));
  const body = el('tbody');
  for (const g of r.stages) {
    const steps = r.steps.filter((s) => s.stage === g.id);
    const u = usual[g.id];
    const diff = u ? g.ms - u.typical : null;
    const only = steps.length === 1 ? steps[0] : null;
    const title = el('td', {}, el('i', { className: `key ${g.id}` }), el('b', { textContent: STAGES[g.id] }));
    if (only && only.name !== STAGES[g.id]) title.append(el('span', { className: 'alg', textContent: only.name }));
    const row = el('tr', { className: 'stage' }, title, el('td', { className: 'moves', textContent: only ? only.moves : '' }),
      cell(fmt(g.think)), cell(fmt(g.exec)), cell(g.turns), el('td', { className: 'num' }, el('b', { textContent: fmt(g.ms) })),
      el('td', { className: `num ${diff === null || Math.abs(diff) < 300 ? '' : diff < 0 ? 'better' : 'worse'}`, textContent: diff === null ? '' : signed(diff) }));
    body.append(row);
    if (!only) for (const s of steps)
      body.append(el('tr', {}, el('td', { className: 'sub', textContent: s.name + (s.done === false ? t(', unfinished') : '') }),
        el('td', { className: 'moves', textContent: s.moves }), cell(fmt(s.think)), cell(fmt(s.exec)), cell(s.turns), cell(fmt(s.ms)), cell('')));
  }
  const cols = head(t('Stage'), t('Moves'), t('Thinking'), t('Turning'), t('Turns'), t('Time'), t('Vs usual'));
  cols.children[1].className = '';
  const longest = [...r.steps].sort((a, b) => b.think - a.think)[0];
  const lost = (solve.notes || []).includes('resync');
  let notes = null;
  try { notes = insights(solve, same); } catch (e) { console.warn(e); }
  return [
    notes?.text.length ? el('p', { className: 'summary', textContent: notes.text.join(' ') }) : null,
    notes?.items.length ? el('div', { className: 'insights' }, ...notes.items.map((i) => el('div', { className: `insight ${i.good ? 'good' : 'bad'}`, title: i.good ? t('How much time this saved') : t('How much time this cost') },
      el('b', { textContent: i.title }), el('small', { textContent: i.text }), el('strong', { textContent: signed(i.ms) })))) : null,
    facts([[t('Thinking'), `${fmt(r.think)} (${pct(r.think, r.times.at(-1))})`], [t('Turning'), fmt(r.exec)], [t('Turns'), solve.turns], [t('TPS (with pauses)'), tpsPair([solve])],
      [t('Turn in a burst'), r.turnMs === null ? '-' : t('{x} ms', { x: Math.round(r.turnMs) })], [t('Vs average'), avg === null ? '-' : signed(solve.time - avg)]]),
    timeline(r, r.times.at(-1)),
    el('p', { className: 'note', textContent: t('Pale: pauses longer than {x} s, bright: turns.', { x: PAUSE_MS / 1000 }) + (longest?.think ? t(' You thought the longest here: {step}, {x}.', { step: longest.name.toLowerCase(), x: fmt(longest.think) }) : '') }),
    lost ? el('p', { className: 'note worse', textContent: t('Some moves were lost over the link, the breakdown may be inaccurate.') }) : null,
    el('details', { className: 'spoiler', open: spoilerOpen, ontoggle: (e) => { spoilerOpen = e.target.open; } }, el('summary', { textContent: t('All moves by stage') }),
    el('table', { className: 'report' }, el('thead', {}, cols), body),
    el('p', { className: 'note', textContent: t('Moves are written with {up} on top and {front} in front. Last layer algorithms are shown from the side they are done from.', { up: FACE_COLOR[r.up], front: FACE_COLOR[r.front] }) }), extra),
  ].filter(Boolean);
}

const EARLY = ['cross', 'corners', 'mid', 'f2l', 'fb', 'sb', 'cmll', 'lse']; // no algorithms to list
/** All uses of last layer algorithms and ways to solve F2L */
export function algorithmStats(solves) {
  const map = new Map();
  for (const s of solves) for (const x of report(s)?.steps ?? []) {
    const key = x.kind ? `F2L: ${t(x.kind)}` : x.auf || EARLY.includes(x.stage) ? null : x.alg ?? t('{stage}, other', { stage: STAGES[x.stage] });
    if (!key) continue;
    if (!map.has(key)) map.set(key, []);
    map.get(key).push(x);
  }
  return [...map].map(([name, l]) => ({ name, early: !!l[0].kind, stage: l[0].stage, n: l.length, ms: mean(l.map((x) => x.ms)), think: mean(l.map((x) => x.think)),
    exec: mean(l.map((x) => x.exec)), turns: mean(l.map((x) => x.turns)), best: Math.min(...l.map((x) => x.ms)) }))
    .sort((a, b) => a.early === b.early ? b.n * b.ms - a.n * a.ms : a.early ? -1 : 1);
}


function timesChart(solves, offset, open) {
  const W = 960, H = 240, L = 44, R = 60, T = 12, B = 26;
  const times = solves.map((s) => s.time / 1000);
  const ao5 = times.map((_, i) => (i >= 4 ? averageOf(times.slice(i - 4, i + 1), 5) : null));
  const lo = Math.min(...times), hi = Math.max(...times);
  const step = [1, 2, 5, 10, 20, 50, 100, 200].find((x) => (hi - lo) / x <= 5) || 500;
  const y0 = Math.floor(lo / step) * step - (Math.floor(lo / step) * step === lo && lo > 0 ? step : 0), y1 = Math.max(y0 + step, Math.ceil(hi / step) * step);
  const x = (i) => (times.length === 1 ? (L + W - R) / 2 : L + 8 + (i / (times.length - 1)) * (W - L - R - 16));
  const y = (v) => T + (1 - (v - y0) / (y1 - y0)) * (H - T - B);
  const g = svg('svg', { viewBox: `0 0 ${W} ${H}`, class: 'chart', role: 'img', 'aria-label': t('Solve times in order') });
  for (let v = y0; v <= y1 + 1e-9; v += step) {
    g.append(svg('line', { x1: L, x2: W - R, y1: y(v), y2: y(v), class: 'grid' }));
    const mark = svg('text', { x: L - 8, y: y(v) + 4, 'text-anchor': 'end' }); mark.textContent = v; g.append(mark);
  }
  const every = Math.ceil(times.length / 12);
  times.forEach((_, i) => { if (i % every) return; const mark = svg('text', { x: x(i), y: H - 6, 'text-anchor': 'middle' }); mark.textContent = offset + i + 1; g.append(mark); });
  const path = ao5.map((v, i) => (v === null ? '' : `${i === 4 ? 'M' : 'L'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`)).join('');
  if (times.length > 5) g.append(svg('path', { d: path, class: 'ao5' }));
  if (times.length > 4) { const mark = svg('text', { x: x(times.length - 1) + 10, y: y(ao5.at(-1)) + 4, class: 'end' }); mark.textContent = `ao5 ${ao5.at(-1).toFixed(1)}`; g.append(mark); }
  const r = times.length > 80 ? 2.5 : 4;
  times.forEach((v, i) => g.append(svg('circle', { cx: x(i), cy: y(v), r: v === lo ? r + 2.5 : r, class: v === lo ? 'dot best' : 'dot' })));
  const band = (W - L - R) / Math.max(1, times.length);
  times.forEach((v, i) => {
    const hit = svg('rect', { x: x(i) - band / 2, y: T, width: band, height: H - T - B, class: 'hit' });
    hover(hit, () => [fmt(solves[i].time), t('Solve {n}, {date}', { n: offset + i + 1, date: new Date(solves[i].date).toLocaleString(locale()) }), movesText(solves[i].turns), ...(ao5[i] === null ? [] : [`ao5 ${fmt(ao5[i] * 1000)}`])]);
    hit.addEventListener('click', () => { hideTip(); open(solves[i]); });
    g.append(hit);
  });
  return el('figure', {}, el('div', { className: 'keys' }, el('span', { className: 'k-dot', textContent: t('solve') }), times.length > 5 ? el('span', { className: 'k-line', textContent: 'ao5' }) : null, el('span', { className: 'k-best', textContent: t('best') }), el('span', { className: 'muted', textContent: t('seconds, click a dot to open the solve') })), g);
}

let period = 0; // 0 - all solves
let trend = false; // the chart: single solves or averages by date
let method = null; // whose stages are shown, null - of the last solve
export function statsPage(every, open, rerender) {
  const solves = every.filter((s) => !s.dnf);
  if (!solves.length) return [el('p', { className: 'note', textContent: t('No solves yet.') })];
  const used = period ? solves.slice(-period) : solves;
  const times = used.map((s) => s.time), reps = used.map(report).filter(Boolean);
  const bestAvg = (n) => times.reduce((b, _, i) => { const a = i + 1 >= n ? averageOf(times.slice(i + 1 - n, i + 1), n) : null; return a !== null && (b === null || a < b) ? a : b; }, null);
  const sd = times.length > 1 ? Math.sqrt(mean(times.map((x) => (x - mean(times)) ** 2)) * times.length / (times.length - 1)) : null;
  const think = mean(reps.map((r) => r.think)), whole = mean(reps.map((r) => r.think + r.exec));
  const pick = el('div', { className: 'periods', role: 'group', ariaLabel: t('Period') }, ...[[0, t('All')], [12, t('Last 12')], [50, t('Last 50')], [100, t('Last 100')]]
    .filter(([n]) => n < solves.length).map(([n, name]) => { const b = el('button', { textContent: name, ariaPressed: String(period === n) }); b.onclick = () => { period = n; rerender(); }; return b; }));

  // Stages of different methods never share an average
  const known = Object.keys(METHODS).filter((m) => used.some((s) => s.raw && methodOf(s) === m));
  const chosen = known.includes(method) ? method : known.includes(methodOf(used.at(-1))) ? methodOf(used.at(-1)) : known[0];
  const mine = used.filter((s) => methodOf(s) === chosen), mineWhole = mean(mine.map(report).filter(Boolean).map((r) => r.think + r.exec));
  const methodPick = known.length > 1 ? el('div', { className: 'segment fit', role: 'group', ariaLabel: t('Solving method') }, ...known.map((m) => el('button', { textContent: METHODS[m], ariaPressed: String(m === chosen), onclick: () => { method = m; rerender(); } }))) : null;
  const stages = stageAverages(mine), top = Math.max(...stages.map((s) => s.ms));
  const recent = Object.fromEntries(stageAverages(mine.slice(-5)).map((s) => [s.id, s]));
  const stageRows = stages.map((s) => {
    const bar = el('div', { className: `hbar ${s.id}` }, el('i', { className: 'pause' }), el('i', { className: 'go' }));
    bar.children[0].style.width = `${(s.think / top) * 100}%`; bar.children[1].style.width = `${(s.exec / top) * 100}%`;
    hover(bar, () => [fmt(s.ms), STAGES[s.id], t('thinking {a}, turning {b}', { a: fmt(s.think), b: fmt(s.exec) }), t('{x} of the solve', { x: pct(s.ms, mineWhole) })]);
    return el('tr', {}, el('td', {}, el('i', { className: `key ${s.id}` }), STAGES[s.id]), el('td', { className: 'wide' }, bar), cell(s.n), cell(fmt(s.ms)), cell(pct(s.ms, mineWhole)), cell(fmt(s.think)), cell(fmt(s.exec)),
      cell(s.turns.toFixed(1)), cell(fmt(s.best)), mine.length > 5 ? cell(fmt(recent[s.id]?.ms ?? 0)) : null);
  });
  const stageHead = head(t('Stage'), '', t('Count'), t('Average'), t('Share'), t('Thinking'), t('Turning'), t('Turns'), t('Best'), ...(mine.length > 5 ? [t('Last 5')] : []));

  const algs = algorithmStats(mine).map((a) => el('tr', {}, el('td', {}, el('i', { className: `key ${a.stage}` }), a.name), cell(a.n), cell(fmt(a.ms)), cell(fmt(a.think)), cell(fmt(a.exec)), cell(a.turns.toFixed(1)),
    cell(a.turns ? t('{x} ms', { x: Math.round(a.exec / a.turns) }) : '-'), cell(fmt(a.best))));

  return [
    pick.children.length > 1 ? pick : null,
    el('div', { className: 'records' }, ...[[t('Best solve'), Math.min(...times), 1], [t('Best ao5'), bestAvg(5)], [t('Best ao12'), bestAvg(12)], [t('Mean'), mean(times)]]
      .map(([k, v, m]) => el('div', {}, m ? medal(1, 34) : null, el('div', {}, el('small', { textContent: k }), el('b', { textContent: fmt(v) }))))),
    facts([[t('Solves'), used.length], [t('Worst'), fmt(Math.max(...times))], [t('Spread'), sd === null ? '-' : `±${fmt(sd)}`],
      ['ao5', fmt(averageOf(times, 5))], ['ao12', fmt(averageOf(times, 12))], 
      [t('Turns'), mean(used.map((s) => s.turns)).toFixed(0)], [t('TPS (with pauses)'), tpsPair(used)], [t('Pauses'), reps.length ? pct(think, whole) : '-']]),
    el('h3', { textContent: t('Achievements') }), badges(solves),
    el('h3', { textContent: trend ? t('Progress') : t('Solve times') }),
    el('div', { className: 'segment fit', role: 'group', ariaLabel: t('Chart') }, ...[[false, t('Each solve')], [true, t('Progress')]].map(([on, name]) => el('button', { textContent: name, ariaPressed: String(on === trend), onclick: () => { trend = on; rerender(); } }))),
    ...(trend ? growthPage(used, mine, rerender) : [timesChart(used, solves.length - used.length, open)]),
    el('h3', { textContent: t('Stages') }), methodPick,
    el('p', { className: 'note', textContent: t('Pale: pauses longer than {x} s, bright: turns.', { x: PAUSE_MS / 1000 }) + t(' A stage missing from a solve counts as 0 in the average.') }),
    el('table', { className: 'report' }, el('thead', {}, stageHead), el('tbody', {}, ...stageRows)),
    algs.length ? el('h3', { textContent: t('Algorithms and F2L pieces') }) : null,
    algs.length ? el('table', { className: 'report' }, el('thead', {}, head(t('What'), t('Count'), t('Average'), t('Thinking'), t('Turning'), t('Turns'), t('Per turn'), t('Best'))), el('tbody', {}, ...algs)) : null,
    reps.length < used.length ? el('p', { className: 'note', textContent: t('{solves} without move times, not counted in the stages.', { solves: solvesText(used.length - reps.length) }) }) : null,
  ].filter(Boolean);
}

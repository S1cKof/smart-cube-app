// Achievements. Everything is counted from the saved solves, nothing is stored separately
import { t } from './i18n.js';
import { averageOf, official } from './cube.js';
import { report, methodOf, METHODS, unpack, levelTimes } from './steps.js';
import { CASES } from './cases.js';
import { el, svg, fmt } from './ui.js';

const min = (l) => (l.length ? Math.min(...l) : null), max = (l) => (l.length ? Math.max(...l) : null);
const least = (list, fn) => list.reduce((m, x) => { const v = fn(x); return v !== null && v !== undefined && (m === null || v < m) ? v : m; }, null);
const most = (list, fn) => list.reduce((m, x) => { const v = fn(x); return v !== null && v !== undefined && (m === null || v > m) ? v : m; }, null);
const dayOf = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12);

const proofs = new WeakMap();
/** Was the method really used, whatever the settings say. Every solve can be split into the stages of any method */
export function proven(solve) {
  const r = solve.raw && report(solve), m = methodOf(solve);
  if (!r) return null;
  if (proofs.get(r) === undefined) {
    const kinds = (k) => r.steps.filter((x) => x.kind === k).length;
    let ok;
    if (m === 'cfop') ok = kinds('pair') >= 3;
    else if (m === 'layers') ok = kinds('pair') <= 2 && kinds('corner') + kinds('edge') >= 3; // a pair or two may come together by luck
    else { const sb = r.steps.find((x) => x.stage === 'sb'); ok = !!sb && levelTimes(unpack(solve.raw), 'cfop')[0] > r.times[sb.to]; } // with blocks the cross only appears at the very end
    proofs.set(r, ok);
  }
  return proofs.get(r) ? m : null;
}

/** Lowest average of n solves in a row */
function bestAverage(times, n) {
  let best = null;
  for (let i = n; i <= times.length; i++) { const a = averageOf(times.slice(i - n, i), n); if (a !== null && a !== Infinity && (best === null || a < best)) best = a; }
  return best;
}

function count({ solves: all, drills = [], series = [] }) {
  const solves = all.filter((s) => !s.dnf), times = solves.map((s) => s.time), every = all.map(official);
  const full = solves.map((s) => [s, s.raw && !s.notes?.includes('resync') ? report(s) : null]).filter(([, r]) => r);
  const stage = (r, ids) => { const l = r.stages.filter((g) => ids.includes(g.id)); return l.length ? l.reduce((a, g) => a + g.ms, 0) : null; };
  const by = Object.fromEntries(Object.keys(METHODS).map((m) => [m, full.filter(([s]) => proven(s) === m)]));
  const dates = all.map((s) => new Date(s.date)), perDay = new Map();
  for (const d of dates) perDay.set(+dayOf(d), (perDay.get(+dayOf(d)) || 0) + 1);
  let streak = 0, run = 0, before = null;
  for (const d of [...perDay.keys()].sort((a, b) => a - b)) { run = before !== null && Math.round((d - before) / 864e5) === 1 ? run + 1 : 1; streak = Math.max(streak, run); before = d; }
  const windows = (n, fn) => Array.from({ length: Math.max(0, every.length - n + 1) }, (_, i) => fn(every.slice(i, i + n)));
  const spread = min(windows(5, (l) => max(l) - min(l)).filter(Number.isFinite));
  let best = Infinity; const recordDays = new Map();
  for (const s of solves) if (s.time < best) { if (best !== Infinity) { const d = +dayOf(new Date(s.date)); recordDays.set(d, (recordDays.get(d) || 0) + 1); } best = s.time; }
  const cs = solves.map((s) => String(Math.floor(s.time / 10 + 1e-6)));
  const last = (r) => stage(r, ['eo', 'ep', 'cp', 'co', 'oll', 'pll', 'll']);
  const looks = (r, id) => r.steps.filter((x) => x.stage === id && !x.auf).length;
  const hour = (a, b) => dates.some((d) => d.getHours() >= a && d.getHours() < b);
  const crossed = [...by.cfop, ...by.layers];
  return {
    n: solves.length, best: min(times), ao5: bestAverage(every, 5), ao12: bestAverage(every, 12), ao100: bestAverage(every, 100),
    turns: solves.reduce((a, s) => a + s.turns, 0), hours: solves.reduce((a, s) => a + s.time, 0) / 36e5, day: max([...perDay.values()]) ?? 0, streak,
    moves: least(solves.filter((s) => s.turns >= 15), (s) => s.turns), tps: most(solves, (s) => (s.time > 0 ? s.turns / (s.time / 1000) : null)),
    calm: least(full, ([, r]) => (r.think / r.times.at(-1)) * 100), flow: full.some(([, r]) => r.pauses === 0),
    cross: least(crossed, ([, r]) => stage(r, ['cross'])), f2l: least(by.cfop, ([, r]) => stage(r, ['f2l'])), last: least(crossed, ([, r]) => last(r)), spread,
    method: Object.fromEntries(Object.entries(by).map(([m, l]) => [m, { n: l.length, best: least(l, ([s]) => s.time) }])),
    pairs: by.cfop.some(([, r]) => r.steps.filter((x) => x.kind === 'pair').length === 4), oneLook: by.cfop.some(([, r]) => looks(r, 'oll') === 1 && looks(r, 'pll') === 1),
    skipOll: by.cfop.some(([, r]) => !looks(r, 'oll')), skipPll: by.cfop.some(([, r]) => !looks(r, 'pll')), colours: new Set(crossed.map(([, r]) => r.cross)).size,
    records: max([...recordDays.values()]) ?? 0, half: solves.length > 1 && min(times) * 2 <= solves[0].time,
    same: cs.some((x) => x.length >= 4 && new Set(x).size === 1), palindrome: cs.some((x) => x.length >= 4 && new Set(x).size > 1 && x === [...x].reverse().join('')), round: cs.some((x) => /^\d+00$/.test(x)),
    twins: cs.some((x, i) => i && x === cs[i - 1]), night: hour(0, 5), morning: hour(5, 7), newYear: dates.some((d) => (d.getMonth() === 0 && d.getDate() === 1)),
    back: dates.some((d, i) => i && d - dates[i - 1] >= 30 * 864e5), phoenix: all.some((s, i) => i && all[i - 1].dnf && !s.dnf && all.slice(0, i - 1).some((x) => !x.dnf) && all.slice(0, i - 1).every((x) => x.dnf || x.time > s.time)),
    series: series.length, comp: series.some((s) => s.mode === 'comp' && s.average !== null && all.filter((x) => x.mode === 'comp').length >= 5 && !(s.times ?? []).includes(null)), seriesBest: min(series.map((s) => s.average).filter((x) => x !== null)),
    drills: drills.length, oll: new Set(drills.filter((d) => d.kind === 'oll').map((d) => d.case)).size, pll: new Set(drills.filter((d) => d.kind === 'pll').map((d) => d.case)).size,
    race: solves.some((s, i) => s.mode === 'race' && i > 0 && solves.slice(0, i).every((x) => x.time > s.time)), calmMode: full.some(([s, r]) => s.mode === 'calm' && r.steps.filter((x) => ['cross', 'corners', 'mid', 'f2l', 'fb', 'sb'].includes(x.stage)).every((x) => !x.pauses)),
  };
}

const sec = (x) => (x === 60 ? t('Faster than a minute') : t('Faster than {x}\u00a0s', { x }));
const short = (n) => (n >= 1000 ? `${n / 1000}${t('k')}` : String(n));

/** Ladders have goals one after another, singles are done or not. down - less is better, values of times are in ms */
function rules(c) {
  const ladder = (id, title, goals, value, name, { down = false, show = String, label = String } = {}) => ({ id, title, value: value === null ? null : show(value),
    steps: goals.map((g) => ({ id: `${id}-${g}`, name: name(g), label: label(g), ok: value !== null && (down ? value < g : value >= g), part: value === null ? 0 : down ? Math.min(1, g / value) : Math.min(1, value / g) })) });
  const time = (id, title, goals, value, name) => { const l = ladder(id, title, goals, value === null ? null : value / 1000, name, { down: true, show: (v) => fmt(v * 1000) }); return l; };
  const one = (id, icon, name, text, ok) => ({ id, icon, name, text, ok: !!ok });
  const method = (id, goals) => [
    time(`${id}-speed`, t('{method}: speed', { method: METHODS[id] }), goals, c.method[id].best, (x) => `${METHODS[id]}: ${sec(x).toLowerCase()}`),
    ladder(`${id}-count`, t('{method}: solves', { method: METHODS[id] }), [1, 25, 100, 500, 1000], c.method[id].n, (n) => (n === 1 ? t('{method}: first solve', { method: METHODS[id] }) : t('{method}: {n} solves', { method: METHODS[id], n })), { label: short }),
  ];
  return [
    { title: t('Speed'), ladders: [
      time('single', t('Best solve'), [60, 50, 40, 35, 30, 25, 20, 17, 15, 12, 10, 9, 8, 7, 6, 5], c.best, sec),
      time('ao5', t('Average of 5'), [60, 45, 35, 30, 25, 20, 15, 12, 10, 8], c.ao5, (x) => `ao5: ${sec(x).toLowerCase()}`),
      time('ao12', t('Average of 12'), [60, 45, 35, 30, 25, 20, 15, 12, 10], c.ao12, (x) => `ao12: ${sec(x).toLowerCase()}`),
      time('ao100', t('Average of 100'), [60, 40, 30, 25, 20, 15, 10], c.ao100, (x) => `ao100: ${sec(x).toLowerCase()}`),
    ], singles: [
      one('half', 'half', t('Twice as fast'), t('Halve the time of your first solve'), c.half),
      one('records', 'up', t('Three records in a day'), t('Beat your best time three times in one day'), c.records >= 3),
    ] },
    { title: t('Practice'), ladders: [
      ladder('count', t('Solves'), [10, 50, 100, 250, 500, 1000, 2500, 5000, 10000], c.n, (n) => t('{n} solves', { n }), { label: short }),
      ladder('turns', t('Turns made'), [1000, 5000, 10000, 50000, 100000, 500000], c.turns, (n) => t('{n} turns', { n: n.toLocaleString('ru') }), { label: short }),
      ladder('hours', t('Hours on the timer'), [1, 5, 10, 24, 50, 100], c.hours, (n) => t('Hours on the timer: {n}', { n }), { show: (v) => v.toFixed(1) }),
      ladder('day', t('Solves in a day'), [10, 25, 50, 100, 200], c.day, (n) => t('{n} solves in a day', { n })),
      ladder('streak', t('Days in a row'), [3, 7, 14, 30, 60, 100, 365], c.streak, (n) => t('Days in a row: {n}', { n })),
    ], singles: [] },
    { title: t('Technique'), ladders: [
      ladder('moves', t('Fewest turns'), [120, 100, 90, 80, 70, 60, 50, 40], c.moves, (n) => t('Under {n} turns', { n }), { down: true }),
      ladder('tps', t('Turns per second, with pauses'), [2, 3, 4, 5, 6, 8, 10], c.tps, (n) => t('{n} turns per second', { n }), { show: (v) => v.toFixed(1) }),
      ladder('calm', t('Smallest share of pauses'), [50, 40, 30, 20, 10], c.calm, (n) => t('Pauses under {n}%', { n }), { down: true, show: (v) => `${Math.round(v)}%`, label: (g) => `${g}%` }),
      time('cross', t('Cross'), [8, 5, 4, 3, 2, 1.5, 1], c.cross, (x) => t('Cross in {x}\u00a0s', { x })),
      time('last', t('Last layer'), [15, 10, 8, 6, 5, 4, 3], c.last, (x) => t('Last layer in {x}\u00a0s', { x })),
      time('spread', t('Five even solves in a row'), [10, 5, 3, 2, 1], c.spread, (x) => t('Five solves within {x}\u00a0s', { x })),
    ], singles: [one('flow', 'wave', t('Without stopping'), t('A whole solve without a single pause'), c.flow)] },
    { title: t('Methods'), note: t('Counted only if the moves show the method was really used.'), ladders: [
      ...method('layers', [90, 60, 45, 35, 30, 25, 20]), ...method('cfop', [60, 45, 30, 25, 20, 15, 12, 10, 8]),
      time('f2l', t('F2L in pairs'), [30, 20, 15, 10, 8, 6, 5], c.f2l, (x) => t('F2L in {x}\u00a0s', { x })), ...method('roux', [60, 45, 30, 25, 20, 15, 12, 10, 8]),
    ], singles: [
      one('pairs', 'pair', t('Four pairs'), t('F2L made only of pairs'), c.pairs), one('one-look', 'eye', t('Two algorithms'), t('OLL and PLL, one algorithm each'), c.oneLook),
      one('skip-oll', 'skip', t('OLL skip'), t('The top turned out to be one colour by itself'), c.skipOll), one('skip-pll', 'skip', t('PLL skip'), t('The cube was solved right after OLL'), c.skipPll),
      one('colours', 'drop', t('Any colour'), t('Start with a cross of each of the six colours: {n} so far', { n: c.colours }), c.colours === 6),
      one('methods', 'three', t('Three methods'), t('Solve with layer by layer, CFOP and Roux'), Object.values(c.method).every((m) => m.n)),
    ] },
    { title: t('Training'), ladders: [
      ladder('series', t('Series of five'), [1, 5, 20, 50, 100], c.series, (n) => t('Series finished: {n}', { n })),
      ladder('drills', t('Training attempts'), [10, 50, 100, 500, 1000], c.drills, (n) => t('Training attempts: {n}', { n }), { label: short }),
      ladder('pll', t('Different PLL cases'), [5, 10, 15, Object.keys(CASES.pll).length], c.pll, (n) => t('PLL cases trained: {n}', { n })),
      ladder('oll', t('Different OLL cases'), [10, 25, 40, Object.keys(CASES.oll).length], c.oll, (n) => t('OLL cases trained: {n}', { n })),
    ], singles: [
      one('comp', 'cup', t('Clean competition'), t('Finish a competition without a DNF'), c.comp), one('race', 'flag', t('Ahead of yourself'), t('Set a record in the race mode'), c.race),
      one('calm-mode', 'wave', t('Calm hands'), t('Reach the last layer without pauses in the “No pauses” mode'), c.calmMode),
    ] },
    { title: t('Rare'), ladders: [], singles: [
      one('same', 'same', t('All the same'), t('A time of equal digits, such as 22.22'), c.same), one('palindrome', 'mirror', t('Mirror'), t('A time that reads the same both ways, such as 23.32'), c.palindrome),
      one('round', 'zero', t('To the second'), t('A time with exactly .00'), c.round), one('twins', 'twins', t('Twins'), t('The same time twice in a row'), c.twins),
      one('night', 'moon', t('Night shift'), t('A solve between midnight and 5 am'), c.night), one('morning', 'sun', t('Before breakfast'), t('A solve between 5 and 7 am'), c.morning),
      one('new-year', 'star', t('First of the year'), t('A solve on 1 January'), c.newYear), one('back', 'back', t('Long time no see'), t('Come back after a month without solves'), c.back),
      one('phoenix', 'up', t('Second wind'), t('A record right after a DNF'), c.phoenix),
    ] },
  ];
}

const flat = (groups) => groups.flatMap((g) => [...g.ladders.flatMap((l) => l.steps), ...g.singles]);
export const achievements = (data) => rules(count(data));
export const progress = (groups) => { const l = flat(groups); return { done: l.filter((x) => x.ok).length, all: l.length }; };

/** Names of what this very solve has earned. Of one ladder only the highest step */
export function newlyEarned(before, after) {
  if (!before.solves.length) return [];
  const had = new Set(flat(achievements(before)).filter((x) => x.ok).map((x) => x.id)), out = [];
  for (const g of achievements(after)) {
    for (const l of g.ladders) { const fresh = l.steps.filter((x) => x.ok && !had.has(x.id)); if (fresh.length) out.push(fresh.at(-1).name); }
    out.push(...g.singles.filter((x) => x.ok && !had.has(x.id)).map((x) => x.name));
  }
  return out;
}

// ---------- the page ----------

const ICON = {
  half: 'M12 4v16M6 8l-3 4 3 4M18 8l3 4-3 4', up: 'M4 17l5-5 4 3 7-8M15 7h5v5', wave: 'M3 12c3-6 6-6 9 0s6 6 9 0', pair: 'M4 5h7v7H4zM13 12h7v7h-7z', eye: 'M2.5 12c5-8 14-8 19 0-5 8-14 8-19 0zM12 9.5v5M9.5 12h5',
  skip: 'M5 6l7 6-7 6zM13 6l7 6-7 6z', drop: 'M12 3.5c4 5 6 7.5 6 10.5a6 6 0 0 1-12 0c0-3 2-5.5 6-10.5z', three: 'M12 3.5l4 7H8zM4 13h7v7H4zM17 13a3.5 3.5 0 1 1 0 7 3.5 3.5 0 0 1 0-7z',
  cup: 'M7 4h10v5a5 5 0 0 1-10 0zM7 5.5H4c0 3 1 5 3.5 5M17 5.5h3c0 3-1 5-3.5 5M12 14v5M8 20h8', flag: 'M6 21V4M6 4.5c4-2 7 2 12 0v8c-5 2-8-2-12 0', same: 'M4 9h16M4 15h16', mirror: 'M12 3v18M9 7L4 17h5zM15 7l5 10h-5z',
  zero: 'M12 4a8 8 0 1 1 0 16 8 8 0 0 1 0-16zM12 12V7.5M12 12h3', twins: 'M8 7a5 5 0 1 0 0 10M8 7a5 5 0 0 1 0 10M16 7a5 5 0 0 1 0 10M13.5 8a5 5 0 0 0 0 8', moon: 'M19 14.5A8 8 0 0 1 9.5 5a8 8 0 1 0 9.5 9.5z',
  sun: 'M12 8a4 4 0 1 1 0 8 4 4 0 0 1 0-8zM12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M18.700 5.300l-1.400 1.400M6.700 17.300l-1.400 1.400', star: 'M12 3.5l2.600 5.400 5.900.8-4.300 4.100 1 5.900-5.200-2.800-5.200 2.800 1-5.900L3.5 9.700l5.900-.8z', back: 'M9 6L4 11l5 5M4.5 11H14a5 5 0 0 1 0 10h-3',
};
const TIERS = ['bronze', 'silver', 'gold', 'emerald', 'sapphire', 'amethyst'];
const tier = (i, n) => TIERS[n < 2 ? 2 : Math.round((i / (n - 1)) * (TIERS.length - 1))];

export function achievementsPage(data) {
  const groups = achievements(data), sum = progress(groups);
  const bar = (part) => { const b = el('span', { className: 'bar' }, el('i')); b.firstChild.style.width = `${Math.round(part * 100)}%`; return b; };
  const ladder = (l) => {
    const next = l.steps.find((x) => !x.ok);
    return el('div', { className: 'ladder' },
      el('div', { className: 'about' }, el('b', { textContent: l.title }), el('small', { textContent: l.value === null ? t('Nothing yet') : t('now {x}', { x: l.value }) })),
      el('ol', { className: 'gems' }, ...l.steps.map((x, i) => el('li', { className: `gem ${x.ok ? tier(i, l.steps.length) : x === next ? 'next' : 'locked'}`, title: x.ok ? `${x.name}: ${t('earned')}` : x.name }, el('span', { textContent: x.label })))),
      next ? el('div', { className: 'goal' }, el('small', { textContent: next.name }), bar(next.part)) : el('div', { className: 'goal' }, el('small', { textContent: t('Everything is earned') })));
  };
  const single = (x) => el('div', { className: `single${x.ok ? '' : ' locked'}` }, el('span', { className: `gem ${x.ok ? 'gold' : 'locked'}` }, svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' }, svg('path', { d: ICON[x.icon] }))),
    el('div', {}, el('b', { textContent: x.name }), el('small', { textContent: x.text })));
  return [
    el('div', { className: 'total-line' }, el('b', { textContent: t('{a} of {b}', { a: sum.done, b: sum.all }) }), bar(sum.done / sum.all)),
    ...groups.map((g) => el('section', {}, el('h3', { textContent: g.title }), g.note ? el('p', { className: 'note', textContent: g.note }) : null, ...g.ladders.map(ladder), g.singles.length ? el('div', { className: 'singles' }, ...g.singles.map(single)) : null)),
  ];
}

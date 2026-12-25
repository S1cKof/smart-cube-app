// Solve breakdown: splits moves into steps (cross, F2L pieces, last layer algorithms) and counts pauses.
import { t, labels, lang } from './i18n.js';
import { SOLVED, NORMALS, STICKERS, apply, inverse, pushMerged, parse } from './cube.js';

export let PAUSE_MS = 500; // longer: thinking, shorter: a normal gap between moves
export const setPause = (ms) => { PAUSE_MS = ms; };

export const STAGES = labels({
  cross: 'Cross', corners: 'First layer corners', mid: 'Second layer edges', f2l: 'F2L', eo: 'Last layer cross', ep: 'Last layer edges',
  cp: 'Place corners', co: 'Orient corners', ll: 'Last layer', oll: 'OLL', pll: 'PLL',
  fb: 'First block', sb: 'Second block', cmll: 'CMLL', lse: 'Last six edges',
});
export const METHODS = labels({ layers: 'Layer by layer', cfop: 'CFOP', roux: 'Roux' });
export const methodOf = (solve) => solve.method ?? 'cfop';
/** Stages that can be told apart while the cube is being solved. The last one ends with the solved cube */
export const LEVELS = { layers: ['cross', 'corners', 'mid', 'll'], cfop: ['cross', 'f2l', 'oll', 'pll'], roux: ['fb', 'sb', 'cmll', 'lse'] };
export const FACE_COLOR = labels({ U: 'white', R: 'red', F: 'green', D: 'yellow', L: 'orange', B: 'blue' });
// Russian pair names need word endings: бело-красный угол, бело-красное ребро
const SHORT = { U: 'бело', R: 'красно', F: 'зелёно', D: 'жёлто', L: 'оранжево', B: 'сине' };
const LONG = { U: 'бел', R: 'красн', F: 'зелён', D: 'жёлт', L: 'оранжев', B: 'син' };
const ENDING = { Corner: ['ый', 'ий'], Edge: ['ое', 'ее'], Pair: ['ая', 'яя'] };

const ALGS = [
  ["F R U R' U' F'", "F (R U R' U') F'"], ["F U R U' R' F'", "F (U R U' R') F'"],
  ["F R U R' U' R U R' U' F'", "F (R U R' U')×2 F'"], ["F U R U' R' U R U' R' F'", "F (U R U' R')×2 F'"],
  ["R U R' U R U2 R'", 'Sune'], ["R U2 R' U' R U' R'", 'Anti-Sune'],
  ["L' U' L U' L' U2 L", 'Left Sune'], ["L' U2 L U L' U L", 'Left Anti-Sune'],
  ["R U' L' U R' U' L", 'Niklas'], ["L' U R U' L U R'", 'Left Niklas'],
  ["F R U R' U' R U R' U' R U R' U' F'", 'OLL H'], ["R U2 R2 U' R2 U' R2 U2 R", 'OLL Pi'],
  ["R2 D R' U2 R D' R' U2 R'", 'OLL headlights'],
  ["R U R' U' R' F R2 U' R' U' R U R' F'", 'PLL T'], ["R U R' F' R U R' U' R' F R2 U' R'", 'PLL Jb'],
  ["F R U' R' U' R U R' F' R U R' U' R' F R F'", 'PLL Y'],
  ["R U' R U R U R U' R' U' R2", 'PLL Ua'], ["R2 U R U R' U' R' U' R' U R'", 'PLL Ub'],
].map(([text, name]) => ({ moves: parse(text).join(' '), name }));

const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const neg = (a) => a.map((x) => -x || 0);
const crossV = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const faceOf = (v) => Object.keys(NORMALS).find((f) => dot(NORMALS[f], v) === 1);
const kind = (s) => s.p.filter(Boolean).length;
const pieces = (test) => {
  const m = new Map();
  STICKERS.forEach((s, i) => { if (test(s)) m.set(s.p.join(), [...(m.get(s.p.join()) || []), i]); });
  return [...m.values()];
};

/** Four ways to hold the cube cross down: face letter in cube notation -> letter for the person */
function frames(bottom) {
  const up = neg(NORMALS[bottom]);
  return Object.values(NORMALS).filter((v) => dot(v, up) === 0).map((front) => {
    const right = crossV(up, front);
    const map = { [faceOf(up)]: 'U', [bottom]: 'D', [faceOf(front)]: 'F', [faceOf(neg(front))]: 'B', [faceOf(right)]: 'R', [faceOf(neg(right))]: 'L' };
    return { front: faceOf(front), up: faceOf(up), tr: (moves) => moves.map((m) => map[m[0]] + m.slice(1)) };
  });
}

/** The four ways to hold the cube as letter for the person -> face of the cube */
export const holdings = (bottom) => frames(bottom).map((f) => Object.fromEntries(Object.keys(NORMALS).map((x) => [f.tr([x])[0], x])));

const PLANS = Object.keys(NORMALS).map((bottom) => {
  const n = NORMALS[bottom], top = faceOf(neg(n));
  const at = (k, h) => pieces((s) => kind(s) === k && dot(s.p, n) === h);
  return {
    bottom, top, cross: at(2, 1), corners: at(3, 1), edges: at(2, 0), topEdges: at(2, -1), topCorners: at(3, -1),
    eo: STICKERS.flatMap((s, i) => (kind(s) === 2 && dot(s.n, n) === -1 ? [i] : [])),
    co: STICKERS.flatMap((s, i) => (kind(s) === 3 && dot(s.n, n) === -1 ? [i] : [])),
    frames: frames(bottom),
  };
});
const good = (state, list) => list.every((i) => state[i] === STICKERS[i].face);
const placed = (state, list) => list.map((i) => state[i]).sort().join() === list.map((i) => STICKERS[i].face).sort().join();
const count = (state, lists) => lists.filter((l) => good(state, l)).length;
const crossOk = (s, p) => p.cross.every((l) => good(s, l));
const f2lOk = (s, p) => crossOk(s, p) && p.corners.every((l) => good(s, l)) && p.edges.every((l) => good(s, l));

function topFlags(state, p) {
  const turns = [state];
  for (let i = 0; i < 3; i++) turns.push(apply(turns.at(-1), p.top));
  return {
    eo: good(state, p.eo), co: good(state, p.co),
    ep: good(state, p.eo) && turns.some((s) => p.topEdges.every((l) => good(s, l))),
    cp: turns.some((s) => p.topCorners.every((l) => placed(s, l)) && p.topEdges.every((l) => placed(s, l))),
  };
}

const merge = (moves) => moves.reduce(pushMerged, []);
const pieceName = (list) => {
  const f = list.map((i) => STICKERS[i].face).filter((x, i, a) => a.indexOf(x) === i);
  return f;
};
const slotName = (what, list, bottom) => {
  const [a, b] = pieceName(list).filter((f) => f !== bottom);
  if (lang() === 'ru') return t(`${what} {a}-{b}`, { a: SHORT[a], b: LONG[b] + ENDING[what][b === 'B' ? 1 : 0] });
  return `${what} ${FACE_COLOR[a]}-${FACE_COLOR[b]}`;
};

/** Moves from a to b as a step: how much of it was thinking and how much turning */
function makeStep(stage, name, a, b, T, names, frame) {
  let think = 0, pauses = 0;
  // There is no gap before the first move of a solve: the timer starts with it
  for (let i = a; i < b; i++) { const g = T[i + 1] - T[i]; if (g > PAUSE_MS) { think += g; pauses++; } }
  const ms = T[b] - T[a], own = merge(names.slice(a, b));
  return { stage, name, from: a, to: b, ms, think, exec: ms - think, pauses, before: a ? T[a + 1] - T[a] : 0, turns: own.length, moves: frame.tr(own).join(' ') };
}

/** moves: [[quarter turn, ms since the first move], ...]. The last move solves the cube. */
export function analyseSolve(moves, method = 'cfop') {
  if (method === 'roux') return analyseRoux(moves);
  const names = moves.map((m) => m[0]);
  const states = [inverse(names).reduce(apply, SOLVED)];
  names.forEach((m) => states.push(apply(states.at(-1), m)));
  const T = [0, ...moves.map((m) => m[1])];
  const end = names.length;
  const first = (from, test) => { for (let i = from; i < end; i++) if (test(states[i])) return i; return end; };

  let best = null;
  for (const p of PLANS) {
    const f2l = first(0, (s) => f2lOk(s, p)), cross = first(0, (s) => crossOk(s, p));
    if (!best || f2l < best.f2l || (f2l === best.f2l && cross < best.cross)) best = { p, f2l, cross };
  }
  const { p } = best;
  const steps = [];
  const add = (stage, name, a, b, extra = {}) => { if (b > a) steps.push({ ...makeStep(stage, name, a, b, T, names, p.frames[0]), ...extra }); };

  add('cross', t('Cross'), 0, best.cross);
  // F2L: a step ends when, with the cross intact, more pieces are in place than before
  const fixed = (s) => ({ c: p.corners.filter((l) => good(s, l)), e: p.edges.filter((l) => good(s, l)) });
  let from = best.cross, was = fixed(states[from]), max = was.c.length + was.e.length;
  for (let i = from + 1; i <= best.f2l; i++) {
    if (!crossOk(states[i], p)) continue;
    const now = fixed(states[i]);
    if (now.c.length + now.e.length <= max) continue;
    const c = now.c.filter((l) => !was.c.includes(l)), e = now.e.filter((l) => !was.e.includes(l));
    const pair = c.length === 1 && e.length === 1 && samePair(c[0], e[0], p.bottom);
    const name = pair ? slotName('Pair', e[0], p.bottom) : [...c.map((l) => slotName('Corner', l, p.bottom)), ...e.map((l) => slotName('Edge', l, p.bottom))].map((x, k) => (k ? x.toLowerCase() : x)).join(', ');
    add(method === 'layers' ? (c.length ? 'corners' : 'mid') : 'f2l', name, from, i, { kind: pair ? 'pair' : c.length && e.length ? 'several' : c.length ? 'corner' : 'edge' });
    from = i; was = now; max = now.c.length + now.e.length;
  }

  // Last layer: an algorithm starts and ends with F2L solved
  from = best.f2l;
  while (from < end) {
    let a = from;
    while (a < end && names[a][0] === p.top) a++;             // top layer adjustment before the algorithm
    let b = a + 1;
    while (b < end && !f2lOk(states[b], p)) b++;
    b = Math.min(b, end);
    let z = b;                                                // a tail of adjustments only belongs to the last algorithm
    while (z < end && names[z][0] === p.top) z++;
    if (z === end) b = end;
    const was = topFlags(states[from], p), now = topFlags(states[b], p);
    const body = merge(names.slice(a, z === end ? lastNonTop(names, p.top, a) : b));
    let frame = p.frames[0], alg = null;
    for (const f of p.frames) { const x = f.tr(body).join(' '); const hit = ALGS.find((g) => g.moves === x); if (hit) { alg = hit; frame = f; break; } }
    const twist = alg ? null : twistInfo(body, p);
    if (twist) frame = p.frames.find((f) => /^[RF]/.test(f.tr(body)[0]) && f.tr(body)[0][0] === 'R') || frame;
    const gained = (k) => now[k] && !was[k];
    let stage; // the part of the last layer that this algorithm solved
    if (twist) stage = 'co';
    else if (gained('eo')) stage = 'eo';
    else if (was.eo && was.co && (gained('ep') || gained('cp'))) stage = gained('ep') && gained('cp') ? 'pll' : gained('ep') ? 'ep' : 'cp';
    else if (gained('ep')) stage = 'ep';
    else if (gained('cp')) stage = 'cp';
    else if (gained('co')) stage = 'co';
    else stage = !was.eo ? 'eo' : !was.ep ? 'ep' : !was.cp ? 'cp' : 'co';
    if (a === end) stage = method === 'layers' ? steps.at(-1)?.stage ?? 'pll' : 'pll';
    const done = b === end || gained(stage === 'pll' ? 'cp' : stage);
    const all = frame.tr(merge(names.slice(from, b)));
    const shown = method === 'layers' ? stage : was.eo && was.co || a === end ? 'pll' : 'oll';
    add(shown, a === end ? t('AUF') : twist ? t(twist.corners === 1 ? 'Corner twists, 1 corner' : 'Corner twists, {n} corners', { n: twist.corners }) : alg ? t(alg.name) : STAGES[stage],
      from, b, { auf: a === end, alg: alg ? t(alg.name) : twist ? t('Corner twists') : null, done, moves: twist ? groupTwist(all) : all.join(' '), front: frame.front });
    from = b;
  }

  return summary({ cross: p.bottom, up: p.top, front: p.frames[0].front }, steps, T, names);
}

function summary(view, steps, T, names) {
  const stages = [];
  for (const s of steps) {
    const last = stages.find((x) => x.id === s.stage);
    if (last) for (const k of ['ms', 'think', 'exec', 'turns', 'pauses']) last[k] += s[k];
    else stages.push({ id: s.stage, ms: s.ms, think: s.think, exec: s.exec, turns: s.turns, pauses: s.pauses });
  }
  const sum = (k) => steps.reduce((x, s) => x + s[k], 0);
  const runs = T.slice(1).map((t, i) => t - T[i]).slice(1).filter((g) => g <= PAUSE_MS).sort((a, b) => a - b);
  return { ...view, steps, stages, think: sum('think'), exec: sum('exec'), pauses: sum('pauses'), turnMs: runs.length ? runs[runs.length >> 1] : null, times: T, names };
}

const samePair = (corner, edge, bottom) => {
  const a = pieceName(corner).filter((f) => f !== bottom).sort().join(), b = pieceName(edge).sort().join();
  return a === b;
};
function lastNonTop(names, top, from) { let i = names.length; while (i > from && names[i - 1][0] === top) i--; return i; }

// ---------- Roux ----------
// Slice moves reach the app as two face turns, and the centres stay in place. So after M the blocks are turned
// around the left-right axis relative to the centres: every check tries all four such turns.
const spin = (v, n) => { const k = dot(v, n), w = crossV(v, n); return [0, 1, 2].map((i) => w[i] + n[i] * k || 0); };
const placeOf = new Map(STICKERS.map((s, i) => [[...s.p, ...s.n].map((x) => x || 0).join(), i]));
const BLOCKS = ['R', 'F', 'U'].flatMap((side) => {
  const n = NORMALS[side], turned = [STICKERS.map((_, i) => i)];
  for (let k = 1; k < 4; k++) turned.push(turned[k - 1].map((i) => placeOf.get([...spin(STICKERS[i].p, n), ...spin(STICKERS[i].n, n)].join())));
  return Object.keys(NORMALS).filter((bottom) => dot(NORMALS[bottom], n) === 0).map((bottom) => {
    const top = neg(NORMALS[bottom]);
    const list = (test) => STICKERS.flatMap((s, i) => (test(s) ? [i] : []));
    const block = (h) => list((s) => dot(s.p, n) === h && kind(s) > 1 && dot(s.p, top) !== 1);
    return { side, bottom, top: faceOf(top), turned, near: block(1), far: block(-1), topCorners: list((s) => kind(s) === 3 && dot(s.p, top) === 1) };
  });
});
const fits = (state, list, map) => list.every((i) => state[map[i]] === STICKERS[i].face);
const oneBlock = (state, b) => b.turned.some((m) => fits(state, b.near, m) || fits(state, b.far, m));
const twoBlocks = (state, b) => b.turned.filter((m) => fits(state, b.near, m) && fits(state, b.far, m));
const cmllOk = (state, b) => twoBlocks(state, b).some((m) => {
  const top = STICKERS[m[STICKERS.findIndex((s) => s.face === b.top && kind(s) === 1)]].face;
  for (let k = 0, s = state; k < 4; k++, s = apply(s, top)) if (fits(s, b.topCorners, m)) return true;
  return false;
});

function analyseRoux(moves) {
  const names = moves.map((m) => m[0]), T = [0, ...moves.map((m) => m[1])], end = names.length;
  const states = [inverse(names).reduce(apply, SOLVED)];
  names.forEach((m) => states.push(apply(states.at(-1), m)));
  const first = (from, test) => { for (let i = from; i < end; i++) if (test(states[i])) return i; return end; };
  let best = null;
  for (const b of BLOCKS) {
    const sb = first(0, (s) => twoBlocks(s, b).length), fb = first(0, (s) => oneBlock(s, b));
    if (!best || sb < best.sb || (sb === best.sb && fb < best.fb)) best = { b, fb, sb };
  }
  const { b, fb, sb } = best, cmll = first(sb, (s) => cmllOk(s, b));
  const left = b.turned.some((m) => fits(states[fb], b.near, m)) ? b.side : faceOf(neg(NORMALS[b.side]));
  const view = frames(b.bottom).find((f) => f.tr([left])[0] === 'L');
  const steps = [];
  for (const [stage, from, to] of [['fb', 0, fb], ['sb', fb, sb], ['cmll', sb, cmll], ['lse', cmll, end]]) if (to > from) steps.push(makeStep(stage, STAGES[stage], from, to, T, names, view));
  return summary({ cross: b.bottom, up: b.top, front: view.front }, steps, T, names);
}

/** Repeats of a four-move group like R' D' R D with top adjustments between them */
function twistInfo(body, p) {
  const groups = [[]];
  for (const m of body) if (m[0] === p.top) groups.push([]); else groups.at(-1).push(m);
  const ok = groups.every((g) => {
    if (g.length < 8 || g.length % 4) return false;
    const [a, b, c, d] = g;
    return a[0] === c[0] && b[0] === d[0] && a !== c && b !== d && b[0] !== a[0] && [a[0], b[0]].includes(p.bottom) && g.every((m, i) => m === g[i % 4]);
  });
  return ok ? { corners: groups.length } : null;
}
function groupTwist(moves) {
  const out = [];
  for (let i = 0; i < moves.length;) {
    if (moves[i][0] === 'U') { out.push(moves[i]); i++; continue; }
    const four = moves.slice(i, i + 4).join(' ');
    let n = 1;
    while (moves.slice(i + 4 * n, i + 4 * n + 4).join(' ') === four) n++;
    out.push(`(${four})×${n}`);
    i += 4 * n;
  }
  return out.join(' ');
}

/** Compact record of moves: "R0 U95 R'180", the number is ms since the first move */
export const pack = (moves) => moves.map(([m, t]) => m + Math.round(t)).join(' ');
export const unpack = (raw) => raw.split(' ').map((x) => { const [, m, t] = x.match(/^([URFDLB]'?)(\d+)$/); return [m, +t]; });

let cache = new WeakMap(), cachedFor = ''; // step names depend on the language, pauses on the threshold
/** Breakdown of a saved solve, or null if there are no move times */
export function report(solve) {
  if (!solve.raw) return null;
  const key = `${lang()} ${PAUSE_MS}`;
  if (cachedFor !== key) { cache = new WeakMap(); cachedFor = key; }
  if (cache.get(solve)?.method !== methodOf(solve)) cache.set(solve, { method: methodOf(solve), report: analyseSolve(unpack(solve.raw), methodOf(solve)) });
  return cache.get(solve).report;
}

/** How many stages of the method are done in this state, 0 to 4. The cross and the blocks can be of any colour */
export function level(state, method) {
  if (state === SOLVED) return 4;
  if (method === 'roux') return Math.max(...BLOCKS.map((b) => (twoBlocks(state, b).length ? (cmllOk(state, b) ? 3 : 2) : oneBlock(state, b) ? 1 : 0)));
  return Math.max(...PLANS.map((p) => {
    if (!crossOk(state, p)) return 0;
    const f2l = f2lOk(state, p);
    if (method === 'layers') return f2l ? 3 : p.corners.every((l) => good(state, l)) ? 2 : 1;
    return !f2l ? 1 : good(state, p.eo) && good(state, p.co) ? 3 : 2;
  }));
}

/** Time when each of the four stages was first done, ms */
export function levelTimes(moves, method) {
  let state = inverse(moves.map((m) => m[0])).reduce(apply, SOLVED);
  const out = Array(level(state, method)).fill(0);
  for (const [m, at] of moves) { state = apply(state, m); while (out.length < level(state, method)) out.push(at); }
  return out;
}

/** Layer by layer or CFOP, by how the first two layers were solved: in pairs or piece by piece */
export function guessMethod(solves) {
  let pairs = 0, single = 0;
  for (const s of solves.slice(-50)) for (const x of report(s)?.steps ?? []) if (x.kind === 'pair') pairs++; else if (x.kind) single++;
  return single > pairs ? 'layers' : 'cfop';
}

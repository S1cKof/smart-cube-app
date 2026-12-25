import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as C from '../app/cube.js';
import * as A from '../app/steps.js';
import { averageOf } from '../app/cube.js';
const run = (s, t) => C.parse(t).reduce(C.apply, s);
// Reference from the Bluetooth library documentation
assert.equal(run(C.SOLVED, 'F R'), 'UUFUUFLLFUUURRRRRRFFRFFDFFDRRBDDBDDBLLDLLDLLDLBBUBBUBB');
for (const f of C.FACES) assert.equal(run(C.SOLVED, `${f} ${f} ${f} ${f}`), C.SOLVED);
assert.equal(run(C.SOLVED, "R U R' U' ".repeat(6)), C.SOLVED);
let t = C.SOLVED; for (let i = 0; i < 105; i++) t = run(t, 'R U'); assert.equal(t, C.SOLVED);
for (let i = 0; i < 200; i++) {
  const s = C.randomScramble(); assert.equal(s.length, 25);
  s.forEach((m, k) => k && assert.notEqual(m[0], s[k - 1][0]));
  assert.equal([...s, ...C.inverse(s)].reduce(C.apply, C.SOLVED), C.SOLVED);
}
// Tracker: a double turn by quarters, a mistake and its undo
const tr = new C.ScrambleTracker(C.parse("R2 U F'")); let st = C.SOLVED;
const go = (m) => { st = C.apply(st, m); tr.onMove(m, st); };
go("R'"); assert.ok(tr.half); assert.deepEqual(tr.undo, []);
go("R'"); assert.equal(tr.done, 1);
go('L'); go('D'); assert.deepEqual(tr.undo, ["D'", "L'"]);
go("D'"); go("L'"); assert.deepEqual(tr.undo, []); go('U'); go("F'"); assert.ok(tr.complete);
// Recovery of lost moves
for (let i = 0; i < 40; i++) {
  const from = C.randomScramble().reduce(C.apply, C.SOLVED), n = 1 + (i % 4);
  const to = C.randomScramble(n).map((m) => m[0] + (i % 3 ? '' : "'")).reduce(C.apply, from);
  const t0 = performance.now(), found = C.findMoves(from, to, n);
  assert.equal(found.length, n); assert.equal(found.reduce(C.apply, from), to); assert.ok(performance.now() - t0 < 60);
}
assert.equal(C.findMoves(C.SOLVED, run(C.SOLVED, 'R U F'), 1), null);
// A solve where the cube sent F' and U (13 ms apart) in reverse order
{
  const [scr, mv] = JSON.parse(fs.readFileSync(new URL('./swapped-solve.json', import.meta.url)));
  let s = scr.reduce(C.apply, C.SOLVED), hit = null; const g = new C.OrderGuesser();
  mv.forEach(([m, t], i) => { g.push(s, m, i, t); s = C.apply(s, m); hit ??= g.find((x) => x === C.SOLVED) && i; });
  assert.notEqual(s, C.SOLVED); assert.equal(hit, mv.length - 1);
}
// Step breakdown: a layer-by-layer solve and a CFOP solve
{
  const build = (parts) => { let t = 0; const mv = []; parts.forEach((p, k) => C.parse(p).flatMap((m) => (m[1] === '2' ? [m[0], m[0]] : [m])).forEach((m, i) => { if (mv.length) t += i ? 100 : 1000; mv.push([m, t]); })); return mv; };
  const cfop = A.analyseSolve(build(["R2 D' F L2 B D", "R U' R' U2 R U' R'", "F R U R' U' F'", "R U R' U' R' F R2 U' R' U' R U R' F'"]));
  assert.equal(cfop.cross, 'D'); assert.deepEqual(cfop.steps.map((x) => x.stage), ['cross', 'f2l', cfop.steps[2].stage, 'pll']);
  assert.equal(cfop.steps[2].alg, "F (R U R' U') F'"); assert.equal(cfop.steps[3].alg, 'PLL T');
  assert.deepEqual(cfop.steps.map((x) => x.think), [0, 1000, 1000, 1000]);
  const mine = JSON.parse(fs.readFileSync(new URL('./swapped-solve.json', import.meta.url)))[1].map((x) => [...x]);
  const i = mine.findIndex((x, k) => x[0] === "F'" && mine[k + 1][0] === 'U' && mine[k + 1][1] - x[1] === 13);
  [mine[i][0], mine[i + 1][0]] = [mine[i + 1][0], mine[i][0]];
  const mv = mine.map(([m, t]) => [m, t - mine[0][1]]), r = A.analyseSolve(mv, 'layers');
  assert.deepEqual(r.steps.slice(-4).map((x) => [x.stage, x.alg]), [['eo', "F (R U R' U')×2 F'"], ['ep', 'Sune'], ['cp', 'Niklas'], ['co', 'Corner twists']]);
  assert.equal(r.think + r.exec, mv.at(-1)[1]); assert.equal(r.steps.at(-1).to, mv.length);
  assert.deepEqual(A.unpack(A.pack(mv)), mv);
  for (let k = 0; k < 60; k++) { const n = 1 + k; const m = C.randomScramble(n).map((x, q) => [x[0] + (q % 2 ? "'" : ''), q * 90]); const z = A.analyseSolve(m); assert.equal(z.steps.reduce((a, x) => a + x.to - x.from, 0), n); assert.equal(z.think + z.exec, m.at(-1)[1]); }
}
function mineRaw() { const l = JSON.parse(fs.readFileSync(new URL('./swapped-solve.json', import.meta.url)))[1]; return l.map(([m, t]) => [m, t - l[0][1]]); }
assert.equal(averageOf([10, 20, 30, 40, 100], 5), 30);
assert.equal(averageOf(Array.from({ length: 100 }, (_, i) => i + 1), 100), 50.5); // ao100 drops 5 from each side
assert.equal(averageOf([...Array(94).fill(10), 0, ...Array(5).fill(Infinity)], 100), 10);
assert.equal(averageOf([10, 20, 30, 40, Infinity], 5), 30); assert.equal(averageOf([10, 20, 30, Infinity, Infinity], 5), Infinity);
{
  const { byPeriod, periodOf } = await import('../app/periods.js');
  const now = new Date(2026, 11, 25, 5, 0); // Friday
  const at = (...d) => periodOf(new Date(...d), now);
  assert.deepEqual([at(2026, 11, 25, 0, 1), at(2026, 11, 24, 23, 59), at(2026, 11, 21), at(2026, 11, 20, 23), at(2026, 11, 14), at(2026, 11, 13), at(2026, 10, 2)],
    ['today', 'yesterday', 'week', 'last-week', 'last-week', '2026-12', '2026-11']);
  assert.equal(periodOf(new Date(2027, 0, 3), new Date(2027, 0, 4)), 'yesterday'); // Monday: yesterday wins over last week
  const g = byPeriod([{ date: new Date(2026, 10, 2) }, { date: new Date(2026, 11, 24) }, { date: new Date(2026, 11, 25) }], now);
  assert.deepEqual(g.map((x) => [x.id, x.solves[0][1]]), [['today', 2], ['yesterday', 1], ['2026-11', 0]]);
}
{
  // CFOP and layer by layer of the same moves: other stages, the same time
  const timed = (text) => C.parse(text).flatMap((m) => (m[1] === '2' ? [m[0], m[0]] : [m])).map((m, i) => [m, i * 100]);
  const cfop = timed("R2 D' F L2 B D R U' R' U2 R U' R' F R U R' U' F' R U R' U R U2 R' R U R' U' R' F R2 U' R' U' R U R' F'");
  const ids = (m) => A.analyseSolve(cfop, m).stages.map((s) => s.id);
  assert.deepEqual(ids('cfop').filter((x) => !['cross', 'f2l', 'oll', 'pll'].includes(x)), []); assert.ok(ids('layers').some((x) => ['corners', 'mid'].includes(x)));
  for (const m of ['layers', 'cfop', 'roux']) { const r = A.analyseSolve(cfop, m); assert.equal(r.think + r.exec, cfop.at(-1)[1]); assert.ok(r.stages.every((s) => s.ms >= 0)); }
  // Roux built backwards: the last six edges use only M and U, CMLL is an algorithm, then the right block, then the left one
  // After M the centres seem to move, so the next U is F or B for the app. Turn the text into face turns with a moving frame
  const flat = (text) => { let f = { U: 'U', F: 'F', D: 'D', B: 'B', R: 'R', L: 'L' }; const out = [];
    for (const m of C.parse(text)) for (let k = m[1] === '2' ? 2 : 1; k--;) { const s = m[1] === "'" ? "'" : '';
      if (m[0] === 'M') { out.push('R' + s, 'L' + (s ? '' : "'")); f = s ? { ...f, F: f.D, U: f.F, B: f.U, D: f.B } : { ...f, F: f.U, U: f.B, B: f.D, D: f.F }; } else out.push(f[m[0]] + s); }
    return out; };
  const text = "L2 D B L F' R U2 R' U R2 U R U' R' U R U R' U R U2 R' U M' U2 M U M' U M U2 M' U2 M2 U M2 U2 M' U2 M'";
  const roux = flat(text).map((m, i) => [m, i * 100]);
  globalThis.recorded = { roux };
  const r = A.analyseSolve(roux, 'roux');
  assert.deepEqual(r.stages.map((s) => s.id), ['fb', 'sb', 'cmll', 'lse'].filter((x) => r.stages.some((s) => s.id === x)));
  const lseStart = flat("L2 D B L F' R U2 R' U R2 U R U' R' U R U R' U R U2 R'").length;
  assert.ok(r.steps.at(-1).stage === 'lse' && r.steps.at(-1).from <= lseStart, 'LSE starts no later than the slices: ' + r.steps.at(-1).from);
  assert.ok(r.steps.at(-1).from >= lseStart - 7);
  for (const m of ['layers', 'cfop', 'roux']) {
    const at = A.levelTimes(m === 'roux' ? roux : cfop, m); assert.equal(at.length, 4); assert.deepEqual([...at].sort((a, b) => a - b), at);
    assert.equal(A.level(C.SOLVED, m), 4);
  }
  assert.equal(A.level(C.apply(C.SOLVED, 'U'), 'roux'), 3); assert.equal(A.level(C.apply(C.SOLVED, 'U'), 'cfop'), 3); assert.equal(A.level(C.apply(C.SOLVED, 'U'), 'layers'), 3);
  assert.equal(A.level(flat("M' U M").reduce(C.apply, C.SOLVED), 'roux'), 3); assert.equal(A.level(C.parse("R U R'").reduce(C.apply, C.SOLVED), 'roux'), 1);
  assert.equal(A.guessMethod([{ raw: A.pack(mineRaw()) }]), 'layers');
}
{
  const node = () => ({ append() {}, setAttribute() {}, style: {}, dataset: {} });
  Object.assign(globalThis, { document: { createElement: node, createElementNS: node, body: node() }, addEventListener() {} });
  const { buckets, average } = await import('../app/growth.js'), on = (...d) => ({ date: new Date(...d).toISOString(), time: d[2] * 1000, turns: 50 });
  const some = [on(2026, 11, 6), on(2026, 11, 7), on(2026, 11, 13), on(2026, 11, 14), on(2027, 0, 1)]; // Sunday, Monday, Sunday, Monday
  assert.deepEqual(['day', 'week', 'month'].map((u) => buckets(some, u).map((b) => b.solves.length)), [[1, 1, 1, 1, 1], [1, 2, 1, 1], [4, 1]]);
  assert.equal(average(some.slice(0, 2), 'time'), 6.5); assert.equal(average(some, 'tps'), null);
}
{
  const { read, write } = (await import('../app/data.js')).default;
  const ok = { date: '2026-12-25T01:00:00.000Z', time: 1000, turns: 2, scramble: 'R U', solution: "U' R'", raw: "U'0 R'1000", notes: ['reordered'], method: 'layers', cross: 'x' };
  assert.deepEqual(read(write([ok], '1')).solves, [{ ...ok, cross: undefined }].map(({ cross, ...s }) => s));
  const bad = [null, {}, { ...ok, time: -1 }, { ...ok, date: 'x' }, { ...ok, turns: 1.5 }];
  assert.deepEqual(read(JSON.stringify([...bad, { ...ok, raw: '<b>', method: 'z' }])), { solves: [{ date: ok.date, time: 1000, turns: 2, scramble: 'R U', solution: "U' R'", notes: ['reordered'] }], skipped: 5 });
  assert.throws(() => read('{}')); assert.throws(() => read('nonsense'));
}
{
  const { CASES, flat, setup, pickCase } = await import('../app/cases.js'), { Series } = await import('../app/modes.js');
  const top = C.STICKERS.flatMap((s, i) => (s.p[1] === 1 ? [i] : [])), seen = new Set();
  assert.deepEqual([Object.keys(CASES.oll).length, Object.keys(CASES.pll).length], [57, 21]);
  for (const set of ['oll', 'pll']) for (const [id, text] of Object.entries(CASES[set])) {
    const s = C.inverse(flat(text)).reduce(C.apply, C.SOLVED);
    assert.ok(C.STICKERS.every((x, i) => x.p[1] === 1 || s[i] === x.face), `${set} ${id} breaks the first two layers`);
    assert.equal(top.every((i) => C.STICKERS[i].n[1] !== 1 || s[i] === 'U'), set === 'pll', `${set} ${id} orientation`);
    // The same case from another side, or with another turn of the top, must not appear twice
    const looks = []; for (let a = 0, x = s; a < 4; a++, x = C.apply(x, 'U')) for (let b = 0; b < 4; b++) looks.push(top.map((i) => (set === 'oll' ? +(x[i] === 'U') : x[i] === 'U' ? 'U' : 'FRBL'[('FRBL'.indexOf(x[i]) + b) % 4])).join(''));
    const key = set + looks.sort()[0]; assert.ok(!seen.has(key), `${set} ${id} repeats another case`); seen.add(key);
    for (const bottom of 'UF') { const y = setup(set, id, bottom).reduce(C.apply, C.SOLVED); assert.ok(A.level(y, 'cfop') >= (set === 'oll' ? 2 : 3)); }
  }
  const drills = [...Array(5).fill({ kind: 'pll', case: 'T', time: 9000 }), ...Object.keys(CASES.pll).filter((x) => x !== 'T').map((x) => ({ kind: 'pll', case: x, time: 1500 }))];
  const got = Array.from({ length: 400 }, () => pickCase('pll', drills, null)); assert.ok(got.filter((x) => x === 'T').length > 400 / 21 * 2, 'a weak case comes more often'); assert.ok(!Array.from({ length: 100 }, () => pickCase('pll', drills, 'T')).includes('T'));
  const s = new Series('comp'); [10, 12, 14, 16].forEach((x) => s.add(x)); assert.deepEqual(s.outlook(9), [12, 14]); s.add(Infinity); assert.equal(s.average, 14);
  const z = new Series('comp'); [10, 12, Infinity, Infinity].forEach((x) => z.add(x)); assert.equal(z.outlook(9)[1], Infinity); z.add(11); assert.equal(z.average, Infinity);
}
{
  const { achievements, newlyEarned, progress } = await import('../app/achievements.js');
  const flat = (g) => g.flatMap((x) => [...x.ladders.flatMap((l) => l.steps), ...x.singles]), got = (solves, more = {}) => flat(achievements({ solves, ...more })).filter((x) => x.ok).map((x) => x.id);
  const solve = (time, day = 1, hour = 12, more = {}) => ({ date: new Date(2026, 4, day, hour).toISOString(), time, turns: 60, ...more });
  const all = flat(achievements({ solves: [] })); assert.ok(all.length > 150 && all.every((x) => !x.ok && x.name)); assert.equal(new Set(all.map((x) => x.id)).size, all.length); assert.equal(progress(achievements({ solves: [] })).done, 0);
  const one = got([solve(59990)]); assert.ok(one.includes('single-60') && !one.includes('single-50')); assert.ok(!got([solve(60000)]).includes('single-60'));
  assert.ok(!got([solve(9000, 1, 12, { dnf: true })]).includes('single-60'));
  const special = got([solve(22220, 1, 3), solve(22229, 2, 6), solve(23320, 3), solve(31000, 5)]);
  for (const id of ['same', 'twins', 'night', 'morning', 'palindrome', 'round', 'streak-3']) assert.ok(special.includes(id), id); assert.ok(!special.includes('new-year') && !special.includes('streak-7'));
  assert.ok(got([solve(30000), { ...solve(30000), date: new Date(2027, 0, 1).toISOString() }]).includes('new-year')); assert.ok(got([solve(40000), solve(1, 2, 12, { dnf: true }), solve(39000, 3)]).includes('phoenix'));
  const five = [1, 2, 3, 4, 5].map((i) => solve(30000 + i * 100, i)); assert.ok(got(five).includes('spread-1')); assert.ok(!got([...five.slice(0, 4), solve(30000, 6, 12, { dnf: true })]).includes('spread-10'));
  // Of one ladder only the highest new step is named, the very first solve is not congratulated
  assert.deepEqual(newlyEarned({ solves: [] }, { solves: five.slice(0, 1) }), []); const jump = newlyEarned({ solves: [solve(59000)] }, { solves: [solve(59000), solve(19000, 2)] }); assert.equal(jump.filter((x) => x.startsWith('Faster')).length, 1); assert.ok(jump.includes('Faster than 20\u00a0s'));
  // A method has to be seen in the moves: a layer by layer solve gives nothing for CFOP or Roux
  const src = JSON.parse(fs.readFileSync(new URL('./swapped-solve.json', import.meta.url)))[1], i = src.findIndex((x, k) => x[0] === "F'" && src[k + 1][0] === 'U' && src[k + 1][1] - x[1] === 13);
  [src[i][0], src[i + 1][0]] = [src[i + 1][0], src[i][0]];
  const raw = A.pack(src.map(([m, at]) => [m, at - src[0][1]])), ROUX = A.pack(recorded.roux), as = (method) => got([solve(20000, 1, 12, { raw, method })]);
  assert.ok(as('layers').includes('layers-count-1')); assert.ok(!as('cfop').includes('cfop-count-1')); assert.ok(!as('roux').includes('roux-count-1'));
  assert.ok(got([solve(20000, 1, 12, { raw: ROUX, method: 'roux' })]).includes('roux-count-1'));
}
console.log('logic OK');

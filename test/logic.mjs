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
  const mv = mine.map(([m, t]) => [m, t - mine[0][1]]), r = A.analyseSolve(mv);
  assert.deepEqual(r.steps.slice(-4).map((x) => [x.stage, x.alg]), [['eo', "F (R U R' U')×2 F'"], ['ep', 'Sune'], ['cp', 'Niklas'], ['co', 'Corner twists']]);
  assert.equal(r.think + r.exec, mv.at(-1)[1]); assert.equal(r.steps.at(-1).to, mv.length);
  assert.deepEqual(A.unpack(A.pack(mv)), mv);
  for (let k = 0; k < 60; k++) { const n = 1 + k; const m = C.randomScramble(n).map((x, q) => [x[0] + (q % 2 ? "'" : ''), q * 90]); const z = A.analyseSolve(m); assert.equal(z.steps.reduce((a, x) => a + x.to - x.from, 0), n); assert.equal(z.think + z.exec, m.at(-1)[1]); }
}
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
console.log('logic OK');

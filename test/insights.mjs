// Solve insights on a real recording: node test/insights.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
const node = () => ({ append() {}, setAttribute() {}, style: {} });
globalThis.document = { createElement: node, createElementNS: node, body: node() };
globalThis.addEventListener = () => {};
const { insights } = await import('../app/insights.js');
const { analyseSolve, pack } = await import('../app/steps.js');
const src = JSON.parse(fs.readFileSync(new URL('./swapped-solve.json', import.meta.url)))[1].map((x) => [...x]);
const i = src.findIndex((x, k) => x[0] === "F'" && src[k + 1][0] === 'U' && src[k + 1][1] - x[1] === 13);
[src[i][0], src[i + 1][0]] = [src[i + 1][0], src[i][0]];
/** The same solve: the pause before move at is longer by extra ms, everything is stretched k times */
const make = (k = 1, at = 0, extra = 0, notes = []) => {
  const mv = src.map(([m, t], n) => [m, Math.round((t - src[0][1]) * k) + (at && n >= at ? extra : 0)]);
  return { time: mv.at(-1)[1], turns: 98, raw: pack(mv), notes };
};
const past = [make(1), make(1.01), make(0.99), make(1.005), make(0.995)];
const text = (n) => n.text.join(' ');
assert.equal(insights(make(), past.slice(0, 2)).items.length, 0);
assert.match(text(insights(make(), past.slice(0, 2))), /once there are 4/);
const same = insights(make(), past); assert.equal(same.items.length, 0); assert.equal(same.text.length, 1);
const f2l = analyseSolve(src.map(([m, t]) => [m, t - src[0][1]])).steps.find((s) => s.stage === 'f2l');
const slow = insights(make(1, f2l.from, 6000), past);
assert.ok(slow.items.every((x) => !x.good)); assert.ok(['think', 'stage', 'pause'].every((k) => slow.items.some((x) => x.kind === k)));
assert.match(text(slow), /Slower than usual|Longer than average/); assert.match(text(slow), /“F2L”/); assert.match(text(slow), /pauses were longer/);
const quick = insights(make(0.8), past); assert.ok(quick.items.length && quick.items.every((x) => x.good)); assert.match(text(quick), /[Ff]aster/);
assert.equal(insights(make(1, 5, 9000, ['resync']), past).items.length, 0);
assert.equal(insights({ time: 1, turns: 1 }, past), null);
for (const n of [slow, quick, same]) assert.doesNotMatch(text(n), /NaN|undefined|Infinity|\u2014/);
console.log('insights OK');

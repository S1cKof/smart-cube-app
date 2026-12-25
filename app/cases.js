// Last layer cases for the trainer. test/logic.mjs checks that every algorithm keeps the first two layers and all cases differ
import { parse, inverse, pushMerged } from './cube.js';
import { holdings } from './steps.js';

export const CASES = {
  oll: {
    1: "R U2 R2 F R F' U2 R' F R F'",
    2: "F R U R' U' F' f R U R' U' f'",
    3: "f R U R' U' f' U' F R U R' U' F'",
    4: "f R U R' U' f' U F R U R' U' F'",
    5: "r' U2 R U R' U r",
    6: "r U2 R' U' R U' r'",
    7: "r U R' U R U2 r'",
    8: "r' U' R U' R' U2 r",
    9: "R U R' U' R' F R2 U R' U' F'",
    10: "R U R' U R' F R F' R U2 R'",
    11: "r U R' U R' F R F' R U2 r'",
    12: "M' R' U' R U' R' U2 R U' R r'",
    13: "F U R U' R2 F' R U R U' R'",
    14: "R' F R U R' F' R F U' F'",
    15: "r' U' r R' U' R U r' U r",
    16: "r U r' R U R' U' r U' r'",
    17: "R U R' U R' F R F' U2 R' F R F'",
    18: "r U R' U R U2 r2 U' R U' R' U2 r",
    19: "M U R U R' U' M' R' F R F'",
    20: "r U R' U' M2 U R U' R' U' M'",
    21: "R U2 R' U' R U R' U' R U' R'",
    22: "R U2 R2 U' R2 U' R2 U2 R",
    23: "R2 D' R U2 R' D R U2 R",
    24: "r U R' U' r' F R F'",
    25: "F' r U R' U' r' F R",
    26: "R U2 R' U' R U' R'",
    27: "R U R' U R U2 R'",
    28: "r U R' U' r' R U R U' R'",
    29: "R U R' U' R U' R' F' U' F R U R'",
    30: "F R' F R2 U' R' U' R U R' F2",
    31: "R' U' F U R U' R' F' R",
    32: "L U F' U' L' U L F L'",
    33: "R U R' U' R' F R F'",
    34: "R U R2 U' R' F R U R U' F'",
    35: "R U2 R2 F R F' R U2 R'",
    36: "L' U' L U' L' U L U L F' L' F",
    37: "F R' F' R U R U' R'",
    38: "R U R' U R U' R' U' R' F R F'",
    39: "L F' L' U' L U F U' L'",
    40: "R' F R U R' U' F' U R",
    41: "R U R' U R U2 R' F R U R' U' F'",
    42: "R' U' R U' R' U2 R F R U R' U' F'",
    43: "F' U' L' U L F",
    44: "F U R U' R' F'",
    45: "F R U R' U' F'",
    46: "R' U' R' F R F' U R",
    47: "R' U' R' F R F' R' F R F' U R",
    48: "F R U R' U' R U R' U' F'",
    49: "r U' r2 U r2 U r2 U' r",
    50: "r' U r2 U' r2 U' r2 U r'",
    51: "F U R U' R' U R U' R' F'",
    52: "R U R' U R U' B U' B' R'",
    53: "r' U2 R U R' U' R U R' U r",
    54: "r U2 R' U' R U R' U' R U' r'",
    55: "R' F R U R U' R2 F' R2 U' R' U R U R'",
    56: "r' U' r U' R' U R U' R' U R r' U r",
    57: "R U R' U' M' U R U' r'",
  },
  pll: {
    Aa: "x R' U R' D2 R U' R' D2 R2 x'",
    Ab: "x R2 D2 R U R' D2 R U' R x'",
    E: "x' R U' R' D R U R' D' R U R' D R U' R' D' x",
    F: "R' U' F' R U R' U' R' F R2 U' R' U' R U R' U R",
    Ga: "R2 U R' U R' U' R U' R2 U' D R' U R D'",
    Gb: "R' U' R U D' R2 U R' U R U' R U' R2 D",
    Gc: "R2 U' R U' R U R' U R2 U D' R U' R' D",
    Gd: "R U R' U' D R2 U' R U' R' U R' U R2 D'",
    H: "M2 U M2 U2 M2 U M2",
    Ja: "x R2 F R F' R U2 r' U r U2 x'",
    Jb: "R U R' F' R U R' U' R' F R2 U' R'",
    Na: "R U R' U R U R' F' R U R' U' R' F R2 U' R' U2 R U' R'",
    Nb: "R' U R U' R' F' U' F R U R' F R' F' R U' R",
    Ra: "R U' R' U' R U R D R' U' R D' R' U2 R'",
    Rb: "R2 F R U R U' R' F' R U2 R' U2 R",
    T: "R U R' U' R' F R2 U' R' U' R U R' F'",
    Ua: "R U' R U R U R U' R' U' R2",
    Ub: "R2 U R U R' U' R' U' R' U R'",
    V: "R' U R' U' y R' F' R2 U' R' U R' F R F y'",
    Y: "F R U' R' U' R U R' F' R U R' U' R' F R F'",
    Z: "M' U M2 U M2 U M' U2 M2",
  },
};

// Which face takes the place of another one after turning the whole cube
const TURN = {
  x: { U: 'F', F: 'D', D: 'B', B: 'U', R: 'R', L: 'L' },
  y: { F: 'R', R: 'B', B: 'L', L: 'F', U: 'U', D: 'D' },
  z: { U: 'L', L: 'D', D: 'R', R: 'U', F: 'F', B: 'B' },
};
const WIDE = { r: ['L', 'x', 1], l: ['R', 'x', 3], u: ['D', 'y', 1], d: ['U', 'y', 3], f: ['B', 'z', 1], b: ['F', 'z', 3] };

/** Wide, slice and rotation moves as plain face turns: the cube only reports those */
export function flat(text) {
  let at = Object.fromEntries([...'URFDLB'].map((f) => [f, f]));
  const out = [];
  const rotate = (axis, n) => { for (; n > 0; n--) { const was = at; at = Object.fromEntries(Object.keys(was).map((f) => [f, was[TURN[axis][f]]])); } };
  const face = (f, n) => out.push(at[f] + ['', '', '2', "'"][n]);
  for (const m of parse(text)) {
    const n = m.includes('2') ? 2 : m.includes("'") ? 3 : 1, c = m[0];
    if (c in TURN) rotate(c, n);
    else if (c in WIDE) { const [f, axis, k] = WIDE[c]; face(f, n); rotate(axis, (n * k) % 4); }
    else if (c === 'M') { face('R', n); face('L', 4 - n); rotate('x', 4 - n); }
    else face(c, n);
  }
  return out;
}

const rnd = (n) => Math.floor(Math.random() * n);
/** Moves from a solved cube to the case. bottom - the face of the first layer, the case comes from a random side */
export function setup(set, id, bottom) {
  const auf = () => [[], ['U'], ['U2'], ["U'"]][rnd(4)];
  const hold = holdings(bottom)[rnd(4)];
  return [...auf(), ...inverse(flat(CASES[set][id])), ...auf()].map((m) => hold[m[0]] + m.slice(1)).reduce(pushMerged, []);
}

/** Weak cases come more often, new ones too. drills: [{ kind, case, time }] */
export function pickCase(set, drills, previous, random = Math.random) {
  const by = {};
  for (const d of drills) if (d.kind === set) (by[d.case] ??= []).push(d.time);
  const avg = (l) => l.slice(-5).reduce((a, b) => a + b, 0) / Math.min(5, l.length);
  const known = Object.values(by).map(avg), usual = known.reduce((a, b) => a + b, 0) / (known.length || 1);
  const ids = Object.keys(CASES[set]).filter((id) => id !== previous);
  const weight = ids.map((id) => (by[id] ? Math.min(4, Math.max(0.3, (avg(by[id]) / usual) ** 2)) : 2));
  let x = random() * weight.reduce((a, b) => a + b, 0);
  return ids.find((_, i) => (x -= weight[i]) < 0) ?? ids.at(-1);
}

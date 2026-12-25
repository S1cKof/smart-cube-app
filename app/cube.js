// Cube model: a string of 54 stickers in Kociemba notation (U R F D L B).
export const FACES = 'URFDLB';
export const SOLVED = [...FACES].map((f) => f.repeat(9)).join('');
export const NORMALS = {
  U: [0, 1, 0], R: [1, 0, 0], F: [0, 0, 1], D: [0, -1, 0], L: [-1, 0, 0], B: [0, 0, -1],
};
const OPPOSITE = { U: 'D', D: 'U', R: 'L', L: 'R', F: 'B', B: 'F' };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

const place = {
  U: (r, c) => [c, 1, r], R: (r, c) => [1, -r, -c], F: (r, c) => [c, -r, 1],
  D: (r, c) => [c, -1, -r], L: (r, c) => [-1, -r, c], B: (r, c) => [-c, -r, -1],
};
export const STICKERS = [];
for (const face of FACES)
  for (let r = -1; r <= 1; r++)
    for (let c = -1; c <= 1; c++) STICKERS.push({ p: place[face](r, c), n: NORMALS[face], face });

const keyOf = (p, n) => [...p, ...n].map((v) => v + 0 || 0).join();
const indexOf = new Map(STICKERS.map((s, i) => [keyOf(s.p, s.n), i]));
// Clockwise 90 degree turn, looking at the face from outside
const turnCW = (v, n) => { const k = dot(v, n), w = cross(v, n); return [0, 1, 2].map((i) => w[i] + n[i] * k); };

const PERM = {};
for (const face of FACES) {
  const n = NORMALS[face];
  PERM[face] = STICKERS.map((_, i) => i);
  STICKERS.forEach((s, i) => {
    if (dot(s.p, n) === 1) PERM[face][indexOf.get(keyOf(turnCW(s.p, n), turnCW(s.n, n)))] = i;
  });
}

export const parse = (text) => text.trim().split(/\s+/).filter(Boolean);
const amount = (m) => (m[1] === '2' ? 2 : m[1] === "'" ? 3 : 1);
const make = (face, k) => face + ['', '', '2', "'"][k];
export const inverse = (moves) => moves.map((m) => make(m[0], 4 - amount(m))).reverse();

export function apply(state, move) {
  const perm = PERM[move[0]];
  for (let k = amount(move); k > 0; k--) state = perm.map((i) => state[i]).join('');
  return state;
}

/** Appends a move, merging it with the previous one on the same face. */
export function pushMerged(list, move) {
  const last = list[list.length - 1];
  if (!last || last[0] !== move[0]) return [...list, move];
  const k = (amount(last) + amount(move)) % 4;
  return k ? [...list.slice(0, -1), make(move[0], k)] : list.slice(0, -1);
}

/** Shortest quarter turns from one state to another, exactly n of them (n up to 4), or null */
export function findMoves(from, to, n) {
  if (n < 1 || n > 4) return null;
  const quarter = [...FACES].flatMap((f) => [f, f + "'"]);
  const grow = (start, depth) => {
    let level = new Map([[start, []]]);
    for (let i = 0; i < depth; i++) {
      const next = new Map();
      for (const [s, path] of level) for (const m of quarter) { const x = apply(s, m); if (!next.has(x)) next.set(x, [...path, m]); }
      level = next;
    }
    return level;
  };
  // Search from both ends to avoid trying everything
  const a = grow(from, n >> 1), b = grow(to, n - (n >> 1));
  for (const [s, path] of a) if (b.has(s)) return [...path, ...inverse(b.get(s))];
  return null;
}

export function randomScramble(length = 25) {
  const rnd = (n) => crypto.getRandomValues(new Uint32Array(1))[0] % n;
  const out = [];
  while (out.length < length) {
    const face = FACES[rnd(6)];
    const a = out[out.length - 1]?.[0], b = out[out.length - 2]?.[0];
    if (face === a || (OPPOSITE[face] === a && face === b)) continue;
    out.push(make(face, 1 + rnd(3)));
  }
  return out;
}

/** Follows the person through the scramble: where they are and what to undo after a mistake. */
export class ScrambleTracker {
  constructor(moves) {
    this.moves = moves;
    this.states = [SOLVED];
    for (const m of moves) this.states.push(apply(this.states.at(-1), m));
    this.done = 0;
    this.extra = [];
    this.off = false;
  }
  get complete() { return this.done === this.moves.length && !this.extra.length && !this.off; }
  /** Half of a double turn is done */
  get half() {
    const next = this.moves[this.done];
    return this.extra.length === 1 && !!next && next[1] === '2'
      && next[0] === this.extra[0][0] && this.extra[0][1] !== '2';
  }
  get undo() { return this.half ? [] : inverse(this.extra); }
  /** The state is known, the moves that led to it are not */
  locate(state) {
    this.done = Math.max(0, this.states.lastIndexOf(state));
    this.extra = [];
    this.off = !this.states.includes(state); // the way back is unknown
  }
  onMove(move, state) {
    const i = this.states.lastIndexOf(state);
    if (i >= 0) { this.done = i; this.extra = []; this.off = false; } else this.extra = pushMerged(this.extra, move);
  }
}

/**
 * The cube sometimes reports two nearly simultaneous turns in reverse order, and its state is wrong
 * from then on. This keeps parallel variants with neighbouring moves swapped.
 */
export class OrderGuesser {
  static CLOSE_MS = 40;
  static LIMIT = 250;
  constructor() { this.clear(); }
  clear() { this.variants = []; this.prev = null; }
  /** before - state before the move, no - move number, time - cube clock or null */
  push(before, move, no, time) {
    const p = this.prev;
    const close = p && time !== null && p.time !== null && Math.abs(time - p.time) < OrderGuesser.CLOSE_MS
      && p.move[0] !== move[0] && OPPOSITE[p.move[0]] !== move[0];
    const swapped = close ? [{ state: p.before, before: p.before, swaps: [] }, ...this.variants.map((v) => ({ ...v, state: v.before }))]
      .filter((v) => v.swaps.length < 2 && v.swaps.at(-1) !== no - 1)
      .map((v) => { const mid = apply(v.state, move); return { before: mid, state: apply(mid, p.move), swaps: [...v.swaps, no] }; }) : [];
    this.variants = [...this.variants.map((v) => ({ before: v.state, state: apply(v.state, move), swaps: v.swaps })), ...swapped]
      .sort((a, b) => a.swaps.length - b.swaps.length).slice(0, OrderGuesser.LIMIT);
    this.prev = { before, move, time };
  }
  find(test) { return this.variants.find((v) => test(v.state)); }
}

/** WCA average: drops 5% of the best and of the worst solves, rounded up: 1 of 5 and of 12, 5 of 100. A DNF is Infinity */
export function averageOf(times, n) {
  if (times.length < n) return null;
  const trim = Math.ceil(n * 0.05), s = times.slice(-n).sort((a, b) => a - b).slice(trim, -trim);
  return s.reduce((a, b) => a + b, 0) / s.length;
}

/** Time for rankings and averages: a DNF is worse than any time */
export const official = (solve) => (solve.dnf ? Infinity : solve.time);

// Small shared UI helpers
import { lang, labels } from './i18n.js';
export const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids.filter((k) => k !== null && k !== undefined)); return e; };
export const fmt = (ms) => {
  if (ms === null || ms === undefined) return '-';
  if (ms === Infinity) return 'DNF';
  const cs = Math.floor(ms / 10 + 1e-6), m = Math.floor(cs / 6000), s = Math.floor(cs / 100) % 60;
  const tail = String(cs % 100).padStart(2, '0');
  return m ? `${m}:${String(s).padStart(2, '0')}.${tail}` : `${s}.${tail}`;
};
/** Russian needs three forms: 1 ход, 2 хода, 5 ходов */
const russian = (n, a, b, c) => {
  const d = n % 10, h = n % 100;
  return `${n} ${d === 1 && h !== 11 ? a : d >= 2 && d <= 4 && (h < 12 || h > 14) ? b : c}`;
};
export const movesText = (n) => (lang() === 'ru' ? russian(n, 'ход', 'хода', 'ходов') : `${n} ${n === 1 ? 'move' : 'moves'}`);
export const solvesText = (n) => (lang() === 'ru' ? russian(n, 'сборка', 'сборки', 'сборок') : `${n} ${n === 1 ? 'solve' : 'solves'}`);
export const tps = (s) => (s.time > 0 ? (s.turns / (s.time / 1000)).toFixed(1) : '-');
export const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);

const tip = el('div', { id: 'tip', hidden: true });
/** Tooltip at the cursor. lines - the first line is large */
export function hover(node, lines) {
  node.addEventListener('pointermove', (e) => {
    const [head, ...rest] = lines();
    tip.replaceChildren(el('b', { textContent: head }), ...rest.map((t) => el('span', { textContent: t })));
    (node.closest('dialog') || document.body).append(tip); // above the open dialog
    tip.hidden = false;
    const r = tip.getBoundingClientRect();
    tip.style.left = `${Math.max(8, Math.min(e.clientX + 14, innerWidth - r.width - 8))}px`;
    tip.style.top = `${e.clientY + 18 + r.height > innerHeight ? e.clientY - r.height - 12 : e.clientY + 18}px`;
  });
  node.addEventListener('pointerleave', () => { tip.hidden = true; });
  return node;
}
export const hideTip = () => { tip.hidden = true; };

const NS = 'http://www.w3.org/2000/svg';
export const svg = (tag, attrs = {}, ...kids) => { const e = document.createElementNS(NS, tag); for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); e.append(...kids); return e; };

export const METAL = { 1: ['#ffc53d', '#d99a12', '#7a4d00'], 2: ['#dbe5e8', '#9fb2b8', '#44565b'], 3: ['#e8a06a', '#b96f3b', '#5e2f10'] };
const PLACE = labels({ 1: 'First place', 2: 'Second place', 3: 'Third place' });
/** Medal with a ribbon for places 1-3 */
export function medal(place, size = 40) {
  const [face, rim, ink] = METAL[place];
  const digit = svg('text', { x: 20, y: 37, 'text-anchor': 'middle', 'font-family': 'Bahnschrift, Segoe UI', 'font-weight': 700, 'font-size': 17, fill: ink }, String(place));
  return svg('svg', { class: 'medal', width: size, height: size * 1.2, viewBox: '0 0 40 48', role: 'img', 'aria-label': PLACE[place] },
    svg('path', { d: 'M8 0h10l5 17h-9z', fill: '#d9262e' }), svg('path', { d: 'M32 0H22l-5 17h9z', fill: '#1f62d6' }),
    svg('circle', { cx: 20, cy: 31, r: 16, fill: rim }), svg('circle', { cx: 20, cy: 31, r: 12.5, fill: face }), digit);
}

/** Cube stickers rain from above */
export function confetti() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  document.getElementById('confetti')?.remove();
  const colors = ['#f4f5f2', '#d9262e', '#13a24a', '#ffd21c', '#ff7a1a', '#1f62d6'], rnd = (a, b) => a + Math.random() * (b - a);
  const box = el('div', { id: 'confetti' }, ...Array.from({ length: 90 }, (_, i) => {
    const e = el('i'), size = rnd(9, 18);
    e.style.cssText = `left:${rnd(0, 100)}%;width:${size}px;height:${size}px;background:${colors[i % 6]};--dx:${rnd(-120, 120)}px;--spin:${rnd(-900, 900)}deg;animation-duration:${rnd(1.8, 3.6)}s;animation-delay:${rnd(0, .7)}s`;
    return e;
  }));
  document.body.append(box);
  setTimeout(() => box.remove(), 4600);
}

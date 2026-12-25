// Picture of a result for sharing. A card of its own, so it does not depend on the window size
import { t, locale } from './i18n.js';
import { report, methodOf, METHODS, STAGES } from './steps.js';
import { tpsPair } from './report.js';
import { el, fmt, METAL } from './ui.js';

const W = 1200, H = 630, FONT = 'Bahnschrift, "Segoe UI", sans-serif';
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const stageColor = (id) => { const i = el('i', { className: id, hidden: true }); document.body.append(i); const c = getComputedStyle(i).getPropertyValue('--c').trim(); i.remove(); return c; };

function medalOn(g, place, x, y, r) {
  const [face, rim, ink] = METAL[place], k = r / 16;
  const band = (color, points) => { g.fillStyle = color; g.beginPath(); points.forEach(([a, b], i) => g[i ? 'lineTo' : 'moveTo'](x + (a - 20) * k, y + (b - 31) * k)); g.fill(); };
  band('#d9262e', [[8, 0], [18, 0], [23, 17], [14, 17]]);
  band('#1f62d6', [[32, 0], [22, 0], [17, 17], [26, 17]]);
  for (const [color, size] of [[rim, 16], [face, 12.5]]) { g.fillStyle = color; g.beginPath(); g.arc(x, y, size * k, 0, 7); g.fill(); }
  g.fillStyle = ink; g.font = `700 ${17 * k}px ${FONT}`; g.textAlign = 'center'; g.fillText(place, x, y + 6 * k); g.textAlign = 'left';
}

/** place: 1 to 3 gets a medal, 1 is the record */
export function drawCard(solve, place) {
  const c = el('canvas', { width: W, height: H }), g = c.getContext('2d'), r = report(solve);
  const text = (s, x, y, size, color, weight = 600) => { g.font = `${weight} ${size}px ${FONT}`; g.fillStyle = color; g.fillText(s, x, y); return g.measureText(s).width; };
  const light = css('--text'), muted = css('--muted');
  g.fillStyle = css('--deep'); g.fillRect(0, 0, W, H);
  g.fillStyle = css('--mat'); g.beginPath(); g.roundRect(24, 24, W - 48, H - 48, 36); g.fill();
  g.strokeStyle = 'rgba(246,243,232,.17)'; g.lineWidth = 3; g.setLineDash([12, 9]); g.beginPath(); g.roundRect(40, 40, W - 80, H - 80, 26); g.stroke(); g.setLineDash([]);

  const X = 92, medal = place <= 3 && !solve.dnf;
  text('Smart Cube', X, 112, 30, light);
  g.textAlign = 'right';
  text(new Date(solve.date).toLocaleDateString(locale(), { day: 'numeric', month: 'long', year: 'numeric' }), W - X, 112, 26, muted, 400);
  g.textAlign = 'left';
  const time = solve.dnf ? 'DNF' : fmt(solve.time) + (solve.penalty ? '+' : '');
  const wide = text(time, X - 6, 298, 190, place === 1 && medal ? css('--gold') : light);
  if (medal) {
    medalOn(g, place, X + wide + 78, 246, 46);
    const words = t({ 1: 'Personal record', 2: 'Second best time ever', 3: 'Third best time ever' }[place]);
    g.font = `600 30px ${FONT}`;
    if (X + wide + 146 + g.measureText(words).width < W - X) text(words, X + wide + 146, 256, 30, light);
  }
  let x = X;
  for (const [name, value] of [[t('Moves'), String(solve.turns)], [t('TPS (with pauses)'), tpsPair([solve])], [t('Solving method'), METHODS[methodOf(solve)]]]) {
    text(name, x, 366, 23, muted, 400);
    x += Math.max(text(value, x, 406, 36, light), g.measureText(name).width, 130) + 56;
  }
  if (r) {
    const total = r.stages.reduce((a, s) => a + s.ms, 0), room = W - 2 * X - 4 * (r.stages.length - 1);
    let at = X;
    g.save(); g.beginPath(); g.roundRect(X, 446, W - 2 * X, 38, 10); g.clip();
    for (const s of r.stages) { const w = (s.ms / total) * room; g.fillStyle = stageColor(s.id); g.fillRect(at, 446, w, 38); at += w + 4; }
    g.restore();
    // Names wrap to a second line if there are many stages
    let lx = X, ly = 524;
    for (const s of r.stages) {
      const label = `${STAGES[s.id]} ${fmt(s.ms)}`;
      g.font = `400 22px ${FONT}`;
      const w = 28 + g.measureText(label).width + 26;
      if (lx + w - 26 > W - X) { lx = X; ly += 34; }
      g.fillStyle = stageColor(s.id); g.beginPath(); g.roundRect(lx, ly - 16, 17, 17, 5); g.fill();
      text(label, lx + 27, ly, 22, light, 400);
      lx += w;
    }
  }
  return c;
}

/** Two buttons: copy the picture and save it */
export function shareButtons(solve, place, problem) {
  const bytes = async () => new Uint8Array(await (await new Promise((done) => drawCard(solve, place).toBlob(done, 'image/png'))).arrayBuffer());
  const button = (text, done, run) => {
    const b = el('button', { type: 'button', textContent: t(text) });
    b.onclick = async () => {
      try { if (!(await run(await bytes()))) return; } catch (e) { console.warn(e); return problem(); }
      b.textContent = t(done);
      setTimeout(() => { b.textContent = t(text); }, 2000);
    };
    return b;
  };
  return el('div', { className: 'share' }, button('Share result', 'Copied', window.host.copyImage), button('Save PNG', 'Saved', (b) => window.host.saveImage(b, `smart-cube-${fmt(solve.time).replace(':', '-')}.png`)));
}

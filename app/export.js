// Solves file for skill analysis: data\solves-analysis.md. Rebuilt completely after every solve.
import { report, methodOf, METHODS, STAGES, PAUSE_MS } from './steps.js';
import { stageAverages, algorithmStats } from './report.js';
import { averageOf } from './cube.js';
import { mean, tps } from './ui.js';

const s2 = (ms) => (ms === null || ms === undefined ? '-' : (Math.floor(ms / 10 + 1e-6) / 100).toFixed(2));

export function analysisFile(solves) {
  const out = [
    '# Solves for skill analysis', '',
    'Written by the app after every solve, edits are not kept. All times are in seconds, newest solves at the bottom.',
    `- think: sum of gaps between moves longer than ${PAUSE_MS / 1000} s within the step, including the pause before it. exec: the rest. think + exec = step time.`,
    '- F2L steps end when more pieces are in place than before. A last layer step goes from solved F2L to solved F2L.',
    '- moves: cross at the bottom, U on top. raw: quarter turns in cube notation (white U, green F) and ms since the first move.',
    '- notes: reordered - the order of two moves was fixed, recovered - lost moves were restored, resync - some moves are unknown, reconnect - the link dropped (time may be longer).', '',
    '## Summary',
  ];
  const block = (name, all) => {
    const list = all.filter((s) => !s.dnf);
    if (!list.length) return;
    const t = list.map((s) => s.time);
    out.push('', `### ${name}: ${list.length}`, `mean ${s2(mean(t))} | best ${s2(Math.min(...t))} | worst ${s2(Math.max(...t))} | ao5 ${s2(averageOf(t, 5))} | ao12 ${s2(averageOf(t, 12))}`);
    for (const m of Object.keys(METHODS)) { const own = list.filter((s) => s.raw && methodOf(s) === m); if (own.length) stages(m, own); }
  };
  const stages = (method, list) => {
    out.push('', `Method: ${METHODS[method]}, ${list.length}`, '',
      'stage | n | time | think | exec | turns | pauses | best', '---|---|---|---|---|---|---|---');
    for (const g of stageAverages(list)) out.push([STAGES[g.id], `${g.n}/${g.of}`, s2(g.ms), s2(g.think), s2(g.exec), g.turns.toFixed(1), g.pauses.toFixed(1), s2(g.best)].join(' | '));
    out.push('', 'algorithm | n | time | think | exec | turns | best', '---|---|---|---|---|---|---');
    for (const a of algorithmStats(list)) out.push([a.name, a.n, s2(a.ms), s2(a.think), s2(a.exec), a.turns.toFixed(1), s2(a.best)].join(' | '));
  };
  if (solves.length) block('All solves', solves);
  if (solves.length > 12) block('Last 12', solves.slice(-12));
  out.push('', '## Solves');
  solves.forEach((s, i) => {
    const r = report(s);
    out.push('', `### ${i + 1} | ${s.date} | ${s2(s.time)}${s.dnf ? ' DNF' : s.penalty ? ' (with +2)' : ''} | ${METHODS[methodOf(s)]}`,
      `turns ${s.turns} | tps ${tps(s)}${r ? ` | think ${s2(r.think)} (${Math.round((r.think / s.time) * 100)}%) | exec ${s2(r.exec)} | pauses ${r.pauses} | median turn ${Math.round(r.turnMs ?? 0)} ms | cross ${r.cross}` : ''}${s.notes?.length ? ` | notes ${s.notes.join(', ')}` : ''}`,
      `scramble: ${s.scramble || '-'}`);
    if (r) {
      out.push('stage | step | time | think | exec | turns | moves');
      for (const x of r.steps) out.push([x.stage, x.name + (x.done === false ? ' (unfinished)' : ''), s2(x.ms), s2(x.think), s2(x.exec), x.turns, x.moves].join(' | '));
      out.push(`raw: ${s.raw}`);
    } else out.push(`solution: ${s.solution}`);
  });
  return out.join('\n') + '\n';
}

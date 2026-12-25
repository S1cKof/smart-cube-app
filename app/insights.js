// Solve insights: how it differs from the usual. Fixed rules and phrases, no network.
import { t } from './i18n.js';
import { report, STAGES, PAUSE_MS } from './steps.js';
import { fmt, mean } from './ui.js';

export const NEED = 3;          // previous solves needed for a comparison
const NOTABLE_MS = 500;         // a smaller difference is not worth mentioning
const NOTABLE_Z = 0.75;         // and it has to stand out from the usual spread

const abs = (ms) => t('{x}\u00a0s', { x: fmt(Math.abs(ms)) });
const versus = (a, b) => t('{a} instead of {b}', { a, b });
const spread = (list, m) => Math.sqrt(mean(list.map((x) => (x - m) ** 2)));
const metrics = (s) => { const r = report(s); return r && r.exec > 0 && s.turns ? { r, think: r.think, exec: r.exec, turns: s.turns, perTurn: r.exec / s.turns } : null; };

function longestPause(r) {
  let at = -1, ms = PAUSE_MS;
  for (let i = 0; i + 1 < r.times.length; i++) if (r.times[i + 1] - r.times[i] > ms) { ms = r.times[i + 1] - r.times[i]; at = i; }
  if (at < 0) return null;
  const step = r.steps.find((x) => x.from <= at && at < x.to);
  return { ms, step, start: at === step.from };
}

/** { text: [sentences], items: [{ good, title, text, ms }] }. ms - time saved or lost */
export function insights(solve, others) {
  const me = metrics(solve);
  if (!me) return null;
  if (solve.notes?.includes('resync')) return { text: [t('Some moves were lost over the link, so there are no insights for this solve.')], items: [] };
  const past = others.filter((s) => !s.notes?.includes('resync')).map((s) => [s, metrics(s)]).filter(([, m]) => m);
  if (past.length < NEED) return { text: [t('Insights appear once there are {n} solves: not enough to compare with yet.', { n: NEED + 1 })], items: [] };

  const items = [];
  const add = (ms, z, item) => { if (Math.abs(ms) >= NOTABLE_MS && z >= NOTABLE_Z) items.push({ good: ms < 0, ms, ...item }); };
  const usual = (k) => mean(past.map(([, m]) => m[k]));
  const zOf = (k) => { const l = past.map(([, m]) => m[k]), m = mean(l); return Math.abs(me[k] - m) / (spread(l, m) || 1e-9); };

  // Time = pauses + moves * time per move, so the three causes add up to the whole difference
  const think = usual('think'), turns = usual('turns'), perTurn = usual('exec') / turns;
  const dThink = me.think - think, dTurns = (me.turns - turns) * perTurn, dSpeed = me.turns * (me.perTurn - perTurn);
  const rate = (x) => (1000 / x).toFixed(1);
  add(dThink, zOf('think'), { kind: 'think', title: dThink < 0 ? t('Less thinking') : t('More thinking'), text: versus(fmt(me.think), fmt(think)) });
  add(dTurns, zOf('turns'), { kind: 'turns', title: dTurns < 0 ? t('Fewer moves') : t('More moves'), text: versus(me.turns, Math.round(turns)) });
  add(dSpeed, zOf('perTurn'), { kind: 'speed', title: dSpeed < 0 ? t('Faster turning') : t('Slower turning'), text: t('TPS without pauses {a} instead of {b}', { a: rate(me.perTurn), b: rate(perTurn) }) });

  // Stages
  const stages = [];
  for (const id of Object.keys(STAGES)) {
    const had = past.map(([, m]) => m.r.stages.find((g) => g.id === id)).filter(Boolean);
    if (had.length < NEED) continue;
    const g = me.r.stages.find((x) => x.id === id), times = had.map((x) => x.ms), avg = mean(times);
    if (!g) {
      const covered = ['ep', 'cp'].includes(id) && me.r.stages.some((x) => x.id === 'pll');
      if (!covered && had.length / past.length >= 0.6) items.push({ good: true, ms: -avg, kind: 'skip', id, title: t('{stage}: not needed', { stage: STAGES[id] }), text: t('usually {x}', { x: fmt(avg) }) });
      continue;
    }
    const ms = g.ms - avg, best = had.length >= 5 && g.ms < Math.min(...times);
    const more = { id, g, avg, dThink: g.think - mean(had.map((x) => x.think)), dExec: g.exec - mean(had.map((x) => x.exec)) };
    stages.push({ ms, ...more });
    add(ms, Math.abs(ms) / (spread(times, avg) || 1e-9), { kind: 'stage', ...more, title: t(best ? '{stage}: personal best' : ms < 0 ? '{stage}: faster' : '{stage}: slower', { stage: STAGES[id] }), text: versus(fmt(g.ms), fmt(avg)) });
  }

  // One unusually long pause
  const pause = longestPause(me.r), pauses = past.map(([, m]) => longestPause(m.r)?.ms ?? 0), avgPause = mean(pauses);
  if (pause) add(Math.max(0, pause.ms - avgPause), (pause.ms - avgPause) / (spread(pauses, avgPause) || 1e-9), { kind: 'pause', title: t('A long stop'), text: `${fmt(pause.ms)}, ${pause.step.name.toLowerCase()}` });

  items.sort((a, b) => Math.abs(b.ms) - Math.abs(a.ms));
  const pick = (good) => items.filter((i) => i.good === good).slice(0, 3);
  return { text: summary(), items: [...pick(true), ...pick(false)] };

  function summary() {
    const avg = mean(others.map((s) => s.time)), diff = solve.time - avg, out = [];
    const vary = (...v) => v[Math.floor(solve.time / 10) % v.length]; // the same solve always gets the same text
    const causes = [
      [dThink, t(dThink < 0 ? 'pauses were shorter by {x}' : 'pauses were longer by {x}', { x: abs(dThink) })],
      [dTurns, t(dTurns < 0 ? '{n} fewer moves' : '{n} more moves', { n: Math.abs(Math.round(turns - me.turns)) })],
      [dSpeed, t(dSpeed < 0 ? 'your hands were faster' : 'your hands were slower')],
    ].filter(([ms]) => Math.abs(ms) >= NOTABLE_MS).sort((a, b) => Math.abs(b[0]) - Math.abs(a[0]));
    const same = causes.filter(([ms]) => ms < 0 === diff < 0).map((c) => c[1]).slice(0, 2), against = causes.find(([ms]) => ms < 0 !== diff < 0);
    if (Math.abs(diff) < 1000) {
      out.push(t(vary('A usual solve for you.', 'Almost the same time as always.', 'This solve was at your average level.')));
      const minus = causes.find(([ms]) => ms < 0), plus = causes.find(([ms]) => ms > 0);
      if (minus && plus) out.push(t('One thing balanced the other: {a}, but {b}.', { a: minus[1], b: plus[1] }));
    } else {
      out.push(t(diff < 0 ? vary('Faster than usual by {x}.', 'A good solve, faster than average by {x}.') : vary('Slower than usual by {x}.', 'Longer than average by {x}.'), { x: abs(diff) }));
      if (same.length) out.push(t(same.length > 1 ? 'Main reasons: {list}.' : 'Main reason: {list}.', { list: same.join(t(' and ')) }));
      if (against) out.push(t(diff < 0 ? 'At the same time, {cause}.' : 'On the plus side, {cause}.', { cause: against[1] }));
    }
    const good = items.find((i) => i.good && ['stage', 'skip'].includes(i.kind)), bad = items.find((i) => !i.good && i.kind === 'stage');
    if (good) out.push(t(good.kind === 'skip' ? 'Lucky: “{stage}” solved itself and saved about {x}.' : vary('The best stage was “{stage}”, {x} gained.', 'Strong point: “{stage}”, {x} gained.'), { stage: STAGES[good.id], x: abs(good.ms) }));
    if (bad) {
      const why = bad.dThink > bad.dExec * 2 ? t('almost all of it in pauses') : bad.dExec > bad.dThink * 2 ? t('in the turns themselves, not in pauses') : t('both pauses and turns took longer than usual');
      out.push(t(vary('Most time was lost on “{stage}”, {x} over the usual, {why}.', 'Weak point: “{stage}”, {x} over the usual, {why}.'), { stage: STAGES[bad.id], x: abs(bad.ms), why }));
      out.push(t('Without this loss it would be {x}.', { x: abs(solve.time - bad.ms) }));
    }
    const stop = items.find((i) => i.kind === 'pause');
    if (stop) out.push(t(pause.start ? 'Longest stop: {x} before the step “{step}”.' : 'Longest stop: {x} within the step “{step}”.', { x: abs(pause.ms), step: pause.step.name }));
    if (solve.notes?.includes('reconnect')) out.push(t('The connection dropped during the solve, so pauses may look longer.'));
    return out;
  }
}

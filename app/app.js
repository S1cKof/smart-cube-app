import { connectGanCube, cubeTimestampLinearFit, now } from './vendor/gan-web-bluetooth.js';
import { FACES, SOLVED, apply, parse, pushMerged, findMoves, OrderGuesser, randomScramble, ScrambleTracker, averageOf, official } from './cube.js';
import { CubeView } from './view3d.js';
import { LinkMonitor, serialize } from './link.js';
import { log, watch } from './log.js';
import { pack, unpack, level, levelTimes, report, setPause, PAUSE_MS, methodOf, guessMethod, METHODS, STAGES, LEVELS } from './steps.js';
import { Sounds } from './sound.js';
import { settingsPage, DEFAULTS } from './settings.js';
import { solveReport, statsPage, verdict, placeOf, miniBar, tpsPair } from './report.js';
import { analysisFile } from './export.js';
import { MODES, Series, isSeries, isCase, seriesInfo, stageInfo, caseInfo, calmInfo, signedTime, trainingPage } from './modes.js';
import { setup, pickCase } from './cases.js';
import { achievementsPage, achievements, progress } from './achievements.js';
import { shareButtons } from './share.js';
import { byPeriod } from './periods.js';
import { t, lang, setLang, locale, put, localize } from './i18n.js';
import { el, fmt, movesText, solvesText, mean, hideTip, medal, confetti } from './ui.js';

const $ = (id) => document.getElementById(id);
const MAC_RE = /^([0-9a-f]{2}[:-]){5}[0-9a-f]{2}$/i;

const data = { solves: [], drills: [], series: [], cube: null, macs: {}, ...(await window.host.load()) };
const fresh = !data.settings; // the first start of a version with settings
const settings = data.settings = { ...DEFAULTS, ...data.settings };
const save = () => window.host.save(data).catch((e) => hint('Could not save the solves: {error}', { error: e.message }));

const sounds = new Sounds(data.sound);

const view = new CubeView(document.querySelector('#cube canvas'));

let conn = null;
let state = SOLVED;       // the real state, everything is shown and computed from it
let cubeState = null;     // what the cube itself believes: may differ if it mixed up the order of moves
const guesser = new OrderGuesser();
let moveNo = 0;
let fixTimer = 0;
let synced = false;       // the state has been received from the cube
let lastSerial = -1;
let lastMoveAt = 0;
let syncTimer = 0;
let phase = 'off';        // off, unsolved, scramble, ready, run
let tracker = null;
let run = null;           // { from, states, moves, startedAt, scramble }

// ---------- rendering ----------

const hint = (text, values) => put($('hint'), text, values);

function setPhase(next) { phase = next; if (next === 'ready' || next === 'run') $('settings').hidden || openSettings(false); document.body.dataset.phase = next; view.idle = next === 'off' && !conn; renderWelcome(); render(); }

function render() {
  const box = $('scramble');
  renderMode();
  if (phase !== 'scramble') {
    box.replaceChildren();
    if (phase === 'ready' && tracker) box.append(...tracker.moves.map((m) => el('span', { className: 'done', textContent: m })));
    hint({
      off: 'Connect a cube and it will appear on the screen.',
      unsolved: 'Solve the cube to get a scramble. Space starts the timer from the current state. If the cube in your hands is already solved, press “Cube is solved”.',
      ready: run?.inspect ? 'Inspection. The timer starts with the first turn.' : 'The timer starts with the first turn.',
      run: isSeries(settings.mode) ? 'Esc gives up this solve, it becomes a DNF.' : 'Esc cancels the solve.',
    }[phase]);
    return;
  }
  const { undo, done, half } = tracker;
  const spans = tracker.moves.map((m, i) => el('span', {
    textContent: i === done && half ? m[0] : m,
    className: i < done ? 'done' : i === done && !undo.length ? 'next' : '',
  }));
  if (undo.length > 6 || tracker.off) {
    box.replaceChildren(el('span', { className: 'label', textContent: t('The scramble went off track. Solve the cube to start over.') }));
  } else {
    if (undo.length) spans.splice(done, 0, el('span', { className: 'label', textContent: t('undo') }), ...undo.map((m) => el('span', { className: 'undo', textContent: m })));
    box.replaceChildren(...spans);
  }
  hint('White on top, green in front. Do the scramble on the cube.');
}

const PERIODS = { today: 'Today', yesterday: 'Yesterday', week: 'This week', 'last-week': 'Last week' };
const opened = new Map(); // period -> open or not, if the person has touched it

let justDone = null; // the solve that has just ended: its step on the podium flashes
function renderStats() {
  const valid = data.solves.filter((s) => !s.dnf), times = data.solves.map(official);
  const top = [...valid].sort((a, b) => a.time - b.time).slice(0, 3);
  const longest = Math.max(...data.solves.map((s) => s.time));
  $('pad-ao5').textContent = fmt(averageOf(times, 5));
  $('pad-best').textContent = fmt(top[0]?.time);
  const motes = { 1: [[38, 5, 0], [54, 6.5, -2.5], [62, 5.8, -4.2]], 2: [[42, 7, -1], [58, 8, -5]], 3: [[40, 7.5, -3], [57, 7, -6]] }; // place: [left %, seconds, delay]
  const glow = (place) => el('span', { className: 'glow' }, ...motes[place].map(([x, time, delay]) => { const i = el('i'); i.style.cssText = `--x:${x}%;--t:${time}s;--d:${delay}s`; return i; }));
  $('podium').replaceChildren(...[2, 1, 3].map((place) => {
    const s = top[place - 1];
    const b = el('button', { className: `p${place}${s ? '' : ' none'}${s && s === justDone ? ' flash' : ''}`, disabled: !s, title: s ? t('{date}, open the breakdown', { date: new Date(s.date).toLocaleString(locale()) }) : '' },
      ...(s ? [glow(place)] : []), medal(place, place === 1 ? 52 : 42), el('span', { className: 'block', textContent: s ? fmt(s.time) : '-' }));
    if (s) b.onclick = () => showDetails(s);
    return b;
  }));
  const speed = mean(valid.filter((s) => s.time > 0).map((s) => s.turns / (s.time / 1000)));
  const rows = [times.length >= 5 && ['ao5', fmt(averageOf(times, 5))], times.length >= 100 && ['ao100', fmt(averageOf(times, 100))], speed !== null && ['TPS', speed.toFixed(1)]].filter(Boolean);
  $('stats').hidden = !rows.length;
  $('stats').replaceChildren(...rows.map(([k, v]) => el('div', {}, el('dt', { textContent: k }), el('dd', { textContent: v }))));
  $('count').textContent = times.length || '';

  const item = ([s, i]) => {
    const place = top.indexOf(s) + 1;
    const b = el('button', {}, place ? medal(place, 22) : el('span', { className: 'no', textContent: i + 1 }), el('b', { textContent: timeText(s) }),
      el('span', {}, miniBar(s, longest), el('span', { className: 'meta', textContent: s.raw || !s.dnf ? `${movesText(s.turns)}, ${tpsPair([s])} TPS` : t('Not finished') })));
    b.onclick = () => showDetails(s);
    b.onkeydown = (e) => { if (e.code === 'Space') e.stopPropagation(); };
    return el('li', { className: place === 1 ? 'best' : '' }, b);
  };
  const groups = byPeriod(data.solves).map((g, n) => {
    const done = g.solves.filter(([s]) => !s.dnf).map(([s]) => s.time);
    const title = PERIODS[g.id] ? t(PERIODS[g.id]) : new Date(`${g.id}-01T00:00`).toLocaleDateString(locale(), { month: 'long', year: 'numeric' });
    const list = el('ol');
    const box = el('details', { className: 'period', open: opened.get(g.id) ?? (n === 0 || g.id in PERIODS) },
      el('summary', {}, el('span', { className: 'name', textContent: title }), el('span', { className: 'meta', textContent: `${solvesText(g.solves.length)}${done.length ? `, ${t('average {a}, best {b}', { a: fmt(mean(done)), b: fmt(Math.min(...done)) })}` : ''}` })), list);
    // Closed groups are filled when opened, so a long history costs nothing
    const fill = () => { if (box.open && !list.childElementCount) list.append(...g.solves.map(item)); };
    box.firstChild.onclick = () => opened.set(g.id, !box.open);
    box.firstChild.onkeydown = (e) => { if (e.code === 'Space') e.stopPropagation(); };
    box.ontoggle = fill;
    fill();
    return box;
  });
  $('history').replaceChildren(...(groups.length ? groups : [el('p', { className: 'empty', textContent: t('Your solves will appear here.') })]));
}

/** 12.34, 14.34+ with a two second penalty, DNF */
const timeText = (s) => (s.dnf ? 'DNF' : fmt(s.time) + (s.penalty ? '+' : ''));

/** Today, 05:45. Yesterday, 23:10. 3 December, 18:20 */
function whenText(date) {
  const d = new Date(date), now = new Date(), start = new Date(now.getFullYear(), now.getMonth(), now.getDate()), time = d.toLocaleTimeString(locale(), { hour: '2-digit', minute: '2-digit' });
  const day = d >= start ? t('Today') : d >= new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1) ? t('Yesterday') : d.toLocaleDateString(locale(), { day: 'numeric', month: 'long', ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
  return `${day}, ${time}`;
}

const others = (s) => data.solves.filter((x) => x !== s);

function showDetails(s) {
  const place = s.dnf ? 9 : placeOf(s, data.solves), d = $('details');
  $('details-body').replaceChildren(...[
    el('div', { className: 'big' }, place <= 3 ? medal(place, 56) : null, el('h2', { textContent: timeText(s) }), el('div', { className: 'tags' }, ...[whenText(s.date), METHODS[methodOf(s)], s.mode && t(MODES[s.mode])].filter(Boolean).map((x) => el('span', { textContent: x })))),
    ...solveReport(s, others(s), el('div', {}, el('h3', { textContent: t('Scramble') }), el('p', { className: 'moves', textContent: s.scramble || t('no scramble') }))),
    el('div', { className: 'solve-foot' }, share(s), penaltyPick(s)),
  ].filter(Boolean));
  d.returnValue = '';
  d.onclose = () => { hideTip(); if (d.returnValue === 'delete') remove(s); };
  if (!d.open) d.showModal();
  d.scrollTop = 0;
}

const share = (s) => shareButtons(s, s.dnf ? 9 : placeOf(s, data.solves), () => toast('Could not make the picture'));

/** The time without a penalty is what the cube measured, the penalty is added on top */
function penaltyPick(s) {
  if (s.dnf && !s.raw) return null; // given up, there is no time to go back to
  const now = s.dnf ? 'dnf' : s.penalty ? '2' : '';
  return el('div', { className: 'segment fit', role: 'group', ariaLabel: t('Penalty') }, ...[['', t('No penalty')], ['2', '+2'], ['dnf', 'DNF']].map(([id, name]) => el('button', {
    textContent: name, ariaPressed: String(id === now), onclick: () => {
      s.time -= s.penalty || 0;
      delete s.penalty; delete s.dnf;
      if (id === '2') { s.penalty = 2000; s.time += 2000; } else if (id === 'dnf') s.dnf = true;
      refresh(); showDetails(s);
    },
  })));
}

function refresh() {
  save(); saveAnalysis(); renderStats();
  if ($('statistics').open) renderStatistics();
}

function remove(s) {
  const at = data.solves.indexOf(s);
  if (at < 0) return;
  data.solves = others(s);
  if (shown === s) showResult(null);
  refresh();
  toast('Solve deleted', {}, 'Undo', () => {
    data.solves = [...data.solves.slice(0, at), s, ...data.solves.slice(at)];
    refresh();
  });
}

let toastTimer = 0;
/** A line at the bottom with one action. It lives inside the open dialog, otherwise the dialog would cover it */
function toast(text, values, action, run) {
  const box = $('toast'), [label, button] = box.children;
  clearTimeout(toastTimer);
  (document.querySelector('dialog[open]') || document.body).append(box);
  label.textContent = t(text, values);
  button.hidden = !action;
  button.textContent = action ? t(action) : '';
  button.onclick = () => { box.hidden = true; run(); };
  box.hidden = false;
  toastTimer = setTimeout(() => { box.hidden = true; }, 8000);
}
document.querySelectorAll('dialog').forEach((d) => d.addEventListener('close', () => { if (d.contains($('toast'))) document.body.append($('toast')); }));

function renderStatistics() { $('statistics-body').replaceChildren(...statsPage(data.solves, showDetails, renderStatistics), ...trainingPage(data.drills, data.series)); }

let shown = null;
/** Breakdown of the solve that has just ended. Goes away with the first scramble move */
function showResult(solve, quiet = false) {
  shown = solve;
  document.body.classList.toggle('result', !!solve);
  const v = solve && verdict(solve, others(solve), { drills: data.drills, series: data.series });
  document.body.classList.toggle('record', !!v?.record);
  $('breakdown').replaceChildren(...(solve ? [el('div', { className: 'result-head' }, v.node, share(solve)), ...solveReport(solve, others(solve))] : []));
  if (v?.record && !quiet) confetti();
  $('breakdown').scrollTop = 0;
  return v;
}

function saveAnalysis() {
  let text;
  try { text = analysisFile(data.solves); } catch (e) { console.warn(e); return; }
  window.host.saveAnalysis(text).catch((e) => console.warn(e));
}

// ---------- solve ----------

function newRound() {
  run = null;
  guesser.clear();
  if (!conn || !synced) { tracker = null; return setPhase('off'); }
  if (state !== SOLVED) { tracker = null; return setPhase('unsolved'); }
  tracker = new ScrambleTracker(nextScramble());
  setPhase('scramble');
}

function arm() {
  guesser.clear();
  run = { from: state, scramble: tracker ? tracker.moves.join(' ') : '', readyAt: now(), inspect: hasInspection(), ghost: settings.mode === 'race' ? ghost() : null };
  $('time').textContent = '0.00';
  showResult(null);
  if (series.done) series = new Series(settings.mode);
  setPhase('ready');
  sounds.play('ready');
}

/** Time of each move since the first one, ms. The cube clock is more precise than Bluetooth delivery time. */
function moveTimes(moves) {
  const local = [];
  moves.forEach((m, i) => local.push(m.localTimestamp ?? (i ? local[i - 1] : moves.find((x) => x.localTimestamp != null)?.localTimestamp ?? 0)));
  const rel = local.map((t) => Math.max(0, t - local[0]));
  if (moves.length < 8) return rel;
  const fit = cubeTimestampLinearFit(moves.map((m) => ({ ...m }))).map((m) => m.cubeTimestamp);
  const sane = fit.every((t, i) => Number.isFinite(t) && (i === 0 || t >= fit[i - 1])) && Math.abs(fit.at(-1) - rel.at(-1)) < 1500;
  return sane ? fit : rel;
}

function finish() {
  if (isCase(settings.mode)) return endCase();
  const times = [0, ...moveTimes(run.moves)];
  const solution = run.moves.reduce((l, m) => pushMerged(l, m.move), []);
  const solve = {
    date: new Date().toISOString(), time: times.at(-1), turns: solution.length, scramble: run.scramble, solution: solution.join(' '),
    raw: pack(run.moves.map((m, i) => [m.move, times[i + 1]])), notes: [...new Set(run.notes)], method: settings.method,
  };
  if (settings.mode === 'stage') return endStage(solve);
  if (settings.mode !== 'timer') solve.mode = settings.mode;
  if (run.penalty) { solve.penalty = run.penalty; solve.time += run.penalty; }
  if (run.dnf) solve.dnf = true;
  data.solves.push(solve);
  justDone = solve;
  if (isSeries(settings.mode)) addToSeries(official(solve));
  save();
  $('time').textContent = timeText(solve);
  saveAnalysis();
  const v = showResult(solve);
  const rest = data.solves.length - 1;
  sounds.play(v.record ? 'record' : rest > 2 && v.place <= 3 ? 'medal' : 'finish');
  if (v.earned.length) sounds.play('badge', { delay: v.record ? 1.6 : 0.9 });
  renderStats();
  justDone = null;
  newRound();
}

function tick() {
  if (phase === 'run') renderRun();
  else if (phase === 'ready' && run.inspect) renderInspection();
  requestAnimationFrame(tick);
}

// ---------- modes ----------

const LAST_LAYER = { layers: 3, cfop: 2, roux: 2 }; // how many stages come before it
let series = new Series(settings.mode);
let training = null;      // the case being trained
let lastDrill = null;     // result of the last training attempt

const hasInspection = () => settings.mode === 'comp' || (settings.inspection && !isCase(settings.mode));
const target = () => Math.max(0, LEVELS[settings.method].indexOf(settings.stage)); // the stage being trained
const peers = () => data.solves.filter((s) => s.raw && !s.dnf && methodOf(s) === settings.method && !s.notes?.includes('resync'));

function nextScramble() {
  if (!isCase(settings.mode)) { training = null; return randomScramble(); }
  training = pickCase(settings.mode, data.drills, training);
  // The first layer goes where the person usually has it
  const seen = {};
  for (const s of data.solves.slice(-20)) { const r = s.raw && report(s); if (r) seen[r.cross] = (seen[r.cross] || 0) + 1; }
  return setup(settings.mode, training, Object.keys(seen).sort((a, b) => seen[b] - seen[a])[0] ?? 'D');
}

/** Times of the stages to race against: of the best solve or the average ones */
function ghost() {
  const list = peers();
  if (!list.length) return null;
  const from = settings.race === 'best' ? [list.reduce((a, b) => (b.time < a.time ? b : a))] : list.slice(-50);
  const all = from.map((s) => levelTimes(unpack(s.raw), settings.method));
  return [0, 1, 2, 3].map((i) => mean(all.map((x) => x[i])));
}
/** How far behind the ghost: known at the end of each stage, grows by itself once the ghost is ahead */
function behind(at) {
  const done = run.at.length, last = done ? run.at[done - 1] - run.ghost[done - 1] : 0;
  return Math.max(last, at - run.ghost[done]);
}

function stageDone(n) {
  if (settings.mode === 'stage' && n > target() && !run.stopped) { run.stopped = true; sounds.play('finish'); } else sounds.play('stage');
}

function renderRun() {
  const at = now() - run.startedAt;
  if (settings.mode === 'stage') {
    const i = target(), from = i ? run.at[i - 1] : 0, to = run.at[i];
    $('time').textContent = from === undefined ? '0.00' : fmt((to ?? at) - from);
    return;
  }
  $('time').textContent = settings.hideTime ? '•••' : fmt(at);
  if (run.ghost) { const d = behind(at), b = $('mode-info').querySelector('.delta'); if (b) { b.textContent = signedTime(d); b.classList.toggle('worse', d > 0); b.classList.toggle('better', d <= 0); } }
}

function renderInspection() {
  const s = (now() - run.readyAt) / 1000;
  $('time').textContent = s <= 15 ? Math.ceil(15 - s) : settings.mode !== 'comp' ? '0' : s <= 17 ? '+2' : 'DNF';
  for (const at of [8, 12]) if (s >= at && !(run.beeps >= at)) { run.beeps = at; sounds.play('inspect'); if (at === 12) sounds.play('inspect', { delay: 0.25 }); }
}

const bestSeries = (mode) => data.series.filter((s) => s.mode === mode && s.average !== null).reduce((m, s) => Math.min(m, s.average), Infinity);
let recordBefore = null;  // the best series before the one that has just ended
function addToSeries(ms) {
  if (series.done) series = new Series(settings.mode);
  series.add(ms);
  if (!series.done) return;
  const best = bestSeries(settings.mode);
  recordBefore = best === Infinity ? null : best;
  const save1 = (x) => (Number.isFinite(x) ? x : null); // JSON has no Infinity: null is a DNF
  data.series.push({ date: new Date().toISOString(), mode: settings.mode, average: save1(series.average), times: series.times.map(save1) });
}
/** Esc in the middle of a series */
function giveUp() {
  const turns = run.moves.reduce((l, m) => pushMerged(l, m.move), []);
  data.solves.push({ date: new Date().toISOString(), time: Math.max(1, now() - run.startedAt), turns: turns.length, scramble: run.scramble, solution: '', notes: [...new Set(run.notes)], method: settings.method, mode: settings.mode, dnf: true });
  addToSeries(Infinity);
  save(); saveAnalysis(); renderStats();
}

function endStage(solve) {
  const at = levelTimes(unpack(solve.raw), settings.method), i = target(), time = at[i] - (i ? at[i - 1] : 0);
  // The scramble may leave a stage already done: there is nothing to time then
  if (time > 0 && !run.notes.includes('resync')) {
    lastDrill = { date: solve.date, kind: 'stage', method: settings.method, stage: LEVELS[settings.method][i], time };
    data.drills.push(lastDrill);
    save();
  }
  $('time').textContent = fmt(Math.max(0, time));
  if (!run.stopped) sounds.play('finish');
  newRound();
}

function endCase() {
  const time = run.lastAt, look = run.startedAt - run.readyAt;
  if (!run.notes.includes('resync')) {
    lastDrill = { date: new Date().toISOString(), kind: settings.mode, case: training, time: look + time, look };
    data.drills.push(lastDrill);
    save();
  }
  $('time').textContent = fmt(look + time);
  sounds.play('finish');
  newRound(); // if the case is done but the cube is not solved, it asks to solve it first
}

function renderMode() {
  const { mode } = settings;
  document.body.dataset.mode = mode;
  $('mode-pick').disabled = $('mode-option').disabled = phase === 'run';
  let info = [];
  if (isSeries(mode)) {
    const best = bestSeries(mode), solves = data.solves.filter((s) => !s.dnf).map((s) => s.time);
    info = seriesInfo(series, solves.length ? Math.min(...solves) : null, series.done ? recordBefore : best === Infinity ? null : best);
  } else if (mode === 'stage') info = stageInfo(data.drills, LEVELS[settings.method][target()], settings.method, lastDrill?.kind === 'stage' ? lastDrill : null);
  else if (isCase(mode)) info = phase === 'ready' || phase === 'run' ? [] : caseInfo(mode, lastDrill?.kind === mode ? lastDrill : null);
  else if (mode === 'race') {
    const g = run?.ghost && (phase === 'run' || phase === 'ready') ? run.ghost : ghost();
    info = g ? [phase === 'run' ? el('b', { className: 'delta' }) : null, el('span', { textContent: `${t(settings.race === 'best' ? 'Best solve' : 'Average')} ${fmt(g[3])}` })].filter(Boolean) : [el('span', { textContent: t('There is no solve to race against yet') })];
  } else if (mode === 'calm') {
    const usual = peers().slice(-20).map((s) => report(s).steps.filter((x) => EARLY_STAGES.includes(x.stage)).reduce((n, x) => n + x.pauses, 0));
    info = calmInfo(run?.pauses, usual.length ? mean(usual) : null);
  }
  $('mode-info').replaceChildren(...info);
}
const EARLY_STAGES = ['cross', 'corners', 'mid', 'f2l', 'fb', 'sb'];

function fillModes() {
  const option = (value, text, chosen) => el('option', { value, textContent: text, selected: chosen });
  $('mode-pick').replaceChildren(...Object.entries(MODES).map(([id, name]) => option(id, t(name), id === settings.mode)));
  const extra = settings.mode === 'stage' ? LEVELS[settings.method].map((id, i) => option(id, STAGES[id], i === target()))
    : settings.mode === 'race' ? [['best', 'Best solve'], ['average', 'Average']].map(([id, name]) => option(id, t(name), id === settings.race)) : [];
  $('mode-option').hidden = !extra.length;
  $('mode-option').replaceChildren(...extra);
  $('mode-pick').ariaLabel = t('Mode');
  $('mode-option').ariaLabel = t('What to train');
}
/** A new mode or stage: the current attempt is dropped */
function changeMode() {
  series = new Series(settings.mode);
  lastDrill = null;
  fillModes();
  const same = !training && !isCase(settings.mode); // the scramble suits the new mode as well
  if (conn && phase !== 'off') {
    showResult(null);
    $('time').textContent = '0.00';
    if (same && phase === 'ready') arm(); else if (same && phase === 'scramble') render(); else newRound();
  } else renderMode();
  save();
}
function setMode(mode) { settings.mode = mode; changeMode(); }
$('mode-pick').onchange = () => { $('mode-pick').blur(); setMode($('mode-pick').value); };
$('mode-option').onchange = () => { $('mode-option').blur(); settings[settings.mode === 'stage' ? 'stage' : 'race'] = $('mode-option').value; changeMode(); };

// ---------- cube events ----------

function onMove(e) {
  const move = parse(e.move)[0];
  if (synced) {
    const step = (e.serial - lastSerial) & 255;
    // The cube repeats past moves in each packet. This one was already counted when the state was synced
    if (step === 0 || step > 127) { log('skip-old', `${move}#${e.serial}`); return; }
    if (step > 1) { log('gap', { from: lastSerial, to: e.serial }); needSync = true; resync(); }
  }
  lastSerial = e.serial;
  lastMoveAt = now();
  guesser.push(state, move, ++moveNo, e.cubeTimestamp);
  cubeState = apply(cubeState ?? state, move);
  state = apply(state, move);
  view.turn(move, state);
  // After a pause, check the state with the cube in case moves were lost
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => conn?.sendCubeCommand({ type: 'REQUEST_FACELETS' }).catch(() => {}), 1500);
  if (!synced) return;

  if (phase === 'ready') {
    Object.assign(run, { states: [run.from], moves: [], notes: [], level: level(run.from, settings.method), firstNo: moveNo, startedAt: e.localTimestamp ?? now(), at: [], pauses: 0, lastAt: 0 });
    if (run.inspect && settings.mode === 'comp') { const s = (run.startedAt - run.readyAt) / 1000; if (s > 17) run.dnf = true; else if (s > 15) run.penalty = 2000; }
    run.at = Array(run.level).fill(0);
    setPhase('run');
  }
  if (phase === 'run') {
    run.moves.push({ face: e.face, direction: e.direction, move, localTimestamp: e.localTimestamp, cubeTimestamp: e.cubeTimestamp });
    run.states.push(state);
    if (state !== SOLVED) reorder((s) => s === SOLVED);
    const at = (e.localTimestamp ?? now()) - run.startedAt;
    if (at - run.lastAt > PAUSE_MS && run.level < LAST_LAYER[settings.method]) run.pauses++;
    run.lastAt = at;
    const reached = level(state, isCase(settings.mode) ? 'cfop' : settings.method);
    if (reached > run.level) { run.level = reached; while (run.at.length < reached) run.at.push(at); if (state !== SOLVED) stageDone(reached); }
    if (state === SOLVED || (settings.mode === 'oll' && reached >= 3)) finish();
    else renderMode();
  } else if (phase === 'scramble') {
    showResult(null);
    const before = { done: tracker.done, bad: tracker.undo.length > 0 || tracker.off };
    tracker.onMove(move, state);
    if (tracker.undo.length && reorder((s) => tracker.states.includes(s))) tracker.locate(state);
    if (!before.bad && (tracker.undo.length || tracker.off)) sounds.play('wrong');
    else if (tracker.done > before.done && !tracker.complete) sounds.play('tick');
    if (tracker.complete) arm();
    else if (state === SOLVED && tracker.done === 0) newRound();
    else render();
  } else if (phase === 'unsolved') {
    if (state !== SOLVED) reorder((s) => s === SOLVED);
    if (state === SOLVED) newRound();
  }
  scheduleFix();
}

/** If everything adds up with swapped moves, the cube mixed up their order */
function reorder(test) {
  const v = guesser.find(test);
  if (!v) return false;
  log('reordered', { swaps: v.swaps.map((n) => moveNo - n), phase });
  if (phase === 'run') {
    run.notes.push('reordered');
    for (const no of v.swaps) {
      const i = no - run.firstNo, a = run.moves[i - 1], b = run.moves[i];
      const turn = ({ move, face, direction }) => ({ move, face, direction });
      [run.moves[i - 1], run.moves[i]] = [{ ...a, ...turn(b) }, { ...b, ...turn(a) }];
    }
    run.states = run.moves.reduce((l, m) => [...l, apply(l.at(-1), m.move)], [run.from]);
  }
  state = v.state;
  view.set(state);
  guesser.clear();
  return true;
}

/** The cube is solved but believes otherwise: fix its memory while nobody turns it */
function scheduleFix() {
  clearTimeout(fixTimer);
  if (state !== SOLVED || cubeState === SOLVED) return;
  fixTimer = setTimeout(async () => {
    log('fix-cube');
    try {
      await conn?.sendCubeCommand({ type: 'REQUEST_RESET' });
      await conn?.sendCubeCommand({ type: 'REQUEST_FACELETS' });
    } catch (e) { console.warn(e); }
  }, 1000);
}

/** More moves were lost than the cube repeats: ask for the state until the move number matches */
let needSync = false;
let resyncTimer = 0;
function resync() {
  clearTimeout(resyncTimer);
  if (!conn || !needSync) return;
  conn.sendCubeCommand({ type: 'REQUEST_FACELETS' }).catch(() => {});
  resyncTimer = setTimeout(resync, 400);
}

function onFacelets(e) {
  const ahead = (e.serial - lastSerial) & 255;
  // Matches the cube memory or the real state (after its memory was fixed)
  if (synced && ahead === 0 && (e.facelets === cubeState || e.facelets === state)) { cubeState = e.facelets; needSync = false; return; }
  // Gen2 packets come in order: if the number jumped ahead, moves were lost and can be computed
  if (synced && !needSync && !conn.driver.moveBuffer && ahead > 0 && ahead < 5) {
    const lost = findMoves(cubeState, e.facelets, ahead);
    if (lost) {
      if (phase === 'run') run.notes.push('recovered');
      log('recovered', { moves: lost.join(' '), serial: e.serial });
      const t = now();
      lost.forEach((move, i) => onMove({
        move, face: FACES.indexOf(move[0]), direction: move[1] ? 1 : 0, serial: (lastSerial + 1) & 255,
        localTimestamp: i === lost.length - 1 ? t : null, cubeTimestamp: null,
      }));
      return;
    }
  }
  if (synced && e.serial !== lastSerial && now() - lastMoveAt < 1000) return; // some moves are still on the way
  needSync = false;
  if (synced && e.facelets !== cubeState) log('fixed', { serial: e.serial, last: lastSerial, phase });
  lastSerial = e.serial;
  if (synced && e.facelets === cubeState) return;
  const first = !synced;
  synced = true;
  if (first && greet) { greet = false; sounds.play('connect'); }
  if (e.facelets !== cubeState) { state = e.facelets; guesser.clear(); } // otherwise the state from before the disconnect is right
  cubeState = e.facelets;
  view.set(state);
  if (first && resume) { resume = false; return resumeRound(); }
  if (phase === 'scramble') { tracker.locate(state); return tracker.complete ? arm() : render(); }
  if (first || phase !== 'run') return newRound();
  // Moves were lost mid-solve: the time is right, the breakdown may be incomplete
  run.states[run.states.length - 1] = state;
  run.notes.push('resync');
  if (state === SOLVED) finish();
}

/** The link dropped and came back: continue from the same place if possible */
let resume = false;
let greet = false;        // no sound yet after connecting
function resumeRound() {
  log('resume', { phase, solved: state === SOLVED });
  if (phase === 'run' && state !== SOLVED) { run.notes.push('reconnect'); run.states[run.states.length - 1] = state; return render(); }
  if (phase === 'ready' && state === run.from) return render();
  if (phase === 'scramble') { tracker.locate(state); return tracker.complete ? arm() : render(); }
  const lost = phase === 'run';
  newRound();
  if (lost) hint('The cube was solved while the link was down, so the time is unknown. The solve was not recorded.');
}

let link = null;
const LINK_TEXT = ['No reply', 'Weak', 'Fair', 'Good', 'Excellent'];

function renderLink() {
  const q = link?.quality;
  $('link').dataset.level = q ? q.level : 'off';
  $('link-text').textContent = !link ? t('No link') : !q ? t('Measuring') : q.level === 0 ? t(LINK_TEXT[0]) : `${t(LINK_TEXT[q.level])}, ${t('{x} ms', { x: Math.round(q.ms) })}`;
  document.querySelectorAll('.bars i').forEach((b, i) => b.classList.toggle('lit', !!q && i < q.level));
  // One bar per probe, a full-height red one means no reply
  const g = $('link-graph').getContext('2d');
  g.clearRect(0, 0, 160, 44);
  link?.samples.forEach((ms, i, all) => {
    const h = ms === null ? 44 : Math.min(44, Math.max(3, (ms / 450) * 44));
    g.fillStyle = ms === null || ms > 450 ? '#ff6b60' : ms > 220 ? '#ffd21c' : '#13b455';
    g.fillRect(160 - (all.length - i) * 4, 44 - h, 3, h);
  });
}
setInterval(renderLink, 150);

function onEvent(e) {
  if (e.type !== 'DISCONNECT') link?.packet(e.type === 'BATTERY');
  if (e.type === 'MOVE') { link?.touch(); onMove(e); }
  else if (e.type === 'FACELETS') onFacelets(e);
  else if (e.type === 'GYRO') { view.gyro(e.quaternion); $('align').hidden = false; }
  else if (e.type === 'BATTERY') put($('battery'), 'Battery {n}%', { n: e.batteryLevel });
  else if (e.type === 'DISCONNECT') onDisconnect();
}

// ---------- screen without a cube ----------

// From the list in vendor/gan-web-bluetooth.js. Only the first one was checked on a real cube
const MODELS = ['GAN356 i 3', 'GAN356 i Carry', 'GAN356 i Carry S', 'GAN356 i Carry 2', 'GAN12 ui', 'GAN12 ui FreePlay', 'GAN12 ui Maglev', 'GAN14 ui FreePlay', 'GAN Mini ui FreePlay', 'Monster Go 3Ai'];
let bluetooth = true;     // is there a working adapter
let failed = null;        // name of the cube that was found but did not connect
async function checkBluetooth(known) {
  try { bluetooth = known ?? (await navigator.bluetooth?.getAvailability?.()) !== false; } catch { bluetooth = true; }
  renderWelcome();
}
navigator.bluetooth?.addEventListener?.('availabilitychanged', (e) => checkBluetooth(e.value));

function renderWelcome() {
  // If the link drops during a scramble or a solve the screen stays: the app continues from the same place
  const off = !conn && phase === 'off';
  document.body.classList.toggle('offline', off);
  if (!off) return;
  const name = data.cube?.name || t('Device');
  const kind = !bluetooth ? 'bluetooth' : failed && !requesting ? 'failed' : picked && requesting ? 'connecting' : wanted ? 'search' : data.cube ? 'known' : 'never';
  const [title, text] = {
    bluetooth: ['Bluetooth is off', 'Turn it on in Windows settings. If the computer has no Bluetooth, a USB adapter will do.'],
    failed: ['{name} was found but did not connect', 'Turn a face and try again. The cube app on your phone must be closed.'],
    connecting: ['Connecting to {name}', 'This takes a few seconds.'],
    search: data.cube && wanted === 'auto' ? ['Looking for {name}', 'Turn any face to wake it up. It will connect by itself.'] : ['Looking for a cube', 'Turn any face to wake it up.'],
    known: ['Cube not connected', 'Turn a face of {name} and press the button.'],
    never: ['Cube not connected', 'Connect a smart cube to get scrambles, times and a breakdown of every solve.'],
  }[kind];
  const values = { name: kind === 'failed' ? failed : kind === 'connecting' ? picked.name || t('Device') : name };
  $('welcome').dataset.kind = kind;
  put($('welcome-title'), title, values);
  put($('welcome-text'), text, values);
  put($('welcome-connect'), kind === 'search' && wanted === 'auto' ? 'Another cube' : 'Connect');
  $('welcome-connect').disabled = kind === 'connecting';
  $('models').replaceChildren(...MODELS.map((m, i) => el('li', {}, m, el('small', { textContent: t(i ? 'not checked' : 'checked') }))));
}
$('welcome-connect').onclick = () => $('connect').click();

// ---------- connection ----------

let wanted = null;        // null, 'auto' or 'manual'
let requesting = false;
let retryTimer = 0;

function status(kind, text, values) {
  queueMicrotask(renderWelcome);
  $('status').dataset.state = kind;
  put($('status-text'), text, values);
  put($('mini-note'), text, values);
  $('status').title = t(text, values);
}

function askMac() {
  return new Promise((resolve) => {
    const d = $('mac');
    d.returnValue = '';
    d.onclose = () => resolve(d.returnValue === 'ok' ? $('mac-input').value.trim() : null);
    d.showModal();
  });
}

let picked = null;
async function macProvider(device, isFallback) {
  picked = { id: await window.host.pickedId(), name: device.name };
  log('picked', device.name);
  $('picker').close();
  status('wait', 'Connecting to {name}', { name: device.name });
  if (isFallback) {
    const mac = await askMac();
    if (mac) data.macs[picked.id] = mac;
    return mac;
  }
  // On Windows the Electron device id is the MAC address
  return data.macs[picked.id] || (MAC_RE.test(picked.id) ? picked.id : null);
}

function scan(mode) {
  log('scan', mode);
  wanted = mode;
  if (mode === 'manual') failed = null;
  clearTimeout(retryTimer);
  if (requesting || conn) return;
  requesting = true;
  picked = null;
  if (mode === 'auto') status('wait', 'Waiting for {name}. Turn a face to wake it up', { name: data.cube.name });
  else status('wait', 'Looking for a cube');
  put($('connect'), mode === 'auto' ? 'Another cube' : 'Connect');
  window.host.scan(mode === 'auto' ? data.cube.id : pickId);
}

// Called from the main process so that Chromium counts it as a user gesture
window.cubeRequest = async () => {
  let error = null;
  try {
    const c = await connectGanCube(macProvider);
    data.cube = picked;
    save();
    attach(c);
  } catch (e) { error = e; }
  requesting = false;
  if (!error) return;
  console.warn(error);
  checkBluetooth();
  log('connect-error', { error: `${error.name}: ${error.message}`, found: !!picked });
  if (!wanted) return idle();
  if (picked) { // the cube was found but the connection failed
    failed = picked.name || t('Device');
    const bad = error.name === 'NotFoundError' || /MAC|unsupported/i.test(error.message);
    delete data.macs[picked.id];
    if (bad || wanted === 'manual') {
      wanted = null;
      status('off', bad ? '{name}: not a smart cube, or this model is not supported' : 'Could not connect to {name}. Turn a face and try again', { name: picked.name || t('Device') });
      put($('connect'), 'Connect');
      return;
    }
  } else if (error.name !== 'NotFoundError') {
    $('picker-error').textContent = t('Bluetooth is unavailable. Check that it is turned on in Windows.');
  }
  const mode = wanted;
  retryTimer = setTimeout(() => wanted === mode && scan(mode), error.name === 'NotFoundError' ? 100 : 3000);
};

function idle() {
  status('off', 'Cube not connected');
  put($('connect'), 'Connect');
}

function attach(c) {
  conn = c;
  failed = null;
  wanted = null;
  synced = false;
  lastSerial = -1;
  greet = true;
  view.align();
  $('picker').close();
  log('connected', c.deviceName);
  if (MAC_RE.test(c.deviceMAC)) window.host.fastLink(c.deviceMAC.replaceAll('-', ':'));
  watch(c);
  serialize(c);
  link?.stop();
  link = new LinkMonitor(c);
  c.events$.subscribe((e) => conn === c && onEvent(e));
  status('on', c.deviceName);
  put($('connect'), 'Disconnect');
  $('reset').hidden = false;
  hint('Reading the cube state.');
  (async () => {
    // The first requests sometimes get lost, repeat until answered
    let error = null;
    for (let i = 0; i < 5 && conn === c && !synced; i++) {
      try { await c.sendCubeCommand({ type: 'REQUEST_FACELETS' }); error = null; } catch (e) { error = e; }
      await new Promise((r) => setTimeout(r, 700));
    }
    if (conn !== c) return;
    if (error) throw error;
    c.sendCubeCommand({ type: 'REQUEST_BATTERY' }).catch(() => {});
    setTimeout(() => {
      if (conn !== c || synced) return;
      hint('The cube is connected but its data cannot be read. The MAC address is probably wrong. Disconnect and connect again.');
      delete data.macs[picked?.id];
    }, 2000);
  })().catch((e) => { console.warn(e); c.disconnect(); });
}

function onDisconnect(byUser = false) {
  if (!conn) return;
  log('disconnect', { byUser, phase });
  window.host.fastLink(null);
  if (!byUser) sounds.play('lost');
  conn = null;
  needSync = false;
  clearTimeout(fixTimer);
  link?.stop();
  link = null;
  clearTimeout(syncTimer);
  put($('battery'), '');
  $('align').hidden = $('reset').hidden = true;
  synced = false;
  resume = !byUser && ['run', 'ready', 'scramble'].includes(phase);
  if (!resume) newRound(); else hint('The link dropped, reconnecting. Turn a face. Continue from the same place.');
  idle();
  if (!byUser && data.cube) scan('auto');
}

$('connect').onclick = () => {
  if (conn) { const c = conn; onDisconnect(true); c.disconnect().catch(() => {}); return; }
  clearDevices();
  $('picker-error').textContent = '';
  $('picker').showModal();
  if (requesting) { wanted = 'manual'; window.host.choose(''); } else scan('manual');
};
$('picker').addEventListener('close', () => {
  if (wanted !== 'manual' || picked) return;
  wanted = null;
  clearTimeout(retryTimer);
  window.host.choose('');
  idle();
});
// ---------- device list ----------

const CUBE_NAME = /^(GAN|MG|AiCube)/i;
const rows = new Map();   // id -> { button, name }
let pickId = null;        // the chosen device we are waiting for

function clearDevices() {
  rows.clear();
  pickId = null;
  $('others').replaceChildren();
  $('others-count').textContent = '';
  $('cubes').replaceChildren(el('li', { textContent: t('No smart cubes in sight yet') }));
}

// Buttons are not recreated, so the list does not jump under the cursor
function showDevice({ id, name }) {
  // Chromium gives nameless devices a service name with the address
  const nameless = !name || name.includes(id), label = nameless ? t('Nameless') : name;
  const old = rows.get(id);
  if (old && (old.label === label || nameless)) return;
  old?.item.remove();
  const button = el('button', {}, el('span', { textContent: label }), el('small', { textContent: id }));
  button.onclick = () => {
    pickId = id;
    rows.forEach((r) => r.item.firstChild.setAttribute('aria-busy', r.item === item));
    window.host.choose(id);
  };
  const item = el('li', {}, button);
  rows.set(id, { item, label });
  if (CUBE_NAME.test(label)) {
    if (!$('cubes').querySelector('button')) $('cubes').replaceChildren();
    $('cubes').append(item);
  } else if (nameless) $('others').append(item);
  else $('others').prepend(item);
  $('others-count').textContent = $('others').childElementCount || '';
}
window.host.onShown((on) => document.body.classList.toggle('asleep', !on));
window.host.onDevices((list) => list.forEach(showDevice));

$('reset').onclick = async () => {
  log('reset');
  synced = false;
  cubeState = null;
  try {
    await conn.sendCubeCommand({ type: 'REQUEST_RESET' });
    await conn.sendCubeCommand({ type: 'REQUEST_FACELETS' });
  } catch (e) { console.warn(e); hint('The command did not reach the cube. Try again.'); }
};
$('align').onclick = () => view.align();
function renderAchievements() { $('achievements-body').replaceChildren(...achievementsPage(data)); }
$('open-achievements').onclick = () => { renderAchievements(); $('achievements').showModal(); $('achievements').scrollTop = 0; };
$('open-stats').onclick = () => { renderStatistics(); $('statistics').showModal(); $('statistics').scrollTop = 0; };
$('statistics').addEventListener('close', hideTip);

// ---------- language ----------

function changeLanguage(next) {
  setLang(next);
  localize();
  $('status').title = $('status-text').textContent;
  renderMini();
  renderUpdate();
  page.translate();
  fillModes();
  renderKnownCube();
  renderAssign();
  renderStats();
  if (shown) showResult(shown, true);
  if (phase === 'scramble') render();
  renderWelcome();
  document.querySelectorAll('[data-lang]').forEach((b) => { b.ariaPressed = String(b.dataset.lang === next); });
}
document.querySelectorAll('[data-lang]').forEach((b) => { b.onclick = () => { data.lang = b.dataset.lang; changeLanguage(data.lang); save(); saveAnalysis(); }; });

// ---------- mini window ----------

$('mini').onclick = () => window.host.setMini(!document.body.classList.contains('popout'));
window.host.onMini((on) => {
  document.body.classList.toggle('popout', on);
  if (on && !$('settings').hidden) openSettings(false);
  renderMini();
  hideTip();
});
function renderMini() {
  const on = document.body.classList.contains('popout');
  $('mini').ariaLabel = t(on ? 'Back to the large window' : 'Mini window');
  $('mini').title = t(on ? 'Back to the large window' : 'Mini window on top of the others');
}

// ---------- update ----------

let update = null;
/** The button is always there: it checks for updates, and once there is one it installs it */
function renderUpdate() {
  const b = $('update');
  b.classList.toggle('ready', !!update);
  b.querySelector('span').textContent = update ? t('Update') : '';
  b.ariaLabel = t(update ? 'Update' : 'Check for updates');
  b.title = update ? t(update.manual ? 'Version {version} is out. It has to be downloaded in full, the download page will open' : 'Version {version} is out. The app will restart, your solves are kept', update) : t('Check for updates');
}
window.host.onUpdate((info) => { update = info; renderUpdate(); });
async function lookForUpdate() {
  const buttons = [$('update'), $('check-update')];
  buttons.forEach((b) => { b.disabled = true; });
  const r = await window.host.checkUpdate();
  buttons.forEach((b) => { b.disabled = false; });
  toast({ latest: 'This is the latest version', error: 'Could not check for updates' }[r] ?? 'A new version is out: press Update at the top');
}
$('update').onclick = async () => {
  if (phase === 'run') return;
  if (!update) return lookForUpdate();
  const error = await window.host.installUpdate();
  if (error) toast('The update was not installed, the previous version still works. Check that the app is in a normal folder, not in Program Files.');
};

// ---------- settings ----------

const page = settingsPage({ settings, sounds, saveSounds: () => { data.sound = sounds.settings; save(); }, changed });
function changed(name) {
  applySettings();
  if (name === 'method') { fillModes(); if (settings.mode === 'stage') changeMode(); }
  if (name === 'pause') { saveAnalysis(); renderStats(); if (shown) showResult(shown, true); }
  save();
}
function applySettings() {
  setPause(settings.pause);
  document.body.classList.toggle('no-link', !settings.link);
  $('roux-note').hidden = settings.method !== 'roux';
  renderAssign();
}
assignMissing();
fillModes();
page.show();
applySettings();

function openSettings(on) {
  if (on && phase === 'run') return;
  $('settings').hidden = !on;
  document.querySelector('main').hidden = on;
  if (!on) return $('open-settings').focus({ preventScroll: true });
  page.show();
  renderKnownCube();
  $('close-settings').focus({ preventScroll: true });
}
$('open-settings').onclick = () => openSettings($('settings').hidden);
$('close-settings').onclick = () => openSettings(false);

function renderKnownCube() {
  $('known-cube').textContent = data.cube ? t('Last cube: {name}', { name: data.cube.name || t('Device') }) : t('No cube has been connected yet');
  $('forget').disabled = !data.cube;
}
$('forget').onclick = () => {
  if (conn) $('connect').onclick(); // disconnect
  wanted = null;
  clearTimeout(retryTimer);
  window.host.choose('');
  data.cube = null;
  data.macs = {};
  failed = null;
  save();
  idle();
  renderKnownCube();
};

$('export').onclick = async () => {
  const r = await window.host.exportSolves(data.solves);
  if (r) toast(r.error ? 'Could not save the file: {error}' : 'Saved: {solves}', { error: r.error, solves: solvesText(data.solves.length) });
};
$('import').onclick = async () => {
  const r = await window.host.importSolves();
  if (!r) return;
  if (r.error) return toast('This file has no solves that can be read');
  const known = new Set(data.solves.map((s) => s.date)), before = data.solves;
  const added = r.solves.filter((s) => !known.has(s.date) && known.add(s.date));
  if (!added.length) return toast('Nothing new in the file');
  data.solves = [...data.solves, ...added].sort((a, b) => a.date.localeCompare(b.date));
  assignMissing();
  refresh();
  toast('Added: {solves}', { solves: solvesText(added.length) }, 'Undo', () => { data.solves = before; refresh(); });
};
$('open-folder').onclick = () => window.host.openFolder();
$('check-update').onclick = lookForUpdate;
window.host.version().then((v) => { $('version').textContent = v; });

/** Old solves have no method. They all get the same one, judged by how the first two layers were solved */
function assignMissing() {
  const old = data.solves.filter((s) => !s.method);
  if (!old.length) return;
  const m = guessMethod(old);
  old.forEach((s) => { s.method = m; });
  if (fresh) settings.method = m;
}
function renderAssign() {
  const n = data.solves.filter((s) => s.method !== settings.method).length;
  $('assign').hidden = !n;
  $('assign-text').textContent = n ? t('Past solves with another method: {n}', { n }) : '';
}
$('assign-method').onclick = () => {
  const before = data.solves.map((s) => [s, s.method]);
  data.solves.forEach((s) => { s.method = settings.method; });
  const update = () => { renderAssign(); refresh(); };
  update();
  toast('Method assigned: {name}', { name: METHODS[settings.method] }, 'Undo', () => { before.forEach(([s, m]) => { s.method = m; }); update(); });
};

addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]')) return;
  if (!$('settings').hidden) { if (e.code === 'Escape') openSettings(false); return; }
  if (e.code === 'Space' && phase === 'unsolved' && ['timer', 'race', 'calm'].includes(settings.mode)) { e.preventDefault(); arm(); }
  else if (e.code === 'Escape' && (phase === 'run' || phase === 'ready')) { if (phase === 'run' && isSeries(settings.mode)) giveUp(); $('time').textContent = '0.00'; newRound(); }
});
// Space must not press a button that still has focus
document.querySelectorAll('header button').forEach((b) => b.addEventListener('click', () => b.blur()));

document.body.dataset.phase = phase;
view.idle = true;
render();
// The app used to be in Russian only: whoever already has solves keeps it
checkBluetooth();
changeLanguage(data.lang || (data.solves.length || /^(ru|be)/.test(navigator.language) ? 'ru' : 'en'));
tick();
if (data.solves.length) saveAnalysis();
window.cubeTest = { sounds, attach, showResult, SOLVED, get state() { return state; }, get phase() { return phase; }, get tracker() { return tracker; }, get run() { return run; }, get series() { return series; }, setMode, data };
if (data.cube && settings.auto) scan('auto'); else idle();

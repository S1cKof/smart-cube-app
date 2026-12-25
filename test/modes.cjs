// Solving modes with a fake cube, run by build.ps1
const { app, BrowserWindow } = require('electron');
const fs = require('fs'), path = require('path'), os = require('os'), assert = require('assert/strict');
const out = path.join(__dirname, 'out'); fs.mkdirSync(out, { recursive: true });
process.env.SMARTCUBE_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'smartcube-'));
app.commandLine.appendSwitch('lang', 'en-US');
require('../app/main.js');
const mock = require('./mock.cjs');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  await app.whenReady();
  while (!BrowserWindow.getAllWindows().length) await sleep(50);
  const w = BrowserWindow.getAllWindows()[0], errs = [];
  w.webContents.on('console-message', (e) => { if (['error', 'warning'].includes(e.level)) errs.push(e.message); });
  const js = (c) => w.webContents.executeJavaScript(c, true);
  const shot = async (n) => { await sleep(300); fs.writeFileSync(path.join(out, n + '.png'), (await w.webContents.capturePage()).toPNG()); };
  const until = async (c) => { for (let i = 0; i < 80; i++) { if (await js(c)) return; await sleep(50); } throw new Error(`timed out: ${c}, phase ${await js('cubeTest.phase')}`); };
  const moves = async (list, gap = 8) => { for (const m of list) for (const q of m[1] === '2' ? [m[0], m[0]] : [m]) { await js(`mock.move("${q}")`); await sleep(gap); } };
  const inv = (l) => l.map((m) => (m[1] === '2' ? m : m[1] ? m[0] : m + "'")).reverse();
  const info = () => js(`document.getElementById('mode-info').textContent`), phase = () => js('cubeTest.phase'), solves = () => js('cubeTest.data.solves.length');
  const scramble = async () => { await until(`cubeTest.phase==='scramble'`); const m = await js('cubeTest.tracker.moves'); await moves(m); await until(`cubeTest.phase==='ready'`); return m; };
  // A scramble with a known solution instead of the random one
  const planned = async (solution) => { await until(`cubeTest.phase==='scramble'`); await js(`{const t=cubeTest.tracker;Object.assign(t,new t.constructor(${JSON.stringify(inv(solution))}))}`); await scramble(); };
  const SUNE = "R U R' U R U2 R'".split(' '), T = "R U R' U' R' F R2 U' R' U' R U R' F'".split(' ');
  const solve = async (gap = 12) => { const m = await scramble(); await moves(inv(m), gap); };
  await until('!!window.cubeTest'); await js(`cubeTest.sounds.gain.disconnect()`); await js('cubeTest.sounds.ready');
  await js(`(${mock})()`);
  await js(`document.getElementById('connect').click()`); await until(`document.getElementById('mac').open`);
  await js(`document.getElementById('mac-input').value='AB:12:34:56:78:9A';document.querySelector('#mac button[value=ok]').click()`);
  await until(`cubeTest.phase==='unsolved'`); await moves(["R'", "F'"], 60);

  // Race and no pauses without anything to compare with, then with it
  await js(`cubeTest.setMode('race')`); assert.match(await info(), /no solve to race/); await solve();
  assert.equal(await js('cubeTest.data.solves[0].mode'), 'race'); assert.match(await info(), /^Best solve \d/);
  let m = await scramble(); await moves(inv(m).slice(0, 6), 12); await sleep(1500);
  assert.match(await info(), /^\+\d+\.\d\dBest solve/); await shot('n1-race'); await moves(inv(m).slice(6)); // far behind by now
  await js(`cubeTest.setMode('calm')`); m = await scramble(); await moves(inv(m).slice(0, 3)); await sleep(700); await moves(inv(m).slice(3, 5)); await sleep(700); await moves(inv(m).slice(5, 6));
  assert.match(await info(), /Pauses before the last layer: 2usually/); await shot('n2-calm'); await moves(inv(m).slice(6)); await until(`cubeTest.data.solves.length===3`);

  // A series: four solves, one given up. The DNF is dropped as the worst
  await js(`cubeTest.setMode('ao5')`); assert.match(await info(), /Five solves/);
  await solve(); await until(`cubeTest.series.times.length===1`); assert.match(await info(), /At your record pace/);
  m = await scramble(); await moves(inv(m).slice(0, 5)); await js(`dispatchEvent(new KeyboardEvent('keydown',{code:'Escape'}))`);
  assert.equal(await phase(), 'unsolved'); assert.ok(await js('cubeTest.data.solves.at(-1).dnf&&cubeTest.series.times[1]===Infinity')); await moves(inv(m).slice(5));
  await solve(); await solve(); await until(`cubeTest.series.times.length===4`); assert.match(await info(), /Average will be from .* to DNF/); await shot('n3-series');
  await solve(); await until(`cubeTest.series.done`); assert.match(await info(), /\(DNF\).*Average \d/); assert.equal(await js('cubeTest.data.series.length'), 1);
  assert.deepEqual(await js('cubeTest.data.series[0].times.map((x)=>x===null)'), [false, true, false, false, false]); await shot('n4-series-done');
  assert.ok(await js(`document.getElementById('history').textContent.includes('Not finished')`));
  await scramble(); assert.equal(await js('cubeTest.series.times.length'), 0); await js(`cubeTest.setMode('comp')`); assert.equal(await phase(), 'ready'); assert.ok(await js('cubeTest.run.inspect')); // a scrambled cube suits any mode except the trainers
  await js(`cubeTest.setMode('pll')`); assert.equal(await phase(), 'unsolved'); await js(`cubeTest.setMode('comp')`);
  await js(`mock.cur=mock.solved`); await js(`document.getElementById('reset').click()`); await sleep(400);

  // Competition: inspection, +2 after 15 seconds, DNF after 17
  m = await scramble(); await sleep(60); assert.equal(await js(`document.getElementById('time').textContent`), '15'); await js('cubeTest.run.readyAt-=8000'); await sleep(80);
  assert.equal(await js(`cubeTest.sounds.played.at(-1)`), 'inspect'); assert.equal(await js(`document.getElementById('time').textContent`), '7'); await shot('n5-inspection'); await moves(inv(m));
  await until(`cubeTest.series.times.length===1`); assert.ok(await js('!cubeTest.data.solves.at(-1).penalty'));
  m = await scramble(); await js('cubeTest.run.readyAt-=15500'); await sleep(60); assert.equal(await js(`document.getElementById('time').textContent`), '+2'); await moves(inv(m));
  await until(`cubeTest.series.times.length===2`); assert.ok(await js('(()=>{const s=cubeTest.data.solves.at(-1);return s.penalty===2000&&s.time===2000+ +s.raw.match(/\\d+$/)[0]})()'));
  assert.match(await js(`document.querySelector('#history b').textContent`), /^\d\.\d\d\+$/);
  m = await scramble(); await js('cubeTest.run.readyAt-=18000'); await sleep(60); await moves(inv(m)); await until(`cubeTest.series.times.length===3`);
  assert.ok(await js('cubeTest.data.solves.at(-1).dnf&&!!cubeTest.data.solves.at(-1).raw')); assert.ok(await js(`document.getElementById('breakdown').textContent.includes('does not count')`));
  // The penalty can be changed by hand, and the record follows
  await js(`document.querySelector('#history button').click()`); const before = await js(`document.getElementById('pad-best').textContent`);
  await js(`document.querySelector('#details .segment button').click()`); assert.ok(await js('!cubeTest.data.solves.at(-1).dnf')); await js(`cubeTest.data.solves.at(-1).time=10;document.querySelectorAll('#details .segment button')[1].click()`);
  assert.equal(await js('cubeTest.data.solves.at(-1).time'), 2010); await js(`document.querySelectorAll('#details .segment button')[0].click()`); assert.equal(await js(`document.getElementById('pad-best').textContent`), '0.01'); assert.notEqual(before, '0.01');
  await js(`document.querySelectorAll('#details .segment button')[2].click()`); assert.equal(await js(`document.getElementById('pad-best').textContent`), before); await shot('n6-penalty'); await js(`document.getElementById('details').close()`);

  // Stage training: only the stage is timed, records do not change
  let had = await solves(); await js(`cubeTest.setMode('stage')`); assert.equal(await js(`document.getElementById('mode-option').options.length`), 4);
  await js(`{const o=document.getElementById('mode-option');o.value='f2l';o.onchange()}`); await planned(['F', 'R', "R'", 'U', 'R', "U'", "R'", ...SUNE].filter((_, i) => i !== 1 && i !== 2)); await moves(['F', 'U', 'R', "U'", "R'"], 30); await sleep(400); assert.ok(await js('cubeTest.run.stopped')); await moves(SUNE);
  await until(`cubeTest.data.drills.length===1`); const drill = await js('cubeTest.data.drills[0]'); assert.equal(drill.stage, 'f2l'); assert.ok(drill.time > 0 && drill.time < 390, JSON.stringify(drill)); assert.equal(await solves(), had);
  assert.match(await info(), /Best \d.*Attempts 1/); await shot('n7-stage');

  // Trainers: the scramble leads to the case, recognition is timed apart
  await js(`cubeTest.setMode('pll')`); m = await scramble(); assert.equal(await js(`document.getElementById('mode-info').textContent`), ''); await sleep(600); await moves(inv(m)); await until(`cubeTest.data.drills.length===2`);
  const pll = await js('cubeTest.data.drills[1]'); assert.equal(pll.kind, 'pll'); assert.ok(pll.look > 500 && pll.time > pll.look); assert.match(await info(), new RegExp(`PLL ${pll.case}recognised in`)); await shot('n8-pll');
  await js(`cubeTest.setMode('oll')`);
  for (let i = 0; i < 3; i++) { m = await scramble(); await moves(inv(m)); await until(`cubeTest.data.drills.length===${3 + i}`); await until(`cubeTest.phase==='scramble'`); }
  assert.equal(await solves(), had);
  // OLL done in another way: the top is one colour but the cube is not solved. The attempt counts, then the cube has to be solved
  await planned([...SUNE, ...T]); await moves(SUNE); await until(`cubeTest.data.drills.length===6`); assert.equal(await phase(), 'unsolved'); await moves(T); await until(`cubeTest.phase==='scramble'`);
  await js(`document.getElementById('open-stats').click()`); assert.match(await js(`document.getElementById('statistics-body').textContent`), /Series.*Stage training.*OLL trainer: slowest first.*PLL trainer: slowest first/); await js(`document.getElementById('statistics').scrollTop=1e5`); await shot('n9-training'); await js(`document.getElementById('statistics').close()`);

  // Inspection and hidden time in the plain timer: no penalties
  await js(`cubeTest.setMode('timer');for(const q of ['[data-setting=inspection] [value=true]','[data-setting=hideTime]'])document.querySelector(q).click()`);
  had = await solves(); m = await scramble(); await js('cubeTest.run.readyAt-=20000'); await moves(inv(m).slice(0, 4)); await sleep(60); assert.equal(await js(`document.getElementById('time').textContent`), '\u2022\u2022\u2022'); await moves(inv(m).slice(4));
  await until(`cubeTest.data.solves.length===${had + 1}`); assert.ok(await js('(()=>{const s=cubeTest.data.solves.at(-1);return !s.penalty&&!s.dnf&&!s.mode})()'));

  // The small window and the small size
  await js(`cubeTest.setMode('comp')`); w.setSize(940, 640); await shot('n10-small'); await scramble(); await shot('n11-small-ready');
  await js(`document.getElementById('mini').click()`); await until(`document.body.classList.contains('popout')`); await sleep(400);
  for (const [a, b] of [[340, 460], [320, 380]]) { w.setSize(a, b); await sleep(250); await shot(`n12-mini-${a}`); assert.ok(await js(`(()=>{const s=document.getElementById('stage');return s.scrollHeight<=s.clientHeight+1&&document.documentElement.scrollWidth<=innerWidth})()`), `does not fit ${a}`); }
  const saved = JSON.parse(fs.readFileSync(path.join(process.env.SMARTCUBE_DATA, 'gan-cube.json'), 'utf8')); assert.equal(saved.drills.length, 6); assert.equal(saved.settings.mode, 'comp');
  assert.deepEqual(errs, []); console.log('modes OK');
}
const guard = setTimeout(() => { console.log('modes FAIL: timeout'); app.exit(1); }, 170000);
main().then(() => app.exit(0), (e) => { console.log('modes FAIL', e); app.exit(1); }).finally(() => clearTimeout(guard));

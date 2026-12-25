// Run by build.ps1. Replaces Bluetooth with a fake Gen2 cube.
const { app, BrowserWindow, dialog, clipboard } = require('electron');
const fs = require('fs'), path = require('path'), os = require('os'), assert = require('assert/strict');
const out = path.join(__dirname, 'out'); fs.mkdirSync(out, { recursive: true });
process.env.SMARTCUBE_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'smartcube-'));
app.commandLine.appendSwitch('lang', 'en-US'); // the checks expect English on any Windows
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
  const until = async (c, what) => { for (let i = 0; i < 60; i++) { if (await js(c)) return; await sleep(50); } throw new Error('timed out: ' + (what || c)); };
  const moves = async (list, gap) => { for (const m of list) for (const q of m[1] === '2' ? [m[0], m[0]] : [m]) { await js(`mock.move("${q}")`); await sleep(gap); } };
  const inv = (l) => l.map((m) => (m[1] === '2' ? m : m[1] ? m[0] : m + "'")).reverse();
  await until('!!window.cubeTest'); await js(`cubeTest.sounds.gain.disconnect()`); await shot('1-start'); // the test runs silently
  await js('cubeTest.sounds.ready'); assert.equal(await js(`Object.keys(cubeTest.sounds.buffers).length`), 11, 'sounds did not load');
  await js(`cubeTest.sounds.settings.off=[]`); // turn on those that are off by default too
  await js(`(${mock})()`);
  // Without a cube: the connect screen, and the settings are reachable
  assert.ok(await js(`getComputedStyle(document.getElementById('welcome')).display==='flex'&&!document.getElementById('time').offsetParent`)); assert.equal(await js(`document.getElementById('welcome').dataset.kind`), 'never');
  assert.equal(await js(`document.querySelectorAll('#models li').length`), 10);
  await js(`document.getElementById('welcome-connect').click()`);
  await until(`document.getElementById('mac').open`); await shot('2-mac');
  // Device list: the cube is separate, repeats do not duplicate, a late name replaces the nameless entry
  const send = (l) => w.webContents.send('devices', l.map(([id, name]) => ({ id, name })));
  send([['11:11:11:11:11:11', 'Unknown or Unsupported Device (11:11:11:11:11:11)'], ['22:22:22:22:22:22', 'GANi3_TEST']]);
  send([['11:11:11:11:11:11', 'Speaker'], ['22:22:22:22:22:22', 'GANi3_TEST'], ['33:33:33:33:33:33', '']]);
  await sleep(200);
  assert.deepEqual(await js(`['cubes','others'].map((i) => [...document.querySelectorAll('#' + i + ' button span')].map((x) => x.textContent))`), [['GANi3_TEST'], ['Speaker', 'Nameless']]);
  await js(`document.getElementById('mac-input').value='AB:12:34:56:78:9A';document.querySelector('#mac button[value=ok]').click()`);
  await until(`cubeTest.phase==='unsolved'`); assert.equal(await js(`getComputedStyle(document.getElementById('welcome')).display`), 'none'); await sleep(100); await shot('3-unsolved');
  await until(`/83/.test(document.getElementById('battery').textContent)`);
  await moves(["R'", "F'"], 60);
  await until(`cubeTest.phase==='scramble'`);
  for (let n = 0; n < 6; n++) {
    const sc = await js('cubeTest.tracker.moves');
    if (n === 0) { await moves(sc.slice(0, 3), 40); await moves(["L", "D"], 40); if (await js('cubeTest.tracker.undo.length')) await shot('4-undo'); await moves(["D'", "L'"], 40); await moves(sc.slice(3), 40); }
    else await moves(sc, 8);
    await until(`cubeTest.phase==='ready'`);
    if (n === 0) await shot('5-ready');
    const t0 = Date.now(); const sol = inv(sc);
    await moves(sol.slice(0, 12), n ? 15 : 60);
    if (n === 0) { await js('mock.gyro(1,0,0,0)'); await js('mock.gyro(0.966,0,0,0.259)'); await shot('6-run'); }
    await moves(sol.slice(12), n ? 15 : 60);
    await until(`cubeTest.data.solves.length===${n + 1}`); const wall = Date.now() - t0;
    const s = await js('cubeTest.data.solves.at(-1)');
    console.log(s.time, 'ms, by the test clock', wall, s.turns);
    assert.equal(s.turns, 25); assert.ok(Math.abs(s.time - wall) < 400);
    assert.equal(+s.raw.match(/\d+$/)[0], Math.round(s.time)); assert.ok(await js(`document.body.classList.contains('result')&&document.querySelectorAll('#breakdown tr').length>1`));
  }
  await shot('7-solved');
  const played = await js('cubeTest.sounds.played'), uniq = [...new Set(played)]; console.log('sounds', played.filter((x) => x !== 'tick').join(' '));
  for (const id of ['connect', 'ready', 'wrong', 'finish', 'record']) assert.ok(uniq.includes(id), 'did not play ' + id);
  assert.equal(played.filter((x) => x === 'connect').length, 1);
  assert.ok(await js(`document.querySelectorAll('#breakdown .part').length>0&&!document.querySelector('.summary')`));
  await js(`document.getElementById('open-achievements').click()`); assert.ok(await js(`document.querySelectorAll('#achievements .gem').length>150&&document.querySelectorAll('#achievements .gem:not(.locked, .next)').length>3`)); await shot('11-achievements'); await js(`document.getElementById('achievements').close()`);
  assert.ok(await js(`[...document.images].every((i)=>i.complete&&i.naturalWidth)`), 'a picture did not load');
  await js(`document.getElementById('open-settings').click()`); await shot('11-sound');
  await js(`document.getElementById('mute').click()`); assert.deepEqual(await js('[cubeTest.sounds.gain.gain.value, cubeTest.data.sound.muted]'), [0, true]);
  const np = await js('cubeTest.sounds.played.length'); await js(`document.querySelector('#sound-list button').click()`); assert.equal(await js('cubeTest.sounds.played.length'), np);
  await js(`document.getElementById('mute').click();document.querySelector('#sound-list [name=tick]').click()`); assert.deepEqual(await js('cubeTest.data.sound.off'), ['tick']);
  // Settings: each sound has its own volume, options are saved, the file goes out and comes back
  await js(`{const r=document.querySelector('#sound-list [data-id=finish] [type=range]');r.value=40;r.oninput();r.onchange()}`); assert.equal(await js('cubeTest.data.sound.volumes.finish'), .4);
  await js(`document.querySelector('[data-setting=link]').click()`); assert.equal(await js(`getComputedStyle(document.getElementById('link')).visibility`), 'hidden'); await js(`document.querySelector('[data-setting=link]').click()`);
  await js(`document.querySelector('[data-setting=pause] [value="300"]').click()`); assert.equal(await js(`import('./steps.js').then((m) => m.PAUSE_MS)`), 300); await js(`document.querySelector('[data-setting=pause] [value="500"]').click()`);
  {
    const file = path.join(process.env.SMARTCUBE_DATA, 'out.json'), toast = () => js(`document.querySelector('#toast span').textContent`);
    dialog.showSaveDialog = async () => ({ filePath: file }); dialog.showOpenDialog = async () => ({ filePaths: [file] });
    await js(`document.getElementById('export').click()`); await sleep(200); assert.match(await toast(), /Saved: 6 solves/); assert.equal(JSON.parse(fs.readFileSync(file, 'utf8')).solves.length, 6);
    await js(`document.getElementById('import').click()`); await sleep(200); assert.match(await toast(), /Nothing new/);
    const more = JSON.parse(fs.readFileSync(file, 'utf8')); more.solves.push({ ...more.solves[0], date: '2020-01-01T00:00:00.000Z' }); fs.writeFileSync(file, JSON.stringify(more));
    await js(`document.getElementById('import').click()`); await sleep(200); assert.match(await toast(), /Added: 1 solve/); assert.equal(await js('cubeTest.data.solves.length'), 7);
    await js(`document.querySelector('#toast button').click()`); assert.equal(await js('cubeTest.data.solves.length'), 6);
    fs.writeFileSync(file, 'nonsense'); await js(`document.getElementById('import').click()`); await sleep(200); assert.match(await toast(), /no solves/);
    await js(`document.querySelector('[data-setting=method] [value=layers]').click()`); assert.match(await js(`document.getElementById('assign-text').textContent`), /: 6$/);
    await js(`document.getElementById('assign-method').click()`); assert.ok(await js(`document.getElementById('assign').hidden&&cubeTest.data.solves.every((s)=>s.method==='layers')`));
    await js(`document.querySelector('#toast button').click()`); assert.ok(await js(`cubeTest.data.solves.every((s)=>s.method==='cfop')`)); await js(`document.querySelector('[data-setting=method] [value=cfop]').click()`);
  }
  await js(`document.getElementById('close-settings').click()`); assert.equal(await js(`document.querySelector('main').hidden`), false);
  assert.equal(await js(`document.getElementById('time').textContent`), await js(`document.querySelector('#history b').textContent`));
  await js(`document.getElementById('open-stats').click()`); assert.ok(await js(`document.querySelectorAll('#statistics circle.dot').length===6`)); await js(`document.getElementById('statistics').close()`);
  // The last layer solved itself and only a U turn was left: that step has no F2L kind
  assert.deepEqual(await js(`import('./report.js').then((m) => m.algorithmStats([{ raw: "R0 U'100 R'200 U300" }]).map((x) => [x.name, x.n]))`), [['F2L: pair', 1]]);
  { const md = fs.readFileSync(path.join(process.env.SMARTCUBE_DATA, 'solves-analysis.md'), 'utf8'); assert.equal((md.match(/^### \d+ \| /gm) || []).length, 6); assert.equal((md.match(/^raw: /gm) || []).length, 6); }
  await js(`document.querySelector('#history button').click()`); await shot('8-details');
  {
    let card = null; assert.equal(typeof clipboard.write, 'function'); // Electron has already renamed it once
    clipboard.write = async ([item]) => { const png = Buffer.from(await (await item.getType('image/png')).arrayBuffer()); card = { width: png.readUInt32BE(16), height: png.readUInt32BE(20) }; }; // the real clipboard is left alone
    await js(`document.querySelector('#details .share button').click()`); await sleep(300); assert.deepEqual(card, { width: 1200, height: 630 }); assert.equal(await js(`document.querySelector('#details .share button').textContent`), 'Copied');
    const png = path.join(process.env.SMARTCUBE_DATA, 'card.png'); dialog.showSaveDialog = async () => ({ filePath: png });
    await js(`document.querySelectorAll('#details .share button')[1].click()`); await sleep(300); assert.equal(fs.readFileSync(png).toString('latin1', 1, 4), 'PNG');
  }
  await js(`document.querySelector('#details button[value=delete]').click()`); await sleep(200);
  assert.equal(await js('cubeTest.data.solves.length'), 5); const last = await js(`document.querySelector('#toast button').click();cubeTest.data.solves.at(-1).time`); assert.equal(await js('cubeTest.data.solves.length'), 6); // undo
  assert.ok(await js(`document.querySelector('#history b').textContent===(Math.floor(${last}/10+1e-6)/100).toFixed(2)`), 'the solve did not come back to its place');
  await js(`document.querySelector('#history button').click()`); await js(`document.querySelector('#details button[value=delete]').click()`); await sleep(200);
  assert.equal(await js('cubeTest.data.solves.length'), 5);
  const saved = JSON.parse(fs.readFileSync(path.join(process.env.SMARTCUBE_DATA, 'gan-cube.json'), 'utf8'));
  assert.equal(saved.solves.length, 5);
  await sleep(200); assert.equal((fs.readFileSync(path.join(process.env.SMARTCUBE_DATA, 'solves-analysis.md'), 'utf8').match(/^raw: /gm) || []).length, 5);
  await js(`cubeTest.showResult(cubeTest.data.solves[0])`);
  // Indicator: rare probes at rest, none while data flows
  const link = () => js(`[document.getElementById('link').dataset.level, document.getElementById('link-text').textContent]`);
  await sleep(2500);
  let p0 = await js('mock.probes'); await sleep(4000); let n = await js('mock.probes') - p0;
  console.log('probes in 4 s at rest', n, await link()); assert.ok(n >= 1 && n <= 2); assert.equal((await link())[0], '4');
  await js('window.gy=setInterval(()=>mock.gyro(1,0,0,0),50)'); await sleep(1800); p0 = await js('mock.probes'); await sleep(2500);
  assert.equal(await js('mock.probes'), p0); assert.equal((await link())[0], '4');
  await js('clearInterval(gy);gy=setInterval(()=>mock.gyro(1,0,0,0),300)'); await sleep(2000); console.log(await link()); assert.equal((await link())[0], '2'); await shot('10-link-medium');
  await js('clearInterval(gy);mock.mute=true'); await sleep(2100); console.log(await link()); assert.equal((await link())[0], '0');
  await js('mock.mute=false'); await sleep(4500); assert.equal((await link())[0], '4');
  // Lost packets
  const lab = () => js('[cubeTest.phase, cubeTest.tracker && cubeTest.tracker.done, cubeTest.state===cubeTest.SOLVED]');
  await js(`mock.move("F");mock.move("R",true)`); await sleep(1900); await js(`mock.move("R'");mock.move("F'")`); await sleep(100);
  console.log('repeated move', await lab()); assert.equal((await lab())[2], true);
  await js(`mock.move("F",true);mock.move("R",true);for(let i=0;i<7;i++)mock.move("U",true);mock.move("U")`); await sleep(500);
  await js(`mock.move("R'");mock.move("F'")`); await sleep(100);
  console.log('9 moves lost', await lab()); assert.equal((await lab())[2], true);
  // The last move of a solve is lost, but the cube sent its state: the timer must stop
  await js(`mock.move("F");mock.move("F'",true);mock.facelets()`); await sleep(100);
  console.log('move recovered', await lab()); assert.equal((await lab())[2], true);
  // The cube mixed up the order: in the scramble and in the solve. Its memory is fixed later
  {
    const isPair = (a, b) => a && b && !a[1] && !b[1] && a[0] !== b[0] && !['UD', 'DU', 'LR', 'RL', 'FB', 'BF'].includes(a[0] + b[0]);
    await js(`(() => { const m = 'R U F D L B R U F D L B'.split(' '); const t = cubeTest.tracker; t.moves = m; const T = t.constructor; Object.assign(t, new T(m)); })()`);
    const m = await js('cubeTest.tracker.moves'); assert.ok(isPair(m[2], m[3]));
    await moves(m.slice(0, 2), 60); await js(`mock.move("${m[3]}");mock.move("${m[2]}")`); await sleep(60);
    console.log('order in the scramble', await lab()); assert.equal((await lab())[1], 4);
    await moves(m.slice(4), 60); await until(`cubeTest.phase==='ready'`);
    const so = inv(m); await moves(so.slice(0, 5), 60); await js(`mock.move("${so[6]}");mock.move("${so[5]}")`); await sleep(60);
    const had = await js('cubeTest.data.solves.length'); await moves(so.slice(7), 60); await sleep(100);
    assert.equal(await js('cubeTest.data.solves.length'), had + 1); assert.equal(await js('cubeTest.data.solves.at(-1).solution'), so.join(' '));
    assert.equal(await js('mock.cur.cp.join()===mock.solved.cp.join()&&mock.cur.ep.join()===mock.solved.ep.join()'), false);
    await sleep(1400); assert.equal(await js('mock.cur===mock.solved'), true); assert.equal((await lab())[2], true);
    console.log('order in the solve fixed'); await js('cubeTest.data.solves.pop()');
  }
  // Disconnect mid-scramble and mid-solve
  const back = async () => { await js('mock.dev.gatt.disconnect()'); await sleep(50); await until(`document.getElementById('status').dataset.state==='on'`); await sleep(400); };
  const sc = await js('cubeTest.tracker.moves'); await moves(sc.slice(0, 5), 20); assert.equal(await js(`document.body.classList.contains('result')`), false); await back();
  console.log('disconnect in the scramble', await lab()); assert.deepEqual((await lab()).slice(0, 2), ['scramble', 5]);
  await moves(sc.slice(5), 20); await until(`cubeTest.phase==='ready'`);
  const so = inv(sc); await moves(so.slice(0, 8), 20); await back(); assert.equal(await js('cubeTest.phase'), 'run');
  await moves(so.slice(8), 20); await until('cubeTest.data.solves.length===6'); console.log('solve with a disconnect recorded');
  assert.equal(await js('mock.overlaps'), 0, 'commands overlapped before the disconnect');
  await js('mock.dev.gatt.disconnect()'); await until(`document.getElementById('status').dataset.state==='on'`, 'reconnect');
  await until(`cubeTest.phase==='scramble'`);
  // Mini window: the same link, scramble, solve and result, then back
  {
    const mini = () => js(`document.body.classList.contains('popout')`);
    const fits = async (what) => assert.deepEqual(await js(`(() => { const bad = [], box = document.getElementById('stage').getBoundingClientRect();
      for (const e of document.querySelectorAll('#scramble span, #time, .pad, #hint, #mini-note, #breakdown')) { const r = e.getBoundingClientRect(); if (r.width && (r.left < box.left || r.right > box.right + .5 || r.top < box.top || r.bottom > box.bottom + .5)) bad.push(e.id || e.className || e.textContent); }
      if (document.documentElement.scrollWidth > innerWidth) bad.push('width');
      const s = document.getElementById('stage'); if (s.scrollHeight > s.clientHeight + 1) bad.push('height ' + s.scrollHeight + '>' + s.clientHeight);
      const h = [...document.querySelectorAll('header *')].map((e) => e.getBoundingClientRect().right); const w = navigator.windowControlsOverlay?.getTitlebarAreaRect().width || innerWidth; if (Math.max(...h) > w + .5) bad.push('header ' + Math.max(...h) + '>' + w);
      return bad; })()`), [], what);
    const old = w.getBounds(), had = await js('cubeTest.data.solves.length');
    await js(`document.getElementById('mini').click()`); await until(`document.body.classList.contains('popout')`); await sleep(400);
    console.log('mini', w.getBounds()); assert.ok(w.getBounds().width < 400); assert.ok(w.isAlwaysOnTop()); assert.equal(await js(`document.getElementById('status').dataset.state`), 'on');
    for (const [width, height, tag] of [[340, 460, ''], [320, 380, '-min'], [520, 640, '-big']]) {
      w.setSize(width, height); await sleep(200);
      await js('cubeTest.showResult(null)'); const m = await js('cubeTest.tracker.moves');
      await moves(m.slice(0, 7), 20); await shot('m1-scramble' + tag); await fits('scramble' + tag);
      const wrong = 'URFDLB'.split('').filter((x) => x !== m[7][0] && x !== m[6][0]).slice(0, 2);
      await moves(wrong, 60); await sleep(80); await shot('m2-undo' + tag); await fits('mistake' + tag); await moves(inv(wrong), 60);
      await moves(m.slice(7), 20); await until(`cubeTest.phase==='ready'`); await shot('m3-ready' + tag); await fits('ready' + tag);
      const s = inv(m); await moves(s.slice(0, 9), 20); await shot('m4-run' + tag); await fits('solve' + tag);
      await moves(s.slice(9), 20); await until(`cubeTest.phase==='scramble'`); await sleep(900); await shot('m5-result' + tag); await fits('result' + tag);
    }
    assert.equal(await js('cubeTest.data.solves.length'), had + 3);
    await js(`mock.move("R")`); await js(`mock.move("U")`); await js(`mock.move("F")`); await sleep(50);
    w.setSize(340, 460); await js(`mock.answer=false;mock.dev.gatt.connect=async()=>{throw new Error('no')};mock.dev.gatt.disconnect()`); await sleep(300); await shot('m6-lost'); await fits('disconnect');
    w.setBounds({ x: 40, y: 50, width: 360, height: 480 }); await sleep(100);
    w.close(); await sleep(400); assert.equal(await mini(), false); assert.ok(!w.isDestroyed()); assert.equal(w.isAlwaysOnTop(), false); assert.deepEqual(w.getBounds(), old);
    await js(`document.getElementById('mini').click()`); await sleep(400); assert.deepEqual(w.getBounds(), { x: 40, y: 50, width: 360, height: 480 });
    await js(`document.getElementById('mini').click()`); await sleep(400); assert.equal(await mini(), false); console.log('mini window OK');
  }
  w.setSize(940, 640); await shot('9-small');
  assert.ok(await js(`cubeTest.sounds.played.includes('lost')`)); assert.equal(await js('mock.overlaps'), 0, 'commands overlapped');
  await sleep(700); const ld = path.join(process.env.SMARTCUBE_DATA, 'logs'), lt = fs.readFileSync(path.join(ld, fs.readdirSync(ld)[0]), 'utf8').trim().split('\n').map(JSON.parse);
  // Language: every text switches without touching the connection, and the choice is saved
  {
    const texts = () => js(`(() => { const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT), l = []; while (w.nextNode()) if (!w.currentNode.parentElement.closest('[data-lang]')) l.push(w.currentNode.data); document.querySelectorAll('[title]').forEach((e) => l.push(e.title)); return l.join('|'); })()`);
    const phase = await js('cubeTest.phase'), open = async () => { await js(`cubeTest.showResult(cubeTest.data.solves[1]);document.getElementById('open-stats').click()`); };
    for (const [id, bad] of [['ru', null], ['en', /[а-яё]/i]]) {
      await js(`document.querySelector('[data-lang=${id}]').click()`); await open(); const all = await texts(); await shot('l-' + id); await js(`document.getElementById('statistics').close()`);
      if (bad) assert.doesNotMatch(all, bad); else assert.match(all, /Достижения/);
      assert.equal(await js('cubeTest.phase'), phase); assert.equal(JSON.parse(fs.readFileSync(path.join(process.env.SMARTCUBE_DATA, 'gan-cube.json'), 'utf8')).lang, id);
    }
    assert.deepEqual(await js(`import('./i18n.js').then((m) => m.missing())`), []); console.log('language OK');
  }
  const kinds = {}; lt.forEach((l) => { kinds[l[1]] = (kinds[l[1]] || 0) + 1; }); console.log('log', kinds);
  console.log('console:', errs); console.log('ui OK');
}
const guard = setTimeout(() => { console.log('ui FAIL: timeout'); app.exit(1); }, 180000);
main().then(() => app.exit(0), (e) => { console.log('ui FAIL', e); app.exit(1); }).finally(() => clearTimeout(guard));

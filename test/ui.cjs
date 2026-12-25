// Run by build.ps1. Replaces Bluetooth with a fake Gen2 cube.
const { app, BrowserWindow } = require('electron');
const fs = require('fs'), path = require('path'), os = require('os'), assert = require('assert/strict');
const out = path.join(__dirname, 'out'); fs.mkdirSync(out, { recursive: true });
process.env.SMARTCUBE_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'smartcube-'));
app.commandLine.appendSwitch('lang', 'en-US'); // the checks expect English on any Windows
require('../app/main.js');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function mock() {
  const MAC = 'AB:12:34:56:78:9A', key = [1,2,0x42,0x28,0x31,0x91,0x16,7,0x20,5,0x18,0x54,0x42,0x11,0x12,0x53], iv = [0x11,3,0x32,0x28,0x21,1,0x76,0x27,0x20,0x95,0x78,0x14,0x32,0x12,2,0x43];
  MAC.split(':').map((x) => parseInt(x, 16)).reverse().forEach((s, i) => { key[i] = (key[i] + s) % 255; iv[i] = (iv[i] + s) % 255; });
  const cbc = () => new aesjs.ModeOfOperation.cbc(key, iv);
  const enc = (d) => { d = new Uint8Array(d); d.set(cbc().encrypt(d.subarray(0, 16)), 0); d.set(cbc().encrypt(d.subarray(4, 20)), 4); return d; };
  const dec = (d) => { d = new Uint8Array(d); d.set(cbc().decrypt(d.subarray(4, 20)), 4); d.set(cbc().decrypt(d.subarray(0, 16)), 0); return d; };
  const pack = (f) => { const b = Array(160).fill('0'); for (const [at, len, v] of f) [...v.toString(2).padStart(len, '0')].forEach((c, i) => { b[at + i] = c; }); return enc(b.join('').match(/.{8}/g).map((x) => parseInt(x, 2))); };
  const state = new EventTarget(); state.startNotifications = state.stopNotifications = async () => {};
  const emit = (bytes) => { state.value = new DataView(bytes.buffer); state.dispatchEvent(new Event('characteristicvaluechanged')); };
  const id = { cp: [0,1,2,3,4,5,6], co: Array(7).fill(0), ep: [0,1,2,3,4,5,6,7,8,9,10], eo: Array(11).fill(0) };
  const fr = { cp: [0,5,2,1,7,4,6], co: [1,2,0,2,1,1,0], ep: [1,9,2,3,11,8,6,7,4,5,10], eo: [1,1,0,0,0,1,0,0,0,1,0] };
  const M = window.mock = { serial: 7, cur: fr, last: 0, solved: id, answer: true };
  const facelets = () => emit(pack([[0,4,4],[4,8,M.serial], ...M.cur.cp.map((v,i)=>[12+3*i,3,v]), ...M.cur.co.map((v,i)=>[33+2*i,2,v]), ...M.cur.ep.map((v,i)=>[47+4*i,4,v]), ...M.cur.eo.map((v,i)=>[91+i,1,v])]));
  M.facelets = facelets;
  const T = { // turns on the cubie level, Kociemba notation
    U: [[3,0,1,2,4,5,6,7],[],[3,0,1,2,4,5,6,7,8,9,10,11],[]],
    R: [[4,1,2,0,7,5,6,3],[2,0,0,1,1,0,0,2],[8,1,2,3,11,5,6,7,4,9,10,0],[]],
    F: [[1,5,2,3,0,4,6,7],[1,2,0,0,2,1,0,0],[0,9,2,3,4,8,6,7,1,5,10,11],[0,1,0,0,0,1,0,0,1,1,0,0]],
    D: [[0,1,2,3,5,6,7,4],[],[0,1,2,3,5,6,7,4,8,9,10,11],[]],
    L: [[0,2,6,3,4,1,5,7],[0,1,2,0,0,2,1,0],[0,1,10,3,4,5,9,7,8,2,6,11],[]],
    B: [[0,1,3,7,4,5,2,6],[0,0,1,2,0,0,2,1],[0,1,2,11,4,5,6,10,8,9,3,7],[0,0,0,1,0,0,0,1,0,0,1,1]] };
  const total = (a, n) => a.reduce((x, y) => x + y, 0) % n;
  const turn = (c, f) => { const [p, o, q, w] = T[f];
    const cp = [...c.cp, 28 - c.cp.reduce((a, b) => a + b)], co = [...c.co, (3 - total(c.co, 3)) % 3], ep = [...c.ep, 66 - c.ep.reduce((a, b) => a + b)], eo = [...c.eo, total(c.eo, 2)];
    return { cp: p.map((i) => cp[i]).slice(0, 7), co: p.map((i, k) => (co[i] + (o[k] || 0)) % 3).slice(0, 7), ep: q.map((i) => ep[i]).slice(0, 11), eo: q.map((i, k) => (eo[i] + (w[k] || 0)) % 2).slice(0, 11) }; };
  const hist = [];
  M.move = (m, drop) => { for (let k = m[1] === "'" ? 3 : 1; k--;) M.cur = turn(M.cur, m[0]); const t = performance.now(), el = Math.max(1, Math.min(65535, Math.round(t - M.last))); M.last = t; M.serial = (M.serial + 1) & 255; hist.unshift([m, el]); hist.length = Math.min(hist.length, 7); if (!drop) emit(pack([[0,4,2],[4,8,M.serial], ...hist.flatMap(([h, e], i) => [[12+5*i,4,'URFDLB'.indexOf(h[0])],[16+5*i,1,h[1] === "'" ? 1 : 0],[47+16*i,16,e]])])); };
  M.gyro = (w, x, y, z) => { const q = (v) => (v < 0 ? 0x8000 : 0) | Math.round(Math.abs(v) * 0x7fff); emit(pack([[0,4,1],[4,16,q(w)],[20,16,q(x)],[36,16,q(y)],[52,16,q(z)]])); };
  M.session = 0; M.delay = 20; M.probes = 0; M.busy = false; M.overlaps = 0;
  const cmd = { writeValue: async (d) => { if (M.busy) { M.overlaps++; throw new Error('GATT operation already in progress'); } M.busy = true; const me = M.session; await new Promise((r) => setTimeout(r, 8)); if (me !== M.session) throw new Error('GATT Server is disconnected'); M.busy = false; const m = dec(d); if (m[0] === 9) { M.probes++; if (M.mute) return; } setTimeout(() => { if (m[0] === 4 && M.answer) facelets(); if (m[0] === 9) emit(pack([[0,4,9],[8,8,83]])); if (m[0] === 10) M.cur = id; }, M.delay); } };
  const dev = new EventTarget(); dev.name = 'GANi3_TEST'; dev.id = 'x';
  const svc = { uuid: '6e400001-b5a3-f393-e0a9-e50e24dc4179', getCharacteristic: async (u) => (u.startsWith('28be4a4a') ? cmd : state) };
  dev.gatt = { connected: false, connect: async () => { dev.gatt.connected = true; return { getPrimaryServices: async () => [svc] }; }, disconnect: () => { dev.gatt.connected = false; M.busy = false; M.session++; dev.dispatchEvent(new Event('gattserverdisconnected')); } };
  M.dev = dev;
  Object.defineProperty(navigator, 'bluetooth', { value: { requestDevice: async () => dev } });
}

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
  await js('cubeTest.sounds.ready'); assert.equal(await js(`Object.keys(cubeTest.sounds.buffers).length`), 10, 'sounds did not load');
  await js(`cubeTest.sounds.settings.off=[]`); // turn on those that are off by default too
  await js(`(${mock})()`);
  await js(`document.getElementById('connect').click()`);
  await until(`document.getElementById('mac').open`); await shot('2-mac');
  // Device list: the cube is separate, repeats do not duplicate, a late name replaces the nameless entry
  const send = (l) => w.webContents.send('devices', l.map(([id, name]) => ({ id, name })));
  send([['11:11:11:11:11:11', 'Unknown or Unsupported Device (11:11:11:11:11:11)'], ['22:22:22:22:22:22', 'GANi3_TEST']]);
  send([['11:11:11:11:11:11', 'Speaker'], ['22:22:22:22:22:22', 'GANi3_TEST'], ['33:33:33:33:33:33', '']]);
  await sleep(200);
  assert.deepEqual(await js(`['cubes','others'].map((i) => [...document.querySelectorAll('#' + i + ' button span')].map((x) => x.textContent))`), [['GANi3_TEST'], ['Speaker', 'Nameless']]);
  await js(`document.getElementById('mac-input').value='AB:12:34:56:78:9A';document.querySelector('#mac button[value=ok]').click()`);
  await until(`cubeTest.phase==='unsolved'`); await sleep(100); await shot('3-unsolved');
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
  assert.ok(await js(`document.querySelector('#breakdown .summary').textContent.length>20`), 'no insights');
  await js(`document.getElementById('open-settings').click()`); await shot('11-sound');
  await js(`document.getElementById('mute').click()`); assert.deepEqual(await js('[cubeTest.sounds.gain.gain.value, cubeTest.data.sound.muted]'), [0, true]);
  const np = await js('cubeTest.sounds.played.length'); await js(`document.querySelector('#sound-list button').click()`); assert.equal(await js('cubeTest.sounds.played.length'), np);
  await js(`document.getElementById('mute').click();document.querySelector('#sound-list [name=tick]').click()`); assert.deepEqual(await js('cubeTest.data.sound.off'), ['tick']); await js(`document.getElementById('settings').close()`);
  assert.equal(await js(`document.getElementById('time').textContent`), await js(`document.querySelector('#history b').textContent`));
  await js(`document.getElementById('open-stats').click()`); assert.ok(await js(`document.querySelectorAll('#statistics circle.dot').length===6`)); await js(`document.getElementById('statistics').close()`);
  // The last layer solved itself and only a U turn was left: that step has no F2L kind
  assert.deepEqual(await js(`import('./report.js').then((m) => m.algorithmStats([{ raw: "R0 U'100 R'200 U300" }]).map((x) => [x.name, x.n]))`), [['F2L: pair', 1]]);
  { const md = fs.readFileSync(path.join(process.env.SMARTCUBE_DATA, 'solves-analysis.md'), 'utf8'); assert.equal((md.match(/^### \d+ \| /gm) || []).length, 6); assert.equal((md.match(/^raw: /gm) || []).length, 6); }
  await js(`document.querySelector('#history button').click()`); await shot('8-details');
  await js(`document.querySelector('#details button[value=delete]').click()`); await sleep(200);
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

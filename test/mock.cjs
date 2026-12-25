// A fake Gen2 cube instead of Bluetooth. Runs inside the page, turns are made with mock.move("R'")
module.exports = function mock() {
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
};

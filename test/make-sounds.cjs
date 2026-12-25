// Builds app/sounds/*.wav from test/kenney/*.ogg. Run: <app>.exe test/make-sounds.cjs
const { app, BrowserWindow } = require('electron'), fs = require('fs'), os = require('os'), path = require('path');
// sound: loudness (RMS over the loudest 50 ms), then [file, start s, speed = pitch, gain]
const R = {
  ready: [0.15, ['confirmation_001', 0, 1, 1]],
  finish: [0.17, ['confirmation_004', 0, 1, 1]],
  medal: [0.17, ['confirmation_002', 0, 0.75, 1], ['glass_001', 0.3, 0.92, 0.5]],
  record: [0.2, ['confirmation_004', 0, 2 / 3, 0.8], ['confirmation_004', 0.2, 8 / 9, 0.85], ['confirmation_004', 0.4, 1, 0.9], ['confirmation_004', 0.62, 4 / 3, 1], ['confirmation_004', 0.62, 2 / 3, 0.9], ['glass_001', 0.85, 0.92, 0.5], ['glass_001', 1.0, 1.38, 0.4]],
  badge: [0.13, ['glass_001', 0, 0.667, 1], ['glass_001', 0.1, 0.84, 1], ['glass_001', 0.2, 1, 1]],
  connect: [0.12, ['maximize_009', 0, 0.8, 1]],
  lost: [0.17, ['question_004', 0, 1, 1]],
  wrong: [0.17, ['error_004', 0, 1, 1]],
  stage: [0.05, ['select_007', 0, 1, 1]],
  tick: [0.03, ['tick_002', 0, 1, 1]],
};
async function render(recipe, files) {
  const [level, ...parts] = recipe, ctx = new OfflineAudioContext(1, 44100 * 3, 44100);
  for (const [name, at, rate, amp] of parts) {
    const s = ctx.createBufferSource(), g = ctx.createGain();
    s.buffer = await ctx.decodeAudioData(Uint8Array.from(atob(files[name]), (c) => c.charCodeAt(0)).buffer);
    s.playbackRate.value = rate; g.gain.value = amp; s.connect(g).connect(ctx.destination); s.start(at);
  }
  const x = (await ctx.startRendering()).getChannelData(0), N = 2205;
  let loud = 0, peak = 0, last = 0;
  for (let i = 0; i < x.length; i += N / 5) { let e = 0; for (let j = i; j < i + N; j++) e += (x[j] || 0) ** 2; loud = Math.max(loud, Math.sqrt(e / N)); }
  x.forEach((v) => { peak = Math.max(peak, Math.abs(v)); });
  const k = Math.min(level / loud, 0.9 / peak);
  x.forEach((v, i) => { if (Math.abs(v * k) > 0.0008) last = i; });
  const pcm = Array.from(x.subarray(0, last + 1), (v, i) => Math.round(v * k * Math.min(1, (last - i) / 200) * 32767));
  return { pcm, info: `${(pcm.length / 44100).toFixed(2)} s, peak ${(peak * k).toFixed(2)}, loudness ${(loud * k).toFixed(3)}` };
}
app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'smartcube-')));
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false }), src = path.join(__dirname, 'kenney'), files = {};
  await w.loadURL('about:blank');
  for (const f of fs.readdirSync(src)) if (f.endsWith('.ogg')) files[f.slice(0, -4)] = fs.readFileSync(path.join(src, f)).toString('base64');
  for (const [id, recipe] of Object.entries(R)) {
    const { pcm, info } = await w.webContents.executeJavaScript(`(${render})(${JSON.stringify(recipe)}, ${JSON.stringify(files)})`);
    const h = Buffer.alloc(44);
    h.write('RIFF', 0); h.writeUInt32LE(36 + pcm.length * 2, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22);
    h.writeUInt32LE(44100, 24); h.writeUInt32LE(88200, 28); h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(pcm.length * 2, 40);
    fs.writeFileSync(path.join(__dirname, '../app/sounds', `${id}.wav`), Buffer.concat([h, Buffer.from(Int16Array.from(pcm).buffer)]));
    console.log(id.padEnd(8), info);
  }
  app.exit(0);
}).catch((e) => { console.log(e); app.exit(1); });

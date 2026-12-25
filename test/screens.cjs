// Screenshots of the breakdown and statistics on real solves: <app>.exe test/screens.cjs <import-solves.json>
const { app, BrowserWindow } = require('electron'); const fs = require('fs'), path = require('path'), os = require('os');
const D = process.env.SMARTCUBE_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'smartcube-'));
fs.writeFileSync(path.join(D, 'gan-cube.json'), '{"solves":[]}'); fs.copyFileSync(process.argv[2], path.join(D, 'import-solves.json'));
require('../app/main.js'); const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
app.whenReady().then(async () => { await sleep(2500); const w = BrowserWindow.getAllWindows()[0], js = (c) => w.webContents.executeJavaScript(c, true);
  w.webContents.on('console-message', (e) => console.log('console', e.message.slice(0, 300)));
  const shot = async (n) => { await sleep(350); fs.writeFileSync(path.join(__dirname, 'out', n + '.png'), (await w.webContents.capturePage()).toPNG()); };
  try {
    await shot('r0-home'); await js(`cubeTest.showResult(cubeTest.data.solves[1])`); await sleep(500); await shot('r1-result');
    if (process.argv[3]) { await js(`cubeTest.showResult(cubeTest.data.solves[+${process.argv[3]}])`); await sleep(4800); await shot('r7-insights'); }
    await js(`document.querySelector('#history button').click()`); await shot('r2-details'); await js(`document.getElementById('details').close()`);
    await js(`document.getElementById('open-stats').click()`); await shot('r3-stats'); await js(`document.getElementById('statistics').scrollTop=480`); await shot('r4-stats');
    await js(`document.getElementById('statistics').close();for(let i=0;i<30;i++){const s={...cubeTest.data.solves[i%4]};s.time=Math.round(s.time*(.8+Math.random()*.4));cubeTest.data.solves.push(s)}document.getElementById('open-stats').click()`); await shot('r5-many');
    console.log('breakdown of 1000 solves, ms', await js(`(async()=>{const m=await import('./steps.js');const l=cubeTest.data.solves.slice(0,4);const t=performance.now();for(let i=0;i<1000;i++)m.report({...l[i%4]});return Math.round(performance.now()-t)})()`));
    w.setSize(940, 640); await js(`document.getElementById('statistics').close();cubeTest.showResult(cubeTest.data.solves[3])`); await shot('r6-small');
    fs.copyFileSync(path.join(D, 'solves-analysis.md'), path.join(__dirname, 'out', 'solves-analysis.md')); console.log(fs.readdirSync(D).filter((f) => /solves|json/.test(f)));
  } catch (e) { console.log('FAIL', e); } app.exit(0); });

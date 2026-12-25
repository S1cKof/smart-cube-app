// Real Bluetooth check: looks for the cube for 25 seconds, does not connect
const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('fs'), path = require('path'), os = require('os');
process.env.SMARTCUBE_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'smartcube-'));
require('../app/main.js');
app.whenReady().then(() => setTimeout(async () => {
  const w = BrowserWindow.getAllWindows()[0];
  let events = 0, seen = {};
  w.webContents.on('select-bluetooth-device', (_e, l) => { events++; l.forEach((d) => { seen[d.deviceId] = d.deviceName; }); });
  w.webContents.on('console-message', (e) => console.log('console', e.message.slice(0, 200)));
  console.log('available', await w.webContents.executeJavaScript('navigator.bluetooth.getAvailability()'));
  await w.webContents.executeJavaScript(`document.getElementById('connect').click()`, true);
  setTimeout(async () => {
    console.log('events', events, 'seen', Object.keys(seen).length, 'shown', await w.webContents.executeJavaScript(`[document.querySelectorAll('#cubes button').length, document.querySelectorAll('#others button').length, [...document.querySelectorAll('#picker li span')].map(x => x.textContent).join(' | ')]`), 'err:', await w.webContents.executeJavaScript(`document.getElementById('picker-error').textContent`));
    fs.writeFileSync(path.join(__dirname, 'out/scan.png'), (await w.webContents.capturePage()).toPNG());
    app.exit(0);
  }, 25000);
}, 2500));

const { app, BrowserWindow, ipcMain, protocol, net, Menu, screen, shell, dialog, clipboard, ClipboardItem } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');
const { spawn } = require('child_process');
const updater = require('./update.js');
const exchange = require('./data.js');
const pkg = require('./package.json');

const SCAN_MS = 50000; // Chromium stops scanning after 60 s, restart earlier

// Data lives next to the program so that the folder can be moved as a whole
app.setPath('userData', process.env.SMARTCUBE_DATA || path.join(path.dirname(app.getPath('exe')), 'data'));
// Fallback way to learn the MAC address of the cube (watchAdvertisements)
app.commandLine.appendSwitch('enable-experimental-web-platform-features');
protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

let win = null;
let scan = null; // { autoId, choose, timer, pickedId }

const dataFile = () => path.join(app.getPath('userData'), 'gan-cube.json');

function loadData() {
  let raw;
  try { raw = fs.readFileSync(dataFile(), 'utf8'); } catch { return {}; }
  try { return importSolves(JSON.parse(raw)); } catch {
    fs.copyFileSync(dataFile(), dataFile() + '.broken-' + Date.now());
    return {};
  }
}

/** Adds solves from import-solves.json if it lies next to the data */
function importSolves(data) {
  const file = path.join(app.getPath('userData'), 'import-solves.json');
  if (!fs.existsSync(file)) return data;
  let extra;
  try { extra = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return data; }
  fs.copyFileSync(dataFile(), dataFile() + '.before-import');
  const byDate = new Map((data.solves || []).map((s) => [s.date, s]));
  for (const s of extra) byDate.set(s.date, s);
  data.solves = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
  saveData(data);
  fs.renameSync(file, file + '.done');
  return data;
}

function saveData(data) {
  const tmp = dataFile() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(data));
  fs.renameSync(tmp, dataFile());
}

function choose(id) {
  if (!scan || !scan.choose) return false;
  const cb = scan.choose;
  scan.choose = null;
  clearTimeout(scan.timer);
  if (id) scan.pickedId = id;
  cb(id);
  return true;
}

function expireScan() {
  if (scan && !choose('')) scan.timer = setTimeout(expireScan, 3000);
}

function startScan(autoId) {
  if (scan) clearTimeout(scan.timer);
  scan = { autoId, choose: null, pickedId: null, timer: setTimeout(expireScan, SCAN_MS) };
  // requestDevice needs a user gesture, the second argument stands in for it
  win.webContents.executeJavaScript('window.cubeRequest()', true).catch(() => {});
}

// ---------- mini window ----------
// The same window, only small and on top of the others: the cube link lives in it and is not interrupted
const FULL = { width: 940, height: 640 }, MINI = { width: 320, height: 380 };
const BAR = { color: '#04070d', symbolColor: '#f6f3e8' };
const miniFile = () => path.join(app.getPath('userData'), 'mini-window.json');
let full = null; // { bounds, maximized } of the normal window while the small one is on

/** Where to open the small window: its last place if still on screen, otherwise the bottom right corner */
function miniBounds() {
  let b = null;
  try { b = JSON.parse(fs.readFileSync(miniFile(), 'utf8')); } catch {}
  if (b && [b.x, b.y, b.width, b.height].every(Number.isFinite)) {
    const a = screen.getDisplayMatching(b).workArea;
    const width = Math.min(Math.max(b.width, MINI.width), a.width), height = Math.min(Math.max(b.height, MINI.height), a.height);
    return { width, height, x: Math.min(Math.max(b.x, a.x), a.x + a.width - width), y: Math.min(Math.max(b.y, a.y), a.y + a.height - height) };
  }
  const a = screen.getDisplayMatching(win.getBounds()).workArea, width = 340, height = 460;
  return { width, height, x: a.x + a.width - width - 24, y: a.y + a.height - height - 24 };
}

function setMini(on) {
  if (!win || on === !!full) return;
  if (on) {
    full = { bounds: win.getNormalBounds(), maximized: win.isMaximized() };
    const b = miniBounds();
    if (full.maximized) win.unmaximize();
    win.setMinimumSize(MINI.width, MINI.height);
    win.setMaximizable(false);
    win.setBounds(b);
  } else {
    fs.writeFile(miniFile(), JSON.stringify(win.getNormalBounds()), () => {});
    win.setMaximizable(true);
    win.setBounds(full.bounds);
    win.setMinimumSize(FULL.width, FULL.height);
    if (full.maximized) win.maximize();
    full = null;
  }
  win.setAlwaysOnTop(on);
  win.setTitleBarOverlay?.({ ...BAR, height: on ? 37 : 55 });
  win.webContents.send('mini', on);
}
ipcMain.on('mini', (_e, on) => setMini(!!on));

function createWindow() {
  win = new BrowserWindow({
    width: 1320, height: 860, minWidth: FULL.width, minHeight: FULL.height,
    backgroundColor: BAR.color, title: 'Smart Cube',
    titleBarStyle: 'hidden', titleBarOverlay: { ...BAR, height: 55 },
    icon: path.join(__dirname, 'icon.ico'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), backgroundThrottling: false },
  });
  // Decorations stop while nobody sees them. The page itself is never throttled, so it cannot tell
  for (const [event, on] of [['minimize', false], ['hide', false], ['restore', true], ['show', true]]) win.on(event, () => win.webContents.send('shown', on));
  // The close button of the small window brings the normal one back instead of quitting
  win.on('close', (e) => { if (full) { e.preventDefault(); setMini(false); } });
  win.webContents.on('select-bluetooth-device', (event, devices, callback) => {
    event.preventDefault();
    if (!scan) { callback(''); return; }
    scan.choose = callback;
    const list = devices.map((d) => ({ id: d.deviceId, name: d.deviceName }));
    scan.seen = new Set(list.map((d) => d.id));
    win.webContents.send('devices', list);
    if (scan.autoId && list.some((d) => d.id === scan.autoId)) choose(scan.autoId);
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.loadURL('app://cube/index.html');
}

let logFile = null;
function appendLog(text) {
  if (!logFile) {
    const dir = path.join(app.getPath('userData'), 'logs');
    fs.mkdirSync(dir, { recursive: true });
    const old = fs.readdirSync(dir).filter((f) => /^\d{4}-.*\.log$/.test(f)).sort();
    old.slice(0, -19).forEach((f) => fs.rmSync(path.join(dir, f)));
    logFile = path.join(dir, new Date().toISOString().replace(/[:.]/g, '-') + '.log');
  }
  fs.appendFile(logFile, text, () => {});
}
ipcMain.on('log', (_e, text) => appendLog(text));

// By default Windows talks to the cube every 60 ms. The helper asks it to do so more often.
let fast = null;
function stopFastLink() {
  if (fast) fast.kill();
  fast = null;
}
function startFastLink(mac) {
  stopFastLink();
  if (!/^([0-9a-f]{2}:){5}[0-9a-f]{2}$/i.test(mac)) return;
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File',
    path.join(__dirname, 'fast-link.ps1'), '-Mac', mac, '-ParentId', String(process.pid)], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  fast = child;
  const note = (d) => appendLog(JSON.stringify([-1, 'fast-link', String(d).trim()]) + '\n');
  child.stdout.on('data', note);
  child.stderr.on('data', note);
  child.on('error', (e) => note(e.message));
}
ipcMain.on('fast-link', (_e, mac) => (mac ? startFastLink(mac) : stopFastLink()));
app.on('will-quit', stopFastLink);

// ---------- update ----------
let update = null;
async function checkUpdate() {
  if (!pkg.repo || update) return 'known';
  try {
    update = await updater.check({ fetch: (u, o) => net.fetch(u, o), repo: pkg.repo, version: pkg.version, engine: parseInt(process.versions.electron, 10) });
    if (update) win?.webContents.send('update', { version: update.version, manual: update.needsEngine });
    return update ? 'found' : 'latest';
  } catch (e) { appendLog(JSON.stringify([-1, 'update', e.message]) + '\n'); return 'error'; }
}
ipcMain.handle('install-update', () => {
  if (!update) return null;
  if (update.needsEngine) { shell.openExternal(`https://github.com/${pkg.repo}/releases/latest`); return null; }
  try { updater.install(update, __dirname, path.join(app.getPath('userData'), 'previous-version')); } catch (e) {
    appendLog(JSON.stringify([-1, 'update', e.message]) + '\n');
    return e.message;
  }
  app.relaunch();
  app.quit();
  return null;
});

ipcMain.handle('check-update', checkUpdate);

// ---------- data ----------
const FILTERS = [{ name: 'JSON', extensions: ['json'] }];
ipcMain.handle('export', async (_e, solves) => {
  const { filePath } = await dialog.showSaveDialog(win, { defaultPath: `smart-cube-${new Date().toISOString().slice(0, 10)}.json`, filters: FILTERS });
  if (!filePath) return null;
  try { fs.writeFileSync(filePath, exchange.write(solves, pkg.version)); return {}; } catch (e) { return { error: e.message }; }
});
ipcMain.handle('import', async () => {
  const { filePaths } = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: FILTERS });
  if (!filePaths?.[0]) return null;
  try {
    const got = exchange.read(fs.readFileSync(filePaths[0], 'utf8'));
    if (fs.existsSync(dataFile())) fs.copyFileSync(dataFile(), dataFile() + '.before-import');
    return got;
  } catch (e) { return { error: e.message }; }
});
ipcMain.handle('copy-image', async (_e, bytes) => { await clipboard.write([new ClipboardItem({ 'image/png': new Blob([bytes], { type: 'image/png' }) })]); return true; });
ipcMain.handle('save-image', async (_e, bytes, name) => {
  const { filePath } = await dialog.showSaveDialog(win, { defaultPath: path.basename(String(name)), filters: [{ name: 'PNG', extensions: ['png'] }] });
  if (!filePath) return false;
  fs.writeFileSync(filePath, Buffer.from(bytes));
  return true;
});
ipcMain.on('open-folder', () => shell.openPath(app.getPath('userData')));
ipcMain.handle('version', () => pkg.version);

ipcMain.handle('load', loadData);
ipcMain.handle('save', (_e, data) => saveData(data));
ipcMain.handle('save-analysis', (_e, text) => fs.promises.writeFile(path.join(app.getPath('userData'), 'solves-analysis.md'), text, 'utf8'));
ipcMain.handle('picked-id', () => scan && scan.pickedId);
ipcMain.on('scan', (_e, autoId) => startScan(autoId));
ipcMain.on('choose', (_e, id) => {
  if (!scan) return;
  // The device may be left over from the previous scan: wait until it shows up again
  if (id && !scan.seen?.has(id)) scan.autoId = id;
  else choose(id);
});

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.whenReady().then(() => {
    Menu.setApplicationMenu(null);
    protocol.handle('app', (req) => {
      const file = path.normalize(path.join(__dirname, decodeURIComponent(new URL(req.url).pathname)));
      if (!file.startsWith(__dirname + path.sep)) return new Response('', { status: 403 });
      return net.fetch(pathToFileURL(file).toString());
    });
    createWindow();
    setTimeout(checkUpdate, Number(process.env.SMARTCUBE_UPDATE_DELAY) || 8000);
    setInterval(checkUpdate, 6 * 3600e3);
  });
  app.on('window-all-closed', () => app.quit());
}

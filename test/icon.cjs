// Draws the app icon, the sign in the header and the medals: <app>.exe test/icon.cjs
const { app, BrowserWindow } = require('electron');
const fs = require('fs'), path = require('path'), { pathToFileURL } = require('url');
const root = path.join(__dirname, '../app'), img = path.join(root, 'img');
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false, webPreferences: { webSecurity: false } });
  const blank = path.join(app.getPath('temp'), 'smart-cube-blank.html'); fs.writeFileSync(blank, '<p>');
  await w.loadFile(blank);
  const js = (code) => w.webContents.executeJavaScript(`import('${pathToFileURL(path.join(__dirname, 'art.mjs'))}').then((a) => { ${code} })`);
  const cube = async (o) => Buffer.from((await js(`return a.cube(${JSON.stringify(o)}).toDataURL('image/png');`)).split(',')[1], 'base64');
  fs.mkdirSync(img, { recursive: true });
  // Small sizes have fewer and larger stickers
  const sizes = [[16, 2], [24, 2], [32, 2], [48, 3], [64, 3], [128, 3], [256, 3]], pictures = [];
  for (const [size, n] of sizes) pictures.push(await cube({ size, n }));
  const head = Buffer.alloc(6 + 16 * sizes.length); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
  let at = head.length;
  sizes.forEach(([size], i) => { const p = 6 + 16 * i; head[p] = head[p + 1] = size % 256; head.writeUInt16LE(1, p + 4); head.writeUInt16LE(32, p + 6); head.writeUInt32LE(pictures[i].length, p + 8); head.writeUInt32LE(at, p + 12); at += pictures[i].length; });
  fs.writeFileSync(path.join(root, 'icon.ico'), Buffer.concat([head, ...pictures]));
  fs.writeFileSync(path.join(img, 'mark.png'), await cube({ size: 72, n: 3 }));
  for (const place of [1, 2, 3]) fs.writeFileSync(path.join(img, `medal-${place}.svg`), await js(`return a.medal(${place});`));
  app.exit(0);
}).catch((e) => { console.error(e); app.exit(1); });

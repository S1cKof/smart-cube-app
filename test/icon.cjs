// Draws app/icon.ico
const { app, BrowserWindow } = require('electron');
const fs = require('fs'), path = require('path');
app.whenReady().then(async () => {
  const w = new BrowserWindow({ show: false });
  await w.loadURL('data:text/html,<p>');
  const url = await w.webContents.executeJavaScript(`(() => {
    const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
    const face = (o, a, b, cols) => { for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { const p = (u, v) => [o[0]+a[0]*u/3+b[0]*v/3, o[1]+a[1]*u/3+b[1]*v/3], e = .06;
      g.beginPath(); g.moveTo(...p(i+e,j+e)); g.lineTo(...p(i+1-e,j+e)); g.lineTo(...p(i+1-e,j+1-e)); g.lineTo(...p(i+e,j+1-e)); g.closePath(); g.fillStyle = cols; g.strokeStyle = cols; g.lineJoin = 'round'; g.lineWidth = 4; g.fill(); g.stroke(); } };
    g.beginPath(); [[128,8],[236,68],[236,188],[128,248],[20,188],[20,68]].forEach((p,i)=>i?g.lineTo(...p):g.moveTo(...p)); g.closePath(); g.lineJoin='round'; g.lineWidth=14; g.strokeStyle=g.fillStyle='#101114'; g.fill(); g.stroke();
    face([128,8],[108,60],[-108,60],'#f4f5f2'); face([20,68],[108,60],[0,120],'#13a24a'); face([128,128],[108,-60],[0,120],'#d9262e');
    return c.toDataURL('image/png'); })()`);
  const png = Buffer.from(url.split(',')[1], 'base64'), h = Buffer.alloc(22);
  h.writeUInt16LE(1, 2); h.writeUInt16LE(1, 4); h.writeUInt16LE(1, 10); h.writeUInt16LE(32, 12); h.writeUInt32LE(png.length, 14); h.writeUInt32LE(22, 18);
  fs.writeFileSync(path.join(__dirname, '../app/icon.ico'), Buffer.concat([h, png]));
  app.exit(0);
});

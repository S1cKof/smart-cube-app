// Builds the update file: node bundle.cjs <where>. Published by .github/workflows/release.yml
const fs = require('fs'), path = require('path'), zlib = require('zlib');
const app = path.join(__dirname, 'app'), { version, engine } = JSON.parse(fs.readFileSync(path.join(app, 'package.json'), 'utf8'));
const files = {};
for (const f of fs.readdirSync(app, { recursive: true }).map((x) => x.replaceAll('\\', '/')).sort())
  if (fs.statSync(path.join(app, f)).isFile()) files[f] = fs.readFileSync(path.join(app, f)).toString('base64');
const out = path.join(process.argv[2] || '.', require('./app/update.js').ASSET);
fs.writeFileSync(out, zlib.gzipSync(JSON.stringify({ version, engine, files }), { level: 9 }));
console.log(out, version, Object.keys(files).length, 'files', fs.statSync(out).size, 'bytes');

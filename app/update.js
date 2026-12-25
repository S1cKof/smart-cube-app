// Auto-update. Takes only the app code from GitHub (a bit over 1 MB), the engine and the data folder stay as they are.
const fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');

const ASSET = 'smart-cube-app.json.gz';
const API = process.env.SMARTCUBE_UPDATE_API || 'https://api.github.com';
const LIMIT = 30e6;

const newer = (a, b) => { const [x, y] = [a, b].map((v) => v.split('.').map(Number)); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] > y[i]; return false; };

/** Checks the update file and returns its contents: { version, engine, files: { path: base64 } } */
function open(bytes, digest) {
  const sum = 'sha256:' + crypto.createHash('sha256').update(bytes).digest('hex');
  if (sum !== digest) throw new Error('the update file is damaged');
  const pack = JSON.parse(zlib.gunzipSync(bytes, { maxOutputLength: LIMIT }));
  if (!/^\d+\.\d+\.\d+$/.test(pack.version) || !pack.files['main.js'] || !pack.files['package.json']) throw new Error('the update lacks files');
  for (const f of Object.keys(pack.files)) if (!/^[\w.-]+(\/[\w.-]+)*$/.test(f) || f.split('/').includes('..')) throw new Error('bad path: ' + f);
  return pack;
}

/** Is there a newer version on GitHub. Returns an update ready to install, or null */
async function check({ fetch, repo, version, engine }) {
  const get = async (url, headers) => { const r = await fetch(url, { headers, signal: AbortSignal.timeout(60000) }); if (!r.ok) throw new Error(`${r.status} ${url}`); return r; };
  const release = await (await get(`${API}/repos/${repo}/releases/latest`, { accept: 'application/vnd.github+json' })).json();
  const next = String(release.tag_name).replace(/^v/, '');
  if (!/^\d+\.\d+\.\d+$/.test(next) || !newer(next, version)) return null;
  const asset = release.assets.find((a) => a.name === ASSET);
  if (!asset || asset.size > LIMIT) throw new Error('the release has no update file');
  const pack = open(Buffer.from(await (await get(asset.browser_download_url)).arrayBuffer()), asset.digest);
  if (pack.version !== next) throw new Error('the file version does not match the release');
  return { ...pack, needsEngine: pack.engine > engine };
}

/** Writes the new files over the old ones. If anything fails, puts everything back */
function install(pack, dir, backup) {
  fs.rmSync(backup, { recursive: true, force: true });
  fs.cpSync(dir, backup, { recursive: true });
  try {
    for (const [name, text] of Object.entries(pack.files)) {
      const file = path.join(dir, name);
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, Buffer.from(text, 'base64'));
    }
  } catch (e) {
    fs.cpSync(backup, dir, { recursive: true, force: true });
    throw e;
  }
}

module.exports = { check, install, open, newer, ASSET };

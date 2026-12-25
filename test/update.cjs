// Auto-update: node test/update.cjs
const assert = require('assert/strict'), fs = require('fs'), os = require('os'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');
const U = require('../app/update.js');
const make = (o) => { const b = zlib.gzipSync(JSON.stringify({ version: '1.2.0', engine: 45, files: { 'main.js': 'bmV3', 'package.json': 'e30=', 'a/b.txt': 'aGk=' }, ...o })); return [b, 'sha256:' + crypto.createHash('sha256').update(b).digest('hex')]; };
const serve = ([bytes, digest], tag = 'v1.2.0') => async (url) => (url.endsWith('/latest') ? Response.json({ tag_name: tag, assets: [{ name: U.ASSET, size: bytes.length, digest, browser_download_url: 'x://file' }] }) : new Response(bytes));
const ask = (fetch, version = '1.1.0', engine = 45) => U.check({ fetch, repo: 'a/b', version, engine });
(async () => {
  assert.ok(U.newer('1.10.0', '1.9.9')); assert.ok(!U.newer('1.1.0', '1.1.0')); assert.ok(!U.newer('1.0.9', '1.1.0'));
  assert.equal((await ask(serve(make()))).version, '1.2.0');
  assert.equal(await ask(serve(make()), '1.2.0'), null); assert.equal(await ask(serve(make()), '2.0.0'), null);
  assert.equal((await ask(serve(make({ engine: 46 })))).needsEngine, true);
  await assert.rejects(ask(serve([make()[0], 'sha256:00'])), /damaged/);
  await assert.rejects(ask(serve(make({ version: '1.3.0' }))), /does not match/);
  for (const bad of ['../x.js', 'a/../../x', '/etc/x', 'C:\\x', 'a\\..\\b']) await assert.rejects(ask(serve(make({ files: { 'main.js': '', 'package.json': '', [bad]: '' } }))), /bad path|lacks/);
  await assert.rejects(ask(async () => new Response('', { status: 403 })), /403/);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'upd-')), dir = path.join(root, 'app'), old = path.join(root, 'old');
  fs.mkdirSync(dir); fs.writeFileSync(path.join(dir, 'main.js'), 'old');
  U.install(await ask(serve(make())), dir, old);
  assert.equal(fs.readFileSync(path.join(dir, 'main.js'), 'utf8'), 'new'); assert.equal(fs.readFileSync(path.join(dir, 'a/b.txt'), 'utf8'), 'hi'); assert.equal(fs.readFileSync(path.join(old, 'main.js'), 'utf8'), 'old');
  // A failure halfway: the previous files come back
  fs.writeFileSync(path.join(dir, 'main.js'), 'old'); fs.mkdirSync(path.join(dir, 'z'));
  assert.throws(() => U.install({ files: { 'main.js': 'bmV3', z: 'aGk=' } }, dir, old)); assert.equal(fs.readFileSync(path.join(dir, 'main.js'), 'utf8'), 'old');
  fs.rmSync(root, { recursive: true }); console.log('update OK');
})();

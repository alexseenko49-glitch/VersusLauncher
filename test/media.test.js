'use strict';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('../src/core/net');
const S = require('../src/main/shaders');
const mods = require('../src/main/mods');
const { Music, readTags } = require('../src/main/music');
const { Config } = require('../src/main/config');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'versus-media-'));
const frame = (id, body) => { const h = Buffer.alloc(10); h.write(id, 0, 'latin1'); h.writeUInt32BE(body.length, 4); return Buffer.concat([h, body]); };
const id3 = (...f) => { const b = Buffer.concat(f); const h = Buffer.from([73, 68, 51, 3, 0, 0, 0, 0, b.length >> 7 & 127, b.length & 127]); return Buffer.concat([h, b]); };

test('плеер: теги в разных кодировках и обложка', () => {
  const cp1251 = Buffer.from([0, 0xcf, 0xe5, 0xf1, 0xed, 0xff]); // «Песня»
  const utf16 = Buffer.concat([Buffer.from([1, 0xff, 0xfe]), Buffer.from('Группа', 'utf16le')]);
  const pic = Buffer.concat([Buffer.from([0]), Buffer.from('image/png\0'), Buffer.from([3, 0]), Buffer.alloc(200, 7)]);
  const t = readTags(id3(frame('TIT2', cp1251), frame('TPE1', utf16), frame('APIC', pic)));
  assert.equal(t.title, 'Песня');
  assert.equal(t.artist, 'Группа');
  assert.equal(t.cover.ext, '.png');
  assert.equal(t.cover.data.length, 200);
  assert.deepEqual(readTags(Buffer.from('не mp3 совсем')), {});
});

test('плеер: добавление, перемотка частями, удаление только своей копии', async () => {
  const d = tmp();
  const m = new Music(new Config(d), d);
  const src = path.join(d, 'Кино - Группа крови.mp3');
  fs.writeFileSync(src, '0123456789');
  await assert.rejects(m.add([path.join(d, 'x.exe')]), /mp3/);
  assert.equal(await m.add([src]), 1);
  const [t] = m.tracks;
  assert.deepEqual([t.artist, t.title], ['Кино', 'Группа крови']);
  const part = await m.serve(t.file, 'bytes=2-5');
  assert.equal(part.status, 206);
  assert.equal(part.headers.get('content-range'), 'bytes 2-5/10');
  assert.equal(await part.text(), '2345');
  assert.equal(await (await m.serve(t.file)).text(), '0123456789');
  assert.equal((await m.serve(t.file, 'bytes=50-')).status, 416);
  assert.equal((await m.serve('../config.json')).status, 404);
  await m.remove(t.id);
  assert.ok(fs.existsSync(src));
  assert.equal(fs.readdirSync(path.join(d, 'music')).length, 0);
});

test('шейдеры: Iris ставится с точной версией Sodium, включён один шейдер', async () => {
  const d = tmp();
  const x = { version: '1.21.11', loader: 'fabric', optifine: false, dir: d, modsDir: path.join(d, 'm') };
  const id = { iris: 'YL57xq9U', sodium: 'AANobbMI' };
  const file = (n) => { const u = `https://cdn/${n}`; return { primary: true, url: u, filename: n, size: u.length, hashes: { sha1: crypto.createHash('sha1').update(u).digest('hex') } }; };
  net.setFetch(async (u) => {
    u = String(u);
    if (u.startsWith('https://cdn')) return new Response(u);
    const p = /project\/([^/?]+)/.exec(u)[1];
    if (!u.includes('/version?')) return Response.json({ id: p, title: { [id.iris]: 'Iris', [id.sodium]: 'Sodium' }[p] || p, icon_url: null });
    if (p === id.iris) return Response.json([{ id: 'i1', version_type: 'release', dependencies: [{ project_id: id.sodium, version_id: 's-old', dependency_type: 'required' }], files: [file('iris.jar')] }]);
    if (p === id.sodium) return Response.json([{ id: 's-new', version_type: 'release', files: [file('sodium-2.jar')] }, { id: 's-old', version_type: 'release', files: [file('sodium-1.jar')] }]);
    return Response.json([{ id: p, version_type: 'release', files: [file(`${p} v1.0.zip`)] }]);
  });
  try {
    await mods.install(x.modsDir, id.sodium, '1.21.11', 'fabric');
    assert.ok(fs.existsSync(path.join(x.modsDir, 'sodium-2.jar')));
    const r = await S.install(x, 'BSL', true);
    assert.deepEqual(r.added, ['Sodium', 'Iris']);
    assert.ok(fs.existsSync(path.join(x.modsDir, 'sodium-1.jar')) && !fs.existsSync(path.join(x.modsDir, 'sodium-2.jar')));
    assert.deepEqual((await S.install(x, 'Photon', true)).added, []);
    assert.deepEqual((await S.list(x)).map((s) => [s.name, s.enabled]), [['Photon', true], ['BSL', false]]);
    assert.match(fs.readFileSync(path.join(d, 'config/iris.properties'), 'utf8'), /^enableShaders=true\nshaderPack=Photon v1\.0\.zip$/m);
    await S.toggle(x, 'Photon v1.0.zip');
    assert.equal(await S.active(x), null);
    await S.choose(x, 'Мой: шейдер!.zip');
    assert.equal(await S.active(x), 'Мой: шейдер!.zip');
    const of = { ...x, loader: null, optifine: true };
    await S.toggle(of, 'BSL v1.0.zip');
    assert.match(fs.readFileSync(path.join(d, 'optionsshaders.txt'), 'utf8'), /^shaderPack=BSL v1\.0\.zip$/m);
    await assert.rejects(S.install({ ...x, loader: 'forge' }, 'BSL', true), /Fabric или OptiFine/);
  } finally { net.setFetch((...a) => globalThis.fetch(...a)); }
});

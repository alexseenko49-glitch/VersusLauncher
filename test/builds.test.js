'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const AdmZip = require('adm-zip');
const net = require('../src/core/net');
const { Config } = require('../src/main/config');
const { Builds } = require('../src/main/builds');
const { remoteEntry } = require('../src/core/art');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'versus-builds-'));
const setup = () => { const d = tmp(); const c = new Config(d); return { d, c, b: new Builds(c, d) }; };

test('сборка: создание, картинки, изменение', async () => {
  const { d, c, b } = setup();
  await assert.rejects(b.save({ name: ' ', version: '1.21.11', loader: null }), /название/);
  await assert.rejects(b.save({ name: 'x', version: '../..', loader: null }), /версию/);
  const src = path.join(d, 'My Фон.PNG');
  fs.writeFileSync(src, 'img');
  const bg = await b.pick(src);
  const x = await b.save({ name: 'Моя', version: '1.21.11', loader: 'fabric', icon: 'preset:crown', background: bg });
  assert.equal(c.data.buildId, x.id);
  assert.ok(fs.existsSync(b.resolve('build', [x.id, x.background])));
  const y = await b.save({ ...x, name: 'Другая', background: x.background });
  assert.equal(y.background, x.background);
  assert.equal(c.data.builds.length, 1);
  assert.equal((await b.save({ ...y, background: null })).background, null);
  await assert.rejects(b.save({ ...x, logo: '../../secret.png' }), /Картинка/);
  assert.equal(new Config(d).data.builds[0].name, 'Другая');
});

test('сборка: чужие файлы через протокол недоступны', async () => {
  const { d, b } = setup();
  fs.writeFileSync(path.join(d, 'a.exe'), 'x');
  await assert.rejects(b.pick(path.join(d, 'a.exe')), /PNG/);
  assert.equal(b.resolve('build', ['..', 'config.json']), null);
  assert.equal(b.resolve('build', ['id', 'x.json']), null);
  assert.equal(b.resolve('etc', ['a.png']), null);
});

test('сборка: удаление уходит в корзину и не трогает другие', async () => {
  const { c, b } = setup();
  const one = await b.save({ name: 'Раз', version: '1.21.11', loader: null });
  const two = await b.save({ name: 'Два', version: '1.20.4', loader: null });
  const trashed = [];
  await b.remove(two.id, async (p) => trashed.push(p));
  assert.equal(path.basename(trashed[0]), two.id);
  assert.deepEqual(c.data.builds.map((x) => x.id), [one.id]);
  assert.equal(c.data.buildId, one.id);
  await assert.rejects(b.remove('нет', async () => {}), /не найдена/);
});

test('чтение одного файла из архива по частям', async () => {
  const z = new AdmZip();
  z.addFile('a/big.bin', Buffer.alloc(300000, 7));
  z.addFile('logo.png', Buffer.from('логотип'.repeat(50)));
  const data = z.toBuffer();
  let got = 0;
  net.setFetch(async (_u, o) => {
    const [, a, b] = o.headers.Range.match(/(\d+)-(\d+)/).map(Number);
    got += b - a + 1;
    return new Response(data.subarray(a, b + 1), { status: 206 });
  });
  try { assert.equal((await remoteEntry('https://x/a.zip', data.length, 'logo.png')).toString(), 'логотип'.repeat(50)); } finally { net.setFetch((...a) => globalThis.fetch(...a)); }
  assert.ok(got > 0);
});

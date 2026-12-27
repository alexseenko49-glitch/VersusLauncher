'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const zlib = require('zlib');
const AdmZip = require('adm-zip');
const { Library } = require('../src/main/library');
const { Builds } = require('../src/main/builds');
const { Config } = require('../src/main/config');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'versus-lib-'));
const level = (name) => { const b = Buffer.from(name); return zlib.gzipSync(Buffer.concat([Buffer.from([10, 0, 0, 8, 0, 9]), Buffer.from('LevelName'), Buffer.from([0, b.length]), b, Buffer.from([0])])); };

test('миры: копия, восстановление рядом, исходный мир не меняется', async () => {
  const d = tmp();
  const world = path.join(d, 'game/saves/New World');
  fs.mkdirSync(path.join(world, 'region'), { recursive: true });
  fs.writeFileSync(path.join(world, 'level.dat'), level('Мой мир'));
  fs.writeFileSync(path.join(world, 'session.lock'), 'x');
  fs.writeFileSync(path.join(world, 'region/r.0.0.mca'), 'старое');
  const lib = new Library(() => [{ id: 'main', name: '', dir: path.join(d, 'game') }], d);
  await lib.backup('main', 'New World');
  fs.writeFileSync(path.join(world, 'region/r.0.0.mca'), 'новое');
  const [w] = await lib.worlds();
  assert.equal(w.name, 'Мой мир');
  assert.equal(w.copies.length, 1);
  assert.equal(await lib.restore('main', 'New World', w.copies[0]), 'New World (1)');
  assert.equal(fs.readFileSync(path.join(world, 'region/r.0.0.mca'), 'utf8'), 'новое');
  assert.equal(fs.readFileSync(path.join(d, 'game/saves/New World (1)/region/r.0.0.mca'), 'utf8'), 'старое');
  assert.ok(!fs.existsSync(path.join(d, 'game/saves/New World (1)/session.lock')));
  await assert.rejects(lib.backup('main', '../..'), /не найден/);
  await assert.rejects(lib.restore('main', 'New World', '../../game'), /не найден/);
});

test('скриншоты собираются из игры и сборок, чужие файлы недоступны', async () => {
  const d = tmp();
  for (const [s, f] of [['a', '1.png'], ['b', 'мой скрин.png'], ['b', 'x.txt']]) { fs.mkdirSync(path.join(d, s, 'screenshots'), { recursive: true }); fs.writeFileSync(path.join(d, s, 'screenshots', f), 'i'); }
  const lib = new Library(() => [{ id: 'main', name: '', dir: path.join(d, 'a') }, { id: 'b', name: 'Б', dir: path.join(d, 'b') }], d);
  assert.deepEqual((await lib.shots()).map((s) => s.file).sort(), ['1.png', 'мой скрин.png']);
  assert.ok(await lib.shotPath('b', 'мой скрин.png'));
  await assert.rejects(lib.shotPath('b', '../../a/screenshots/1.png'));
  await assert.rejects(lib.shotPath('нет', '1.png'));
});

test('сборкой можно поделиться файлом', async () => {
  const d = tmp();
  const b = new Builds(new Config(d), d);
  const pic = path.join(d, 'bg.png');
  fs.writeFileSync(pic, 'картинка');
  const one = await b.save({ name: 'Моя', caption: 'Привет', version: '1.21.11', loader: 'fabric', icon: 'preset:crown', background: await b.pick(pic) });
  const mods = b.modsDir(one);
  fs.mkdirSync(mods, { recursive: true });
  fs.writeFileSync(path.join(mods, 'sodium.jar'), 'x');
  fs.writeFileSync(path.join(mods, 'own.jar'), 'x');
  fs.writeFileSync(path.join(mods, 'versus-mods.json'), JSON.stringify({ AANobbMI: { file: 'sodium.jar', title: 'Sodium' } }));
  const file = path.join(d, 'x.versus');
  assert.deepEqual(await b.export(one.id, file), ['own']);
  const d2 = tmp();
  const friend = new Builds(new Config(d2), d2);
  const r = await friend.import(file);
  assert.equal(r.build.name, 'Моя');
  assert.equal(r.build.icon, 'preset:crown');
  assert.deepEqual(r.mods, [{ id: 'AANobbMI', name: 'Sodium' }]);
  assert.equal(fs.readFileSync(friend.resolve('build', [r.build.id, r.build.background]), 'utf8'), 'картинка');
  fs.writeFileSync(path.join(d, 'bad.versus'), 'мусор');
  await assert.rejects(friend.import(path.join(d, 'bad.versus')), /не файл сборки/);
  const evil = new AdmZip();
  evil.addFile('build.json', Buffer.from(JSON.stringify({ versus: 1, name: 'x', version: '../..', loader: null })));
  evil.writeZip(path.join(d, 'evil.versus'));
  await assert.rejects(friend.import(path.join(d, 'evil.versus')), /версию/);
});

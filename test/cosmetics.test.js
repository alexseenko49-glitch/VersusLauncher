'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const C = require('../src/core/cosmetics');
const { Config } = require('../src/main/config');

const catalog = JSON.parse(fs.readFileSync(path.join(__dirname, '../mod/common/resources/versus/cosmetics.json'), 'utf8')).items;

test('каждой версии — своя сборка мода', () => {
  const map = { '1.16.4': null, '1.16.5': 'mc1165', '1.17': 'mc1170', '1.19.2': 'mc1170', '1.19.3': 'mc1193', '1.20.6': 'mc1193', 1.21: 'mc1210', '1.21.1': 'mc1210', '1.21.2': 'mc1212', '1.21.8': 'mc1212', '1.21.9': 'mc1219', '1.21.10': 'mc1219', '1.21.11': 'mc12111', '26.1': null, '24w10a': null };
  for (const [v, b] of Object.entries(map)) assert.equal(C.buildFor(v), b, v);
});

test('каталог мода совпадает со списком лаунчера', () => {
  assert.deepEqual(Object.fromEntries(catalog.map((i) => [i.id, i.slot])), C.SLOTS);
  assert.equal(C.SLOTS['chess-knight'], 'pet');
  for (const i of catalog) for (const p of i.parts) {
    assert.ok(p.boxes.length, i.id);
    assert.ok(p.boxes.every((b) => b.length === 9 && b.every(Number.isFinite)), i.id);
    assert.ok(p.ops.every((o) => o.length === 7 && o.every(Number.isFinite)), i.id);
  }
});

test('выбор записывается для мода, а без Fabric мод убирается', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'versus-cos-'));
  await C.writeConfig(d, { enabled: true, items: { back: ['angel-wings'], head: ['mini-chests'], pet: ['chess-knight', 'mini-chests', 'bee'] }, hues: { bee: 120 }, speed: 2 });
  assert.deepEqual(JSON.parse(fs.readFileSync(path.join(d, 'config/versuslauncher-cosmetics.json'))), { enabled: true, items: ['angel-wings', 'chess-knight', 'mini-chests', 'bee'], hues: { bee: 120 }, speed: 2 });
  fs.writeFileSync(path.join(d, C.JAR), 'old');
  assert.equal(await C.sync(d, d, '1.21.11', 'forge', { enabled: true, items: { back: ['angel-wings'] } }), false);
  assert.ok(!fs.existsSync(path.join(d, C.JAR)));
});

test('настройки косметики проверяются', () => {
  const c = new Config(fs.mkdtempSync(path.join(os.tmpdir(), 'versus-cos-')), 'en');
  assert.equal(c.data.lang, 'en');
  const base = { enabled: true, items: {}, hues: {}, speed: 1, outfits: [] };
  c.patch({ cosmetics: { ...base, items: { pet: ['chess-knight', 'mini-chests'] }, hues: { 'chess-knight': 200 }, outfits: [{ name: 'Мой', items: { head: ['crown'] }, hues: {} }] } });
  for (const bad of [{ items: { back: ['crown'] } }, { items: { back: 'angel-wings' } }, { items: { pet: ['bee', 'bee'] } }, { hues: { bee: 500 } }, { speed: 9 }, { outfits: [{ name: '', items: {}, hues: {} }] }]) assert.throws(() => c.patch({ cosmetics: { ...base, ...bad } }));
  assert.throws(() => c.patch({ lang: 'de' }));
});

test('выбор из прошлых версий лаунчера сохраняется', () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'versus-cos-'));
  fs.writeFileSync(path.join(d, 'config.json'), JSON.stringify({ cosmetics: { enabled: false, items: { back: 'angel-wings', pet: null } } }));
  const { cosmetics } = new Config(d).data;
  assert.deepEqual(cosmetics, { enabled: false, items: { back: ['angel-wings'], pet: [] }, hues: {}, speed: 1, outfits: [] });
});

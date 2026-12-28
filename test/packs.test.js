'use strict';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('../src/core/net');
const P = require('../src/main/packs');

const opt = (d) => fs.readFileSync(path.join(d, 'options.txt'), 'utf8');

test('ресурспаки: установка, порядок, выключение, остальные настройки игры целы', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'versus-packs-'));
  fs.writeFileSync(path.join(d, 'options.txt'), 'version:4671\nfov:0.5\nresourcePacks:["vanilla","fabric"]\nincompatibleResourcePacks:[]\nlang:ru_ru\n');
  let v = '1';
  net.setFetch(async (url) => {
    const u = String(url);
    if (u.includes('cdn')) return new Response(u);
    const id = /(AAA|BBB)/.exec(u)?.[1];
    if (u.includes('/version?')) {
      const f = `https://cdn/${id}-${v}.zip`;
      return Response.json([{ version_type: 'release', dependencies: id === 'BBB' ? [{ dependency_type: 'required', project_id: 'ETF' }] : [], files: [{ primary: true, url: f, filename: `${id} ${v}.zip`, size: f.length, hashes: { sha1: crypto.createHash('sha1').update(f).digest('hex') } }] }]);
    }
    return Response.json({ id: id || 'ETF', title: id ? `Пак ${id}` : 'Entity Textures', icon_url: null });
  });
  try {
    await P.install(d, 'AAA', '1.21.11', true);
    assert.deepEqual((await P.install(d, 'BBB', '1.21.11', true)).needs, ['Entity Textures']);
    assert.match(opt(d), /^resourcePacks:\["vanilla","fabric","file\/AAA 1\.zip","file\/BBB 1\.zip"\]$/m);
    assert.match(opt(d), /^version:4671\nfov:0\.5\n/);
    assert.match(opt(d), /^lang:ru_ru$/m);
    assert.deepEqual((await P.list(d)).map((x) => x.name), ['Пак BBB', 'Пак AAA']);
    await P.up(d, 'AAA 1.zip');
    assert.deepEqual((await P.list(d)).map((x) => x.name), ['Пак AAA', 'Пак BBB']);
    v = '2';
    await P.install(d, 'AAA', '1.21.11', true);
    assert.ok(!fs.existsSync(path.join(d, 'resourcepacks/AAA 1.zip')));
    assert.ok(!opt(d).includes('AAA 1'));
    await P.toggle(d, 'BBB 1.zip', '1.21.11');
    assert.equal((await P.list(d)).find((x) => x.name === 'Пак BBB').enabled, false);
    await assert.rejects(P.remove(d, '../options.txt', async () => {}, true));
    const trashed = [];
    await P.remove(d, 'AAA 2.zip', async (p) => { trashed.push(path.basename(p)); fs.renameSync(p, `${p}.old`); }, true);
    assert.deepEqual(trashed, ['AAA 2.zip']);
    assert.match(opt(d), /^resourcePacks:\["vanilla","fabric"\]$/m);
  } finally { net.setFetch((...a) => globalThis.fetch(...a)); }
});

test('ресурспаки: новая папка игры и старые версии', async () => {
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'versus-packs-'));
  const zip = path.join(d, 'My.zip');
  fs.writeFileSync(zip, 'z');
  await P.add(path.join(d, 'new'), [zip], '1.21.11', true);
  assert.match(opt(path.join(d, 'new')), /^resourcePacks:\["file\/My\.zip"\]$/m);
  await P.add(path.join(d, 'old'), [zip], '1.12.2', true);
  assert.match(opt(path.join(d, 'old')), /^resourcePacks:\["My\.zip"\]$/m);
  await P.add(path.join(d, 'busy'), [zip], '1.21.11', false);
  assert.equal((await P.list(path.join(d, 'busy')))[0].enabled, false);
});

test('ресурспаки: в список несовместимых попадают только несовместимые', async () => {
  const AdmZip = require('adm-zip');
  const C = require('../src/core/packs');
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'versus-packs-'));
  fs.mkdirSync(path.join(d, 'resourcepacks'));
  const zip = (file, name, data) => { const z = new AdmZip(); z.addFile(name, Buffer.from(JSON.stringify(data))); z.writeZip(file); };
  zip(path.join(d, 'game.jar'), 'version.json', { pack_version: { resource_major: 75 } });
  zip(path.join(d, 'resourcepacks/new.zip'), 'pack.mcmeta', { pack: { min_format: [70, 0], max_format: 75 } });
  zip(path.join(d, 'resourcepacks/old.zip'), 'pack.mcmeta', { pack: { pack_format: 15 } });
  fs.writeFileSync(path.join(d, 'options.txt'), 'resourcePacks:["vanilla","file/new.zip","file/old.zip","file/нет.zip"]\nincompatibleResourcePacks:["file/new.zip","чужой"]\n');
  await C.syncPacks(d, path.join(d, 'game.jar'), '1.21.11');
  assert.match(opt(d), /^incompatibleResourcePacks:\["file\/old\.zip"\]$/m);
  assert.equal(C.compatible({ pack_format: 15, supported_formats: { min_inclusive: 15, max_inclusive: 40 } }, 34), true);
  assert.equal(C.compatible({ pack_format: 15, supported_formats: [15, 40] }, 13), false);
  assert.equal(await C.gameFormat(path.join(d, 'нет.jar'), '1.12.2'), 3);
});

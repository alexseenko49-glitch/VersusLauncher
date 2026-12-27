'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const G = require('../src/core/game');
const V = require('../src/core/versions');
const L = require('../src/core/loaders');
const mods = require('../src/main/mods');
const { Config } = require('../src/main/config');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'versus-test-'));

test('UUID без лицензии совпадает с тем, что считает сам Minecraft', () => {
  assert.equal(G.offlineUuid('Notch'), 'b50ad385829d3141a2167e7d7539ba7f');
});

test('аргументы JVM делятся с учётом кавычек', () => {
  assert.deepEqual(G.splitArgs('-Xss1M  -Dp="a b" -Dx=1'), ['-Xss1M', '-Dp=a b', '-Dx=1']);
  assert.deepEqual(G.splitArgs(''), []);
});

test('пути maven', () => {
  assert.equal(V.mavenPath('net.fabricmc:fabric-loader:0.15.0'), 'net/fabricmc/fabric-loader/0.15.0/fabric-loader-0.15.0.jar');
  assert.equal(V.mavenPath('de.oceanlabs.mcp:mcp_config:1.0:mappings@txt'), 'de/oceanlabs/mcp/mcp_config/1.0/mcp_config-1.0-mappings.txt');
});

test('правила ОС и возможностей', () => {
  assert.equal(V.allowed([{ action: 'allow' }, { action: 'disallow', os: { name: V.osName } }]), false);
  assert.equal(V.allowed([{ action: 'allow', features: { has_custom_resolution: true } }], { has_custom_resolution: true }), true);
  assert.equal(V.allowed([{ action: 'allow', features: { is_demo_user: true } }]), false);
});

test('имена файлов OptiFine', () => {
  assert.deepEqual(L.parseOptiFine('OptiFine_1.20.4_HD_U_I7.jar'), { mc: '1.20.4', edition: 'HD_U_I7' });
  assert.equal(L.parseOptiFine('preview_OptiFine_1.21.4_HD_U_J3_pre5.jar').mc, '1.21.4');
  assert.equal(L.parseOptiFine('evil.exe'), null);
});

test('моды: переключение, удаление и защита от чужих путей', async () => {
  const d = tmp();
  fs.writeFileSync(path.join(d, 'a.jar'), 'x');
  await mods.toggle(d, 'a.jar');
  assert.deepEqual(await mods.list(d), [{ file: 'a.jar.disabled', name: 'a', enabled: false }]);
  await mods.toggle(d, 'a.jar.disabled');
  assert.equal((await mods.list(d))[0].enabled, true);
  assert.throws(() => mods.remove(d, '../b.jar'));
  await mods.remove(d, 'a.jar');
  assert.equal((await mods.list(d)).length, 0);
});

test('настройки: проверка значений и сохранение', () => {
  const d = tmp();
  const c = new Config(d);
  assert.equal(c.data.version, '1.20.4');
  c.patch({ memory: 6, loader: 'forge' });
  assert.throws(() => c.patch({ javaPath: 'C:/evil.exe' }));
  assert.throws(() => c.patch({ version: '../../x' }));
  assert.throws(() => c.saveProfile({ name: 'x', nick: 'я' }));
  c.saveProfile({ name: 'Второй', nick: 'Steve_1' });
  const again = new Config(d);
  assert.equal(again.data.memory, 6);
  assert.equal(again.profile.nick, 'Steve_1');
  again.removeProfile(again.profile.id);
  assert.throws(() => again.removeProfile('default'));
});

test('повреждённые настройки не теряются', () => {
  const d = tmp();
  fs.writeFileSync(path.join(d, 'config.json'), '{oops');
  assert.equal(new Config(d).data.memory, 4);
  assert.ok(fs.existsSync(path.join(d, 'config.json.broken')));
});

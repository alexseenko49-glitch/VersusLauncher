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
  assert.deepEqual(await mods.list(d), [{ file: 'a.jar.disabled', name: 'a', enabled: false, id: null, icon: null }]);
  await mods.toggle(d, 'a.jar.disabled');
  assert.equal((await mods.list(d))[0].enabled, true);
  await assert.rejects(() => mods.remove(d, '../b.jar'));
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

test('каталог: зависимости не дублируются, обновление заменяет старый файл', async () => {
  const net = require('../src/core/net');
  const crypto = require('crypto');
  const d = tmp();
  const jar = (s) => ({ body: s, sha1: crypto.createHash('sha1').update(s).digest('hex') });
  let apiVersion = '1';
  const projects = { AAA: { title: 'Mod A', deps: ['LIB'] }, BBB: { title: 'Mod B', deps: ['LIB'] }, LIB: { title: 'Lib', deps: [] } };
  net.setFetch(async (url) => {
    const u = String(url);
    const id = u.match(/(AAA|BBB|LIB)/)[1];
    const v = id === 'LIB' ? apiVersion : u.includes('cdn') ? u.match(/-(\d)\.jar/)[1] : apiVersion;
    if (u.includes('cdn')) return new Response(jar(u).body);
    if (u.includes('/version?')) {
      const file = `https://cdn/${id}-${v}.jar`;
      return Response.json([{ version_type: 'release', dependencies: projects[id].deps.map((p) => ({ project_id: p, dependency_type: 'required' })), files: [{ primary: true, url: file, filename: `${id}-${v}.jar`, size: file.length, hashes: { sha1: jar(file).sha1 } }] }]);
    }
    return Response.json({ id, title: projects[id].title, icon_url: null });
  });
  try {
    assert.deepEqual(await mods.install(d, 'AAA', '1.20.4', 'fabric'), ['Lib', 'Mod A']);
    apiVersion = '2';
    assert.deepEqual(await mods.install(d, 'BBB', '1.20.4', 'fabric'), ['Mod B']); // Lib уже стоит
    await mods.toggle(d, 'AAA-1.jar');
    assert.deepEqual(await mods.install(d, 'AAA', '1.20.4', 'fabric'), ['Mod A']);
    assert.deepEqual((await mods.list(d)).map((m) => [m.name, m.file, m.id]), [['Lib', 'LIB-1.jar', 'LIB'], ['Mod A', 'AAA-2.jar', 'AAA'], ['Mod B', 'BBB-2.jar', 'BBB']]);
    await mods.remove(d, 'LIB-1.jar');
    assert.equal((await mods.list(d)).length, 2);
  } finally { net.setFetch((...a) => globalThis.fetch(...a)); }
});

test('«Полный бак»: старый интерфейс возвращается один раз, потом решает игрок', () => {
  const d = tmp();
  fs.writeFileSync(path.join(d, 'config.json'), JSON.stringify({ theme: 'new', memory: 6 }));
  const c = new Config(d);
  assert.equal(c.data.theme, 'classic');
  assert.equal(c.data.memory, 6);
  c.patch({ theme: 'new' });
  assert.equal(new Config(d).data.theme, 'new');
  assert.equal(new Config(tmp()).data.theme, 'classic');
});

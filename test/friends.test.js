'use strict';
const test = require('node:test');
const assert = require('node:assert');
const nodeNet = require('net');
const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('../src/core/net');
const { ping, parseAddress } = require('../src/core/server');
const { Friends } = require('../src/main/friends');
const { Config } = require('../src/main/config');
const G = require('../src/core/game');

test('адреса серверов', () => {
  assert.deepEqual(parseAddress(' Play.Example.com:25566 '), { host: 'play.example.com', port: 25566 });
  assert.equal(parseAddress('localhost').port, null);
  for (const bad of ['', 'a b', 'http://x.ru', 'x.ru:99999', '--server', 'x.ru/evil', '-x']) assert.equal(parseAddress(bad), null, bad);
});

test('опрос сервера понимает ответ, пришедший по кускам', async () => {
  const json = Buffer.from(JSON.stringify({ version: { name: 'Paper 1.21.11' }, players: { online: 2, max: 20, sample: [{ name: 'Steve' }] }, description: { text: '§aПривет', extra: ['!'] } }));
  const vi = (n) => { const o = []; do { let b = n & 127; n >>>= 7; if (n) b |= 128; o.push(b); } while (n); return Buffer.from(o); };
  const body = Buffer.concat([vi(0), vi(json.length), json]);
  const all = Buffer.concat([vi(body.length), body]);
  const srv = nodeNet.createServer((s) => { s.on('error', () => {}); s.once('data', () => { s.write(all.subarray(0, 1)); setTimeout(() => s.write(all.subarray(1, 40)), 20); setTimeout(() => s.write(all.subarray(40)), 40); }); });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const address = `127.0.0.1:${srv.address().port}`;
  const r = await ping(address);
  srv.close();
  assert.deepEqual([r.online, r.max, r.version, r.motd, r.players], [2, 20, 'Paper 1.21.11', 'Привет!', ['Steve']]);
  await assert.rejects(ping(address, 500));
});

test('друзья: добавление, карточка, повтор', async () => {
  net.setFetch(async () => new Response('', { status: 404 }));
  try {
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'versus-fr-'));
    const c = new Config(d);
    const f = new Friends(c);
    const code = Friends.encode({ nick: 'Alex_1', server: 'play.example.com' });
    assert.deepEqual(f.decode(`Привет! Вот мой код: ${code} 🙂`), { nick: 'Alex_1', server: 'play.example.com' });
    await f.save({ ...f.decode(code), note: 'Саша' });
    await assert.rejects(f.save({ nick: 'alex_1' }), /уже есть/);
    await assert.rejects(f.save({ nick: 'плохой' }), /Ник/);
    await assert.rejects(f.save({ nick: 'Bob', server: '--evil' }), /адрес/);
    assert.throws(() => f.decode('VERSUS-мусор'), /не карточка/);
    assert.throws(() => f.decode(Friends.encode({ nick: '<b>', server: '' })), /не карточка/);
    const saved = new Config(d).data.friends;
    assert.equal(saved[0].note, 'Саша');
    f.remove(saved[0].id);
    assert.equal(c.data.friends.length, 0);
  } finally { net.setFetch((...a) => globalThis.fetch(...a)); }
});

test('вход на сервер: старый и новый способ', () => {
  const v = (id) => ({ jarId: id, libraries: [], assetIndex: { id: '1' }, mainClass: 'M', arguments: { game: [], jvm: ['-cp', 'x'] } });
  const o = { account: { name: 'a', uuid: 'b', token: '0' }, memoryMb: 1024, nativesDir: 'n', gameDir: 'g', join: { host: 'x.ru', port: null } };
  assert.deepEqual(G.buildArgs('r', v('1.19.4'), o).slice(-4), ['--server', 'x.ru', '--port', '25565']);
  for (const id of ['1.20', '1.21.11', '26.1']) assert.deepEqual(G.buildArgs('r', v(id), o).slice(-2), ['--quickPlayMultiplayer', 'x.ru'], id);
  assert.deepEqual(G.buildArgs('r', v('1.21.11'), { ...o, join: { host: 'x.ru', port: 1234 } }).slice(-1), ['x.ru:1234']);
});

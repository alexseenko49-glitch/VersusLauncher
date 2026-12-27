'use strict';
const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const os = require('os');
const path = require('path');
const net = require('../src/core/net');

const sha1 = (b) => crypto.createHash('sha1').update(b).digest('hex');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'versus-net-'));

/** Сервер с Range; bad(req, n) может вернуть код ошибки или долю файла, после которой связь рвётся. */
async function server(files, bad = () => null) {
  let n = 0;
  const log = [];
  const srv = http.createServer((q, s) => {
    const b = files[q.url];
    log.push(`${q.url} ${q.headers.range || ''}`);
    if (!b) { s.statusCode = 404; s.end(); return; }
    const trouble = bad(q, n++);
    if (trouble >= 400) { s.statusCode = trouble; s.end(); return; }
    const m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '');
    const from = m ? +m[1] : 0;
    const to = m?.[2] ? +m[2] : b.length - 1;
    s.writeHead(m ? 206 : 200, { 'content-length': to - from + 1 });
    if (trouble) s.write(b.subarray(from, from + Math.floor((to - from) * trouble)), () => setTimeout(() => s.destroy(), 20));
    else s.end(b.subarray(from, to + 1));
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  return { url: `http://127.0.0.1:${srv.address().port}`, log, close: () => { srv.closeAllConnections(); srv.close(); } };
}

test('плохая связь: всё докачивается, прогресс не идёт назад', async () => {
  const files = { '/big': crypto.randomBytes(18e6) };
  for (let i = 0; i < 40; i++) files[`/s${i}`] = crypto.randomBytes(5000 + i);
  const s = await server(files, (_q, n) => (n % 5 === 1 ? 503 : n % 5 === 3 ? 0.5 : null));
  const d = tmp();
  const seen = [];
  try {
    await net.downloadAll(Object.entries(files).map(([k, b]) => ({ url: s.url + k, path: path.join(d, k), sha1: sha1(b), size: b.length })), { onProgress: (p) => seen.push(p.done) });
  } finally { s.close(); }
  for (const [k, b] of Object.entries(files)) assert.equal(sha1(fs.readFileSync(path.join(d, k))), sha1(b), k);
  assert.ok(seen.every((x, i) => !i || x >= seen[i - 1]));
  assert.equal(fs.readdirSync(d).filter((f) => f.includes('.part')).length, 0);
});

test('отмена сохраняет скачанное, следующий запуск продолжает', async () => {
  const body = crypto.randomBytes(20e6);
  const d = tmp();
  const file = { path: path.join(d, 'big'), sha1: sha1(body), size: body.length };
  const stop = new AbortController();
  let s = await server({ '/big': body }, (_q, n) => (n >= 3 ? 503 : null));
  await assert.rejects(net.downloadAll([{ ...file, url: `${s.url}/big` }], { signal: stop.signal, onProgress: (p) => { if (p.done >= 8e6) setTimeout(() => stop.abort(), 600); } }), /Отменено/);
  s.close();
  s = await server({ '/big': body });
  await net.downloadAll([{ ...file, url: `${s.url}/big` }]);
  s.close();
  assert.ok(s.log.length <= 3, `повторно скачано кусков: ${s.log.length}`);
  assert.equal(sha1(fs.readFileSync(file.path)), file.sha1);
});

test('если один способ связи не работает, берётся другой', async () => {
  const s = await server({ '/a': Buffer.from('привет') });
  const d = tmp();
  net.setFetch(async () => { throw new Error('нет сети'); }, (...a) => globalThis.fetch(...a));
  try {
    await net.download(`${s.url}/a`, path.join(d, 'a'));
    assert.equal(fs.readFileSync(path.join(d, 'a'), 'utf8'), 'привет');
    await assert.rejects(net.download(`${s.url}/none`, path.join(d, 'none')), /404/);
  } finally { net.setFetch((...a) => globalThis.fetch(...a)); s.close(); }
});

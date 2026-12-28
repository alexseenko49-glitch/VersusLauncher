'use strict';
// Опрос сервера Minecraft тем же запросом, что и список серверов в самой игре.
const net = require('net');
const dns = require('dns').promises;

/** «play.example.com:25565» → {host, port}; null, если адрес неправильный. */
function parseAddress(s) {
  const m = /^([a-z0-9](?:[a-z0-9.-]*[a-z0-9])?)(?::(\d{1,5}))?$/i.exec(String(s || '').trim());
  if (!m || m[1].length > 253 || (m[2] && (+m[2] < 1 || +m[2] > 65535))) return null;
  return { host: m[1].toLowerCase(), port: m[2] ? +m[2] : null };
}

const varint = (n) => { const out = []; n >>>= 0; do { let b = n & 127; n >>>= 7; if (n) b |= 128; out.push(b); } while (n); return Buffer.from(out); };
function readVarint(buf, at) {
  let n = 0;
  for (let i = 0; i < 5; i++) {
    if (at + i >= buf.length) return null;
    n |= (buf[at + i] & 127) << (7 * i);
    if (!(buf[at + i] & 128)) return [n >>> 0, at + i + 1];
  }
  throw new Error('bad varint');
}
const packet = (...parts) => { const body = Buffer.concat(parts); return Buffer.concat([varint(body.length), body]); };
const plain = (d) => (typeof d === 'string' ? d : [d?.text || '', ...(d?.extra || []).map(plain)].join('')).replace(/§./g, '');

async function ping(address, timeout = 6000) {
  const a = parseAddress(address);
  if (!a) throw new Error('Неправильный адрес сервера.');
  let { host, port } = a;
  if (!port) {
    // Многие серверы прячут настоящий порт в DNS-записи SRV.
    const srv = await dns.resolveSrv(`_minecraft._tcp.${host}`).catch(() => []);
    if (srv[0]) { host = srv[0].name; port = srv[0].port; }
  }
  port ||= 25565;
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const s = net.connect({ host, port });
    let buf = Buffer.alloc(0);
    const end = (err, value) => { clearTimeout(timer); s.destroy(); if (err) reject(err); else resolve(value); };
    const timer = setTimeout(() => end(new Error('timeout')), timeout);
    s.on('connect', () => {
      const name = Buffer.from(a.host);
      const p = Buffer.alloc(2);
      p.writeUInt16BE(port);
      s.write(Buffer.concat([packet(varint(0), varint(765), varint(name.length), name, p, varint(1)), packet(varint(0))]));
    });
    s.on('data', (d) => {
      buf = Buffer.concat([buf, d]);
      if (buf.length > 1 << 20) { end(new Error('too big')); return; }
      try {
        const len = readVarint(buf, 0);
        if (!len || buf.length < len[1] + len[0]) return;
        const id = readVarint(buf, len[1]);
        const size = readVarint(buf, id[1]);
        const r = JSON.parse(buf.toString('utf8', size[1], size[1] + size[0]));
        end(null, {
          online: Number(r.players?.online) || 0, max: Number(r.players?.max) || 0, ping: Date.now() - start,
          version: String(r.version?.name || '').slice(0, 60), motd: plain(r.description).trim().slice(0, 160),
          players: (Array.isArray(r.players?.sample) ? r.players.sample : []).slice(0, 100).map((x) => String(x?.name || '')),
        });
      } catch (e) { end(e); }
    });
    s.on('error', (e) => end(e));
    s.on('close', () => end(new Error('closed')));
  });
}

module.exports = { ping, parseAddress };

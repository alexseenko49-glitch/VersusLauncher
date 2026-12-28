'use strict';
// Плеер: песни копируются в папку лаунчера и живут отдельно от исходных файлов.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { Readable } = require('stream');

const TYPES = { '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.oga': 'audio/ogg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.flac': 'audio/flac', '.opus': 'audio/ogg' };
const IMG = { 'image/png': '.png', 'image/jpeg': '.jpg', 'image/jpg': '.jpg', 'image/webp': '.webp' };
const MAX_TRACKS = 1000;

const syncsafe = (b, i) => (b[i] & 127) << 21 | (b[i + 1] & 127) << 14 | (b[i + 2] & 127) << 7 | (b[i + 3] & 127);

/** Старые mp3 часто подписаны в кодировке Windows-1251, хотя тег обещает Latin-1. */
function text(buf) {
  const enc = buf[0];
  const body = buf.subarray(1);
  let s;
  if (enc === 1 || enc === 2) {
    const be = enc === 2 || (body[0] === 0xfe && body[1] === 0xff);
    s = new TextDecoder(be ? 'utf-16be' : 'utf-16le').decode(body);
  } else if (enc === 3) s = body.toString('utf8');
  else s = new TextDecoder(body.some((c) => c >= 0xc0) ? 'windows-1251' : 'latin1').decode(body);
  return s.replace(/^\uFEFF/, '').split('\0')[0].trim().slice(0, 120);
}

/** Название, исполнитель и обложка из тега ID3v2 (3 и 4). */
function readTags(buf) {
  const out = {};
  if (buf.toString('latin1', 0, 3) !== 'ID3' || buf[3] < 3 || buf[3] > 4) return out;
  const end = Math.min(buf.length, 10 + syncsafe(buf, 6));
  let p = 10;
  if (buf[5] & 0x40) p += buf[3] === 4 ? syncsafe(buf, 10) : buf.readUInt32BE(10) + 4;
  while (p + 10 <= end) {
    const id = buf.toString('latin1', p, p + 4);
    if (!/^[A-Z0-9]{4}$/.test(id)) break;
    const size = buf[3] === 4 ? syncsafe(buf, p + 4) : buf.readUInt32BE(p + 4);
    const f = buf.subarray(p + 10, p + 10 + size);
    if (size <= 0 || p + 10 + size > end) break;
    if (id === 'TIT2') out.title = text(f);
    if (id === 'TPE1') out.artist = text(f);
    if (id === 'APIC' && !out.cover) {
      const m = f.indexOf(0, 1);
      const ext = IMG[f.toString('latin1', 1, m).toLowerCase()];
      const wide = f[0] === 1 || f[0] === 2;
      let q = m + 2;
      while (q < f.length && (f[q] || (wide && f[q + 1]))) q += wide ? 2 : 1;
      const data = f.subarray(q + (wide ? 2 : 1));
      if (ext && data.length > 100) out.cover = { ext, data: Buffer.from(data) };
    }
    p += 10 + size;
  }
  return out;
}

class Music {
  constructor(config, root) {
    this.config = config;
    this.dir = path.join(root, 'music');
  }

  get tracks() { return this.config.data.tracks; }

  async add(paths) {
    await fsp.mkdir(this.dir, { recursive: true });
    let n = 0;
    for (const p of paths) {
      const ext = path.extname(p).toLowerCase();
      if (!TYPES[ext]) continue;
      if (this.tracks.length >= MAX_TRACKS) throw new Error('В плеере уже 1000 песен.');
      const id = crypto.randomUUID();
      const file = `${id}${ext}`;
      await fsp.copyFile(p, path.join(this.dir, file));
      const fh = await fsp.open(p, 'r');
      let tags = {};
      try {
        const head = Buffer.alloc(10);
        await fh.read(head, 0, 10, 0);
        const size = head.toString('latin1', 0, 3) === 'ID3' ? Math.min(syncsafe(head, 6) + 10, 20 << 20) : 0;
        if (size) { const b = Buffer.alloc(size); await fh.read(b, 0, size, 0); tags = readTags(b); }
      } catch { /* без тегов песня всё равно играет */ } finally { await fh.close(); }
      let cover = null;
      if (tags.cover) { cover = `${id}${tags.cover.ext}`; await fsp.writeFile(path.join(this.dir, cover), tags.cover.data); }
      // «Исполнитель - Песня.mp3» — самый частый вид имени, если тегов нет.
      const m = /^(.+?)\s+[-–—]\s+(.+)$/.exec(path.basename(p, path.extname(p)));
      this.config.data.tracks = [...this.tracks, { id, file, cover, title: tags.title || (m ? m[2] : path.basename(p, path.extname(p))).slice(0, 120), artist: tags.artist || (m && !tags.title ? m[1].slice(0, 120) : '') }];
      n++;
    }
    this.config.save();
    if (!n) throw new Error('Подойдут файлы mp3, ogg, wav, m4a и flac.');
    return n;
  }

  /** Удаляем только собственную копию, исходный файл не трогаем. */
  async remove(id) {
    const t = this.tracks.find((x) => x.id === id);
    if (!t) return;
    this.config.data.tracks = this.tracks.filter((x) => x !== t);
    this.config.save();
    for (const f of [t.file, t.cover]) if (f) await fsp.rm(path.join(this.dir, path.basename(f)), { force: true }).catch(() => {});
  }

  /** Отдаёт песню частями: без этого нельзя перематывать. */
  async serve(name, range) {
    const t = this.tracks.find((x) => x.file === name || x.cover === name);
    const none = new Response(null, { status: 404 });
    if (!t) return none;
    const file = path.join(this.dir, name);
    const st = await fsp.stat(file).catch(() => null);
    if (!st) return none;
    const type = TYPES[path.extname(name)] || `image/${path.extname(name).slice(1).replace('jpg', 'jpeg')}`;
    const headers = { 'Content-Type': type, 'Access-Control-Allow-Origin': '*', 'Accept-Ranges': 'bytes' };
    const m = /^bytes=(\d+)-(\d*)$/.exec(range || '');
    const from = m ? +m[1] : 0;
    const to = m?.[2] ? Math.min(+m[2], st.size - 1) : st.size - 1;
    if (from >= st.size || from > to) return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${st.size}` } });
    headers['Content-Length'] = String(to - from + 1);
    if (m) headers['Content-Range'] = `bytes ${from}-${to}/${st.size}`;
    return new Response(Readable.toWeb(fs.createReadStream(file, { start: from, end: to })), { status: m ? 206 : 200, headers });
  }
}

module.exports = { Music, readTags, TYPES };

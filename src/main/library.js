'use strict';
// Галерея и миры: собирает скриншоты и сохранения обычной игры и всех сборок.
const fsp = require('fs').promises;
const path = require('path');
const zlib = require('zlib');
const { promisify } = require('util');

const gunzip = promisify(zlib.gunzip);
const isDir = (p) => fsp.stat(p).then((s) => s.isDirectory(), () => false);
const names = (p) => fsp.readdir(p).catch(() => []);

async function folderSize(dir) {
  let sum = 0;
  for (const e of await fsp.readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) sum += await folderSize(p);
    else if (e.isFile()) sum += (await fsp.stat(p).catch(() => ({ size: 0 }))).size;
  }
  return sum;
}

/** Название мира из level.dat (NBT в gzip): ищем строковый тег LevelName. */
async function levelName(dir) {
  try {
    const nbt = await gunzip(await fsp.readFile(path.join(dir, 'level.dat')));
    const at = nbt.indexOf(Buffer.concat([Buffer.from([8, 0, 9]), Buffer.from('LevelName')]));
    if (at < 0) return null;
    const n = nbt.readUInt16BE(at + 12);
    return nbt.toString('utf8', at + 14, at + 14 + n) || null;
  } catch { return null; }
}

const stamp = () => { const d = new Date(); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}`; };

class Library {
  /** sources() → [{id, name, dir}], id обычной игры — 'main' */
  constructor(sources, root) {
    this.sources = sources;
    this.backups = path.join(root, 'backups');
  }

  source(id) {
    const s = this.sources().find((x) => x.id === id);
    if (!s) throw new Error('Сборка не найдена.');
    return s;
  }

  /** Имя принимаем, только если такой файл действительно лежит в папке: выйти за неё нельзя. */
  async inside(dir, name) {
    if (typeof name !== 'string' || !(await names(dir)).includes(name)) throw new Error('Файл не найден. Обнови список.');
    return path.join(dir, name);
  }

  async shotPath(id, file) { return this.inside(path.join(this.source(id).dir, 'screenshots'), file); }

  async shots() {
    const out = [];
    for (const s of this.sources()) {
      const dir = path.join(s.dir, 'screenshots');
      for (const file of await names(dir)) {
        if (!/\.(png|jpe?g)$/i.test(file)) continue;
        const st = await fsp.stat(path.join(dir, file)).catch(() => null);
        if (st?.isFile()) out.push({ source: s.id, from: s.name, file, time: st.mtimeMs });
      }
    }
    return out.sort((a, b) => b.time - a.time).slice(0, 1000);
  }

  async worlds() {
    const out = [];
    for (const s of this.sources()) {
      const saves = path.join(s.dir, 'saves');
      const copies = path.join(this.backups, s.id);
      const live = [];
      for (const w of await names(saves)) if (await isDir(path.join(saves, w))) live.push(w);
      // Мир могли удалить в игре — его копии всё равно показываем.
      for (const w of new Set([...live, ...await names(copies)])) {
        const exists = live.includes(w);
        const list = (await names(path.join(copies, w))).filter((x) => /^\d{4}-/.test(x) && !x.endsWith('.part')).sort().reverse();
        if (!exists && !list.length) continue;
        const dir = exists ? path.join(saves, w) : path.join(copies, w, list[0]);
        out.push({ source: s.id, from: s.name, world: w, name: await levelName(dir) || w, exists, copies: list, size: await folderSize(dir), time: (await fsp.stat(path.join(dir, 'level.dat')).catch(() => null))?.mtimeMs || 0 });
      }
    }
    return out.sort((a, b) => b.time - a.time);
  }

  async backup(id, world) {
    const from = await this.inside(path.join(this.source(id).dir, 'saves'), world);
    const to = path.join(this.backups, id, world, stamp());
    // Сначала во временную папку: прерванная копия не должна выглядеть готовой.
    await fsp.cp(from, `${to}.part`, { recursive: true, filter: (p) => path.basename(p) !== 'session.lock' });
    await fsp.rename(`${to}.part`, to);
  }

  async backupAll(id) {
    const saves = path.join(this.source(id).dir, 'saves');
    let n = 0;
    for (const w of await names(saves)) if (await isDir(path.join(saves, w))) { await this.backup(id, w); n++; }
    return n;
  }

  /** Копия возвращается отдельным миром рядом: нынешний мир не перезаписываем никогда. */
  async restore(id, world, copy) {
    const root = await this.inside(path.join(this.backups, id), world);
    const from = await this.inside(root, copy);
    const saves = path.join(this.source(id).dir, 'saves');
    const taken = await names(saves);
    let name = world;
    for (let i = 1; taken.includes(name); i++) name = `${world} (${i})`;
    await fsp.mkdir(saves, { recursive: true });
    await fsp.cp(from, path.join(saves, name), { recursive: true });
    return name;
  }
}

module.exports = { Library, levelName };

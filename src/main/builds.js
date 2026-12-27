'use strict';
// Сборки: у каждой своя версия, загрузчик, моды, миры и оформление. Лежат в <папка лаунчера>/builds/<id>.
const fsp = require('fs').promises;
const path = require('path');
const crypto = require('crypto');
const { modSetDir } = require('../core/game');
const AdmZip = require('adm-zip');
const mods = require('./mods');

const IMAGES = ['.png', '.jpg', '.jpeg', '.webp', '.gif'];
const KINDS = ['icon', 'logo', 'background'];
const MAX = 30 * 1024 * 1024;

class Builds {
  constructor(config, root) {
    this.config = config;
    this.dir = path.join(root, 'builds');
    this.picks = path.join(root, 'cache', 'picks');
  }

  get list() { return this.config.data.builds; }

  get(id) {
    const b = this.list.find((x) => x.id === id);
    if (!b) throw new Error('Сборка не найдена.');
    return b;
  }

  folder(id) { return path.join(this.dir, this.get(id).id); }

  modsDir(b) { return modSetDir(this.folder(b.id), b.version, b.loader || 'fabric'); }

  /** Картинку сначала копируем во временную папку: сборка ещё может быть не создана. */
  async pick(file) {
    const ext = path.extname(file).toLowerCase();
    if (!IMAGES.includes(ext)) throw new Error('Подойдёт картинка PNG, JPG, WEBP или GIF.');
    if ((await fsp.stat(file)).size > MAX) throw new Error('Картинка больше 30 МБ. Выбери поменьше.');
    const name = `${crypto.randomUUID()}${ext}`;
    await fsp.mkdir(this.picks, { recursive: true });
    await fsp.copyFile(file, path.join(this.picks, name));
    return `pick:${name}`;
  }

  async save(p) {
    const name = String(p.name || '').trim().slice(0, 32);
    if (!name) throw new Error('Введи название сборки.');
    if (!/^[\w.\- ]{1,64}$/.test(p.version || '') || p.version.includes('..')) throw new Error('Выбери версию Minecraft.');
    if (![null, 'fabric', 'forge'].includes(p.loader)) throw new Error('Неизвестный загрузчик.');
    const old = p.id ? this.get(p.id) : null;
    const b = old ? { ...old } : { id: crypto.randomUUID(), created: Date.now() };
    Object.assign(b, { name, caption: String(p.caption || '').trim().slice(0, 80), version: p.version, loader: p.loader });
    const art = path.join(this.dir, b.id, 'launcher-art');
    for (const kind of KINDS) {
      const v = p[kind] ?? null;
      if (v === null || (kind === 'icon' && /^preset:[a-z-]+$/.test(v))) b[kind] = v;
      else if (/^pick:[\w-]+\.\w+$/.test(v)) {
        const file = `${kind}-${v.slice(5)}`;
        await fsp.mkdir(art, { recursive: true });
        await fsp.copyFile(path.join(this.picks, v.slice(5)), path.join(art, file));
        b[kind] = file;
      } else if (v !== old?.[kind]) throw new Error('Картинка не найдена. Выбери её ещё раз.');
    }
    await fsp.mkdir(path.join(this.dir, b.id), { recursive: true });
    this.config.data.builds = old ? this.list.map((x) => (x.id === b.id ? b : x)) : [...this.list, b];
    this.config.data.buildId = b.id;
    this.config.save();
    return b;
  }

  /** После смены версии ставит те же моды из каталога заново — уже под новую версию. */
  async migrate(id, from) {
    const b = this.get(id);
    const wanted = (await mods.list(modSetDir(this.folder(id), from.version, from.loader || 'fabric'))).filter((m) => m.id);
    return this.installAll(b, wanted);
  }

  async installAll(b, wanted) {
    const missing = [];
    let done = 0;
    if (b.loader) for (const m of wanted) {
      try { await mods.install(this.modsDir(b), m.id, b.version, b.loader); done++; } catch { missing.push(m.name); }
    }
    return { done, missing };
  }

  /** Файл для друзей: оформление и список модов каталога. Сами моды друг скачает с Modrinth, миры не попадают. */
  async export(id, file) {
    const b = this.get(id);
    const list = await mods.list(this.modsDir(b));
    const zip = new AdmZip();
    const info = { versus: 1, name: b.name, caption: b.caption, version: b.version, loader: b.loader, mods: list.filter((m) => m.id && m.enabled).map((m) => ({ id: m.id, name: m.name })) };
    for (const kind of KINDS) {
      if (!b[kind]) continue;
      if (b[kind].startsWith('preset:')) { info[kind] = b[kind]; continue; }
      info[kind] = `${kind}${path.extname(b[kind])}`;
      zip.addFile(info[kind], await fsp.readFile(path.join(this.dir, b.id, 'launcher-art', b[kind])));
    }
    zip.addFile('build.json', Buffer.from(JSON.stringify(info, null, 2)));
    await fsp.writeFile(file, zip.toBuffer());
    return list.filter((m) => !m.id).map((m) => m.name); // свои .jar в файл не входят
  }

  async import(file) {
    const bad = () => new Error('Это не файл сборки VersusLauncher.');
    if ((await fsp.stat(file)).size > MAX * 3) throw bad();
    let zip;
    let info;
    try { zip = new AdmZip(file); info = JSON.parse(zip.readAsText('build.json')); } catch { throw bad(); }
    if (info?.versus !== 1) throw bad();
    const data = { name: info.name, caption: info.caption, version: info.version, loader: info.loader ?? null };
    for (const kind of KINDS) {
      const v = info[kind];
      if (typeof v !== 'string') continue;
      if (v.startsWith('preset:')) { data[kind] = v; continue; }
      const e = zip.getEntry(v);
      const ext = path.extname(v).toLowerCase();
      if (!e || !IMAGES.includes(ext) || e.header.size > MAX) continue;
      const name = `${crypto.randomUUID()}${ext}`;
      await fsp.mkdir(this.picks, { recursive: true });
      await fsp.writeFile(path.join(this.picks, name), e.getData());
      data[kind] = `pick:${name}`;
    }
    const wanted = (Array.isArray(info.mods) ? info.mods : []).slice(0, 500).filter((m) => typeof m?.id === 'string' && /^[\w-]+$/.test(m.id)).map((m) => ({ id: m.id, name: String(m.name || m.id).slice(0, 80) }));
    return { build: await this.save(data), mods: wanted };
  }

  /** Убирает сборку; папку передаём trash() — в корзину, а не удаляем насовсем. */
  async remove(id, trash) {
    const dir = this.folder(id);
    // mods — ссылка на папку внутри сборки: снимаем её, чтобы корзина не пошла по ссылке.
    const link = path.join(dir, 'mods');
    if ((await fsp.lstat(link).catch(() => null))?.isSymbolicLink()) await fsp.unlink(link);
    if (await fsp.stat(dir).catch(() => null)) await trash(dir);
    this.config.data.builds = this.list.filter((x) => x.id !== id);
    if (this.config.data.buildId === id) this.config.data.buildId = this.list[0]?.id || null;
    this.config.save();
  }

  /** versus-file://build/<id>/<файл> и versus-file://pick/<файл> → путь на диске или null. */
  resolve(host, parts) {
    if (parts.some((x) => !/^[\w.-]+$/.test(x) || x.includes('..')) || !IMAGES.includes(path.extname(parts.at(-1) || '').toLowerCase())) return null;
    if (host === 'pick' && parts.length === 1) return path.join(this.picks, parts[0]);
    if (host === 'build' && parts.length === 2) return path.join(this.dir, parts[0], 'launcher-art', parts[1]);
    return null;
  }
}

module.exports = { Builds };

'use strict';
// Фон главного меню и логотип Minecraft: берём у Mojang, в лаунчер они не вшиты.
const fsp = require('fs').promises;
const path = require('path');
const zlib = require('zlib');
const { request, downloadAll, download, isValid } = require('./net');
const V = require('./versions');

const DEFAULT = '1.21.11';
const PANORAMA = 'minecraft/textures/gui/title/background/panorama_';
const LOGO = 'assets/minecraft/textures/gui/title/minecraft.png';
const artDir = (root) => path.join(root, 'cache', 'art');

/** Шесть граней панорамы. У старых версий её нет среди ресурсов — тогда берём из новой. */
async function panorama(root, mc) {
  const dir = path.join(artDir(root), mc);
  const files = [0, 1, 2, 3, 4, 5].map((i) => path.join(dir, `${i}.png`));
  if ((await Promise.all(files.map(V.exists))).every(Boolean)) return mc;
  const v = await V.ensureVanillaJson(root, mc);
  const index = path.join(root, 'assets', 'indexes', `${v.assetIndex.id}.json`);
  if (!(await isValid(index, v.assetIndex))) await download(v.assetIndex.url, index, v.assetIndex);
  const { objects } = await V.readJson(index);
  const list = files.map((p, i) => ({ path: p, ...objects[`${PANORAMA}${i}.png`] }));
  if (list.some((f) => !f.hash)) return mc === DEFAULT ? null : panorama(root, DEFAULT);
  await downloadAll(list.map((f) => ({ path: f.path, sha1: f.hash, size: f.size, url: `https://resources.download.minecraft.net/${f.hash.slice(0, 2)}/${f.hash}` })));
  return mc;
}

/** Читает один файл из zip на сервере, не скачивая архив целиком. */
async function remoteEntry(url, size, name) {
  const range = async (from, to) => {
    const res = await request(url, { headers: { Range: `bytes=${from}-${to}` }, cache: 'no-store' });
    if (res.status !== 206) throw new Error('Сервер не отдаёт файл по частям.');
    return Buffer.from(await res.arrayBuffer());
  };
  const tail = await range(Math.max(0, size - 65557), size - 1);
  const end = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  const dirSize = tail.readUInt32LE(end + 12);
  const dirAt = tail.readUInt32LE(end + 16);
  const dir = await range(dirAt, dirAt + dirSize - 1);
  for (let p = 0; p < dir.length;) {
    const n = dir.readUInt16LE(p + 28);
    if (dir.toString('utf8', p + 46, p + 46 + n) === name) {
      const at = dir.readUInt32LE(p + 42);
      const packed = dir.readUInt32LE(p + 20);
      const head = await range(at, at + 29);
      const from = at + 30 + head.readUInt16LE(26) + head.readUInt16LE(28);
      const data = await range(from, from + packed - 1);
      return dir.readUInt16LE(p + 10) === 8 ? zlib.inflateRawSync(data) : data;
    }
    p += 46 + n + dir.readUInt16LE(p + 30) + dir.readUInt16LE(p + 32);
  }
  throw new Error(`Файл не найден: ${name}`);
}

async function logo(root) {
  const file = path.join(artDir(root), 'logo.png');
  if (!(await V.exists(file))) {
    const { client } = (await V.ensureVanillaJson(root, DEFAULT)).downloads;
    const data = await remoteEntry(client.url, client.size, LOGO);
    await fsp.mkdir(path.dirname(file), { recursive: true });
    await fsp.writeFile(`${file}.tmp`, data);
    await fsp.rename(`${file}.tmp`, file);
  }
  return true;
}

module.exports = { panorama, logo, remoteEntry, artDir };

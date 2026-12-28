'use strict';
// Фон главного меню и логотип Minecraft: берём у Mojang, в лаунчер они не вшиты.
const fsp = require('fs').promises;
const path = require('path');
const { request, downloadAll, download, isValid } = require('./net');
const V = require('./versions');
const { readEntry } = require('./zip');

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
  const data = await readEntry(range, size, name);
  if (!data) throw new Error(`Файл не найден: ${name}`);
  return data;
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

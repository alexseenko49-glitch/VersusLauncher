'use strict';
// Списки ресурспаков в options.txt и проверка совместимости перед запуском.
const fsp = require('fs').promises;
const path = require('path');
const { readFileEntry } = require('./zip');

const readOptions = (dir) => fsp.readFile(path.join(dir, 'options.txt'), 'utf8').catch(() => '');
function readList(text, key) {
  try { const v = JSON.parse(new RegExp(`^${key}:(.*)$`, 'm').exec(text)[1]); return Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []; } catch { return []; }
}
function writeList(text, key, list) {
  const line = `${key}:${JSON.stringify(list)}`;
  const re = new RegExp(`^${key}:.*$`, 'm');
  return re.test(text) ? text.replace(re, () => line) : `${text}${text && !text.endsWith('\n') ? '\n' : ''}${line}\n`;
}
const fileOf = (id) => id.replace(/^file\//, '');
const json = (b) => JSON.parse(b.toString('utf8').replace(/^\uFEFF/, ''));

/** Формат ресурсов игры. До 1.14 в архиве игры его нет — берём из таблицы. */
async function gameFormat(jar, mc) {
  try {
    const v = json(await readFileEntry(jar, 'version.json')).pack_version;
    const n = typeof v === 'number' ? v : v.resource_major ?? v.resource;
    if (Number.isInteger(n)) return n;
  } catch { /* старая версия */ }
  const m = +(/^1\.(\d+)/.exec(mc)?.[1] || 0);
  return m < 9 ? 1 : m < 11 ? 2 : m < 13 ? 3 : m < 15 ? 4 : null;
}

const major = (x) => (Array.isArray(x) ? x[0] : x);
/** Те же правила, что в игре: диапазон форматов понимают только версии с 1.20.2 (формат 18). */
function compatible(pack, format) {
  let [min, max] = [pack.pack_format, pack.pack_format];
  const s = pack.supported_formats;
  if (format >= 65 && pack.min_format != null && pack.max_format != null) [min, max] = [major(pack.min_format), major(pack.max_format)];
  else if (format >= 18 && s != null) [min, max] = typeof s === 'number' ? [s, s] : Array.isArray(s) ? s : [s.min_inclusive, s.max_inclusive];
  return min <= format && format <= max;
}

/**
 * Включённый, но «несовместимый» пак игра молча выключает, если его нет в incompatibleResourcePacks,
 * а совместимый — если он там есть. Поэтому перед запуском приводим второй список в порядок.
 */
async function syncPacks(gameDir, jar, mc) {
  const text = await readOptions(gameDir);
  const on = readList(text, 'resourcePacks');
  const ours = on.filter((id) => id.startsWith('file/') || /\.zip$/i.test(id));
  if (!ours.length) return;
  const format = await gameFormat(jar, mc);
  if (!format) return;
  const bad = [];
  for (const id of ours) {
    const file = path.join(gameDir, 'resourcepacks', fileOf(id));
    try {
      const raw = (await fsp.stat(file)).isDirectory() ? await fsp.readFile(path.join(file, 'pack.mcmeta')) : await readFileEntry(file, 'pack.mcmeta');
      if (!compatible(json(raw).pack, format)) bad.push(id);
    } catch { /* нечитаемый пак игра разберёт сама */ }
  }
  const next = writeList(text, 'incompatibleResourcePacks', [...readList(text, 'incompatibleResourcePacks').filter((id) => on.includes(id) && !ours.includes(id)), ...bad]);
  if (next !== text) await fsp.writeFile(path.join(gameDir, 'options.txt'), next);
}

module.exports = { readOptions, readList, writeList, fileOf, syncPacks, compatible, gameFormat };

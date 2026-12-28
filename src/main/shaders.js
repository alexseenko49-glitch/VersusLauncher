'use strict';
// Шейдеры: файлы в shaderpacks. Включён всегда один; выбор хранит Iris (Fabric) или OptiFine.
const fsp = require('fs').promises;
const path = require('path');
const { download } = require('../core/net');
const M = require('./mods');

const META = 'versus-shaders.json';
const IRIS = 'YL57xq9U';
const folder = (dir) => path.join(dir, 'shaderpacks');
const safeName = (f) => {
  const n = path.basename(String(f));
  if (n !== f || n.startsWith('.')) throw new Error('Недопустимое имя файла.');
  return n;
};

/** x — цель из main.js: {version, loader, optifine, dir, modsDir} */
function engine(x) {
  if (x.loader === 'fabric') return 'iris';
  if (x.optifine) return 'optifine';
  return null;
}
const settings = (x) => (engine(x) === 'optifine' ? path.join(x.dir, 'optionsshaders.txt') : path.join(x.dir, 'config', 'iris.properties'));

const read = (file) => fsp.readFile(file, 'utf8').catch(() => '');
const value = (text, key) => new RegExp(`^${key}=(.*)$`, 'm').exec(text)?.[1].trim();
function put(text, key, v) {
  const re = new RegExp(`^${key}=.*$`, 'm');
  return re.test(text) ? text.replace(re, () => `${key}=${v}`) : `${text}${text && !text.endsWith('\n') ? '\n' : ''}${key}=${v}\n`;
}
// Iris хранит настройки как Java Properties: пробелы можно, а «\», «:» и «=» нужно экранировать.
const escape = (s) => s.replace(/[\\:=#!]/g, '\\$&').replace(/[^\x20-\x7e]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
const unescape = (s) => s.replace(/\\u([0-9a-f]{4})/gi, (_m, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\(.)/g, '$1');

async function active(x) {
  const text = await read(settings(x));
  const v = value(text, 'shaderPack');
  if (engine(x) === 'optifine') return v && !['OFF', '(internal)'].includes(v) ? v : null;
  return v && value(text, 'enableShaders') !== 'false' ? unescape(v) : null;
}

/** file = null — выключить шейдеры. */
async function choose(x, file) {
  const f = settings(x);
  let text = await read(f);
  if (engine(x) === 'optifine') text = put(text, 'shaderPack', file || 'OFF');
  else {
    text = put(text, 'enableShaders', String(!!file));
    if (file) text = put(text, 'shaderPack', escape(file));
  }
  await fsp.mkdir(path.dirname(f), { recursive: true });
  await fsp.writeFile(f, text);
}

async function files(dir) {
  const out = [];
  for (const f of await fsp.readdir(folder(dir)).catch(() => [])) {
    if (/\.zip$/i.test(f)) out.push(f);
    else if (await fsp.stat(path.join(folder(dir), f, 'shaders')).then((s) => s.isDirectory(), () => false)) out.push(f);
  }
  return out;
}

async function list(x) {
  const on = await active(x);
  const meta = Object.fromEntries(Object.entries(await M.readMeta(x.dir, META)).map(([id, m]) => [m.file, { id, ...m }]));
  return (await files(x.dir)).map((f) => ({ file: f, name: meta[f]?.title || f.replace(/\.zip$/i, ''), enabled: f === on, id: meta[f]?.id || null, icon: meta[f]?.icon || null }))
    .sort((a, b) => b.enabled - a.enabled || a.name.localeCompare(b.name));
}

/** Без Iris шейдеры в Fabric не работают: ставим его вместе с подходящей версией Sodium. */
async function ensureEngine(x) {
  const e = engine(x);
  if (!e) throw new Error('Шейдеры работают с Fabric или OptiFine. Включи одно из них.');
  if (e === 'optifine') return [];
  const mods = await M.list(x.modsDir);
  const iris = mods.find((m) => m.id === IRIS || /^iris[-_]/i.test(m.file));
  if (iris?.enabled) return [];
  if (iris) { await M.toggle(x.modsDir, iris.file); return []; }
  try { return await M.install(x.modsDir, IRIS, x.version, 'fabric'); } catch (err) {
    if (/Нет сборки/.test(err.message)) throw new Error(`Для Minecraft ${x.version} нет мода Iris, поэтому шейдеры не заработают. Выбери другую версию.`);
    throw err;
  }
}

async function toggle(x, file) {
  const s = (await list(x)).find((p) => p.file === safeName(file));
  if (!s) throw new Error('Файл не найден. Обнови список.');
  if (!s.enabled) await ensureEngine(x);
  await choose(x, s.enabled ? null : file);
}

async function add(x, paths, canEnable) {
  await fsp.mkdir(folder(x.dir), { recursive: true });
  let last = null;
  for (const p of paths) if (/\.zip$/i.test(p)) { last = path.basename(p); await M.locked(() => fsp.copyFile(p, path.join(folder(x.dir), last))); }
  if (last && canEnable && engine(x)) { await ensureEngine(x); await choose(x, last); }
}

async function remove(x, file, trash) {
  const f = safeName(file);
  if (!(await files(x.dir)).includes(f)) throw new Error('Файл не найден. Обнови список.');
  const on = await active(x);
  await M.locked(() => trash(path.join(folder(x.dir), f)));
  if (on === f) await choose(x, null);
  const meta = await M.readMeta(x.dir, META);
  const id = Object.keys(meta).find((k) => meta[k].file === f);
  if (id) { delete meta[id]; await M.writeMeta(x.dir, meta, META); }
}

async function install(x, id, canEnable) {
  M.checkId(id);
  const engineMods = await ensureEngine(x);
  const q = new URLSearchParams({ game_versions: JSON.stringify([x.version]), loaders: JSON.stringify([engine(x)]) });
  const [versions, project] = await Promise.all([M.api(`/project/${id}/version?${q}`), M.api(`/project/${id}`)]);
  const v = versions.find((y) => y.version_type === 'release') || versions[0];
  if (!v) throw new Error(`Нет версии «${project.title}» для ${x.version}.`);
  const file = v.files.find((f) => f.primary) || v.files[0];
  const name = safeName(file.filename);
  if (!/\.zip$/i.test(name)) throw new Error('Недопустимое имя файла.');
  await fsp.mkdir(folder(x.dir), { recursive: true });
  await M.locked(() => download(file.url, path.join(folder(x.dir), name), { sha1: file.hashes.sha1, size: file.size }));
  const meta = await M.readMeta(x.dir, META);
  const old = meta[project.id]?.file;
  if (old && old !== name) await M.locked(() => fsp.rm(path.join(folder(x.dir), safeName(old)), { force: true }));
  meta[project.id] = { file: name, title: project.title, icon: project.icon_url || null };
  await M.writeMeta(x.dir, meta, META);
  if (canEnable) await choose(x, name);
  return { title: project.title, enabled: canEnable, needs: [], added: engineMods };
}

module.exports = { list, toggle, add, remove, install, folder, engine, active, choose };

'use strict';
// Ресурспаки: файлы в папке resourcepacks и список включённых в options.txt самой игры.
const fsp = require('fs').promises;
const path = require('path');
const { download } = require('../core/net');
const { readOptions, readList, writeList, fileOf } = require('../core/packs');
const M = require('./mods');

const META = 'versus-packs.json';
const safeName = (f) => {
  const n = path.basename(String(f));
  if (n !== f || n.startsWith('.')) throw new Error('Недопустимое имя файла.');
  return n;
};
const folder = (dir) => path.join(dir, 'resourcepacks');
const modern = (mc) => { const m = /^1\.(\d+)/.exec(mc); return !m || +m[1] >= 13; }; // раньше имена писались без «file/»

const idOf = (file, mc) => (modern(mc) ? `file/${file}` : file);

/** Меняет список включённых паков, не трогая остальные настройки игры. Последний в списке — самый верхний. */
async function edit(dir, change) {
  const text = await readOptions(dir);
  const next = change(readList(text, 'resourcePacks'));
  let out = writeList(text, 'resourcePacks', next);
  // Второй список приводит в порядок core/packs.js прямо перед запуском.
  out = writeList(out, 'incompatibleResourcePacks', readList(text, 'incompatibleResourcePacks').filter((x) => next.includes(x)));
  await fsp.mkdir(dir, { recursive: true });
  await fsp.writeFile(path.join(dir, 'options.txt'), out);
}

async function files(dir) {
  const out = [];
  for (const f of await fsp.readdir(folder(dir)).catch(() => [])) {
    if (/\.zip$/i.test(f)) out.push(f);
    else if (await fsp.stat(path.join(folder(dir), f, 'pack.mcmeta')).then(() => true, () => false)) out.push(f);
  }
  return out;
}

/** Включённые идут первыми, сверху вниз — в том же порядке, что и в меню игры. */
async function list(dir) {
  const on = readList(await readOptions(dir), 'resourcePacks').map(fileOf);
  const meta = Object.fromEntries(Object.entries(await M.readMeta(dir, META)).map(([id, m]) => [m.file, { id, ...m }]));
  const place = (f) => (on.includes(f) ? on.length - on.indexOf(f) : Infinity);
  return (await files(dir)).map((f) => ({ file: f, name: meta[f]?.title || f.replace(/\.zip$/i, ''), enabled: on.includes(f), id: meta[f]?.id || null, icon: meta[f]?.icon || null }))
    .sort((a, b) => place(a.file) - place(b.file) || a.name.localeCompare(b.name));
}

const enable = (dir, file, mc) => edit(dir, (l) => [...l.filter((x) => fileOf(x) !== file), idOf(file, mc)]);
const disable = (dir, file) => edit(dir, (l) => l.filter((x) => fileOf(x) !== file));
async function toggle(dir, file, mc) {
  const p = (await list(dir)).find((x) => x.file === safeName(file));
  if (!p) throw new Error('Файл не найден. Обнови список.');
  await (p.enabled ? disable(dir, file) : enable(dir, file, mc));
}
/** Поднимает пак на одно место: верхние перекрывают нижние. */
const up = (dir, file) => edit(dir, (l) => {
  const i = l.findIndex((x) => fileOf(x) === file);
  if (i < 0 || i === l.length - 1) return l;
  const n = [...l];
  [n[i], n[i + 1]] = [n[i + 1], n[i]];
  return n;
});

async function add(dir, paths, mc, canEnable) {
  await fsp.mkdir(folder(dir), { recursive: true });
  for (const p of paths) {
    if (!/\.zip$/i.test(p)) continue;
    const name = path.basename(p);
    await M.locked(() => fsp.copyFile(p, path.join(folder(dir), name)));
    if (canEnable) await enable(dir, name, mc);
  }
}

async function remove(dir, file, trash, canEnable) {
  const f = safeName(file);
  if (!(await files(dir)).includes(f)) throw new Error('Файл не найден. Обнови список.');
  await M.locked(() => trash(path.join(folder(dir), f)));
  if (canEnable) await disable(dir, f);
  const meta = await M.readMeta(dir, META);
  const id = Object.keys(meta).find((k) => meta[k].file === f);
  if (id) { delete meta[id]; await M.writeMeta(dir, meta, META); }
}

/** Ставит пак и сразу включает его. needs — моды, без которых он работает не полностью. */
async function install(dir, id, mc, canEnable) {
  M.checkId(id);
  const q = new URLSearchParams({ game_versions: JSON.stringify([mc]), loaders: JSON.stringify(['minecraft']) });
  const [versions, project] = await Promise.all([M.api(`/project/${id}/version?${q}`), M.api(`/project/${id}`)]);
  const v = versions.find((x) => x.version_type === 'release') || versions[0];
  if (!v) throw new Error(`Нет версии «${project.title}» для ${mc}.`);
  const file = v.files.find((f) => f.primary) || v.files[0];
  const name = safeName(file.filename);
  if (!/\.zip$/i.test(name)) throw new Error('Недопустимое имя файла.');
  await fsp.mkdir(folder(dir), { recursive: true });
  await M.locked(() => download(file.url, path.join(folder(dir), name), { sha1: file.hashes.sha1, size: file.size }));
  const meta = await M.readMeta(dir, META);
  const old = meta[project.id]?.file;
  if (old && old !== name) {
    if (canEnable) await disable(dir, old);
    await M.locked(() => fsp.rm(path.join(folder(dir), safeName(old)), { force: true }));
  }
  meta[project.id] = { file: name, title: project.title, icon: project.icon_url || null };
  await M.writeMeta(dir, meta, META);
  if (canEnable) await enable(dir, name, mc);
  const need = (v.dependencies || []).filter((d) => d.dependency_type === 'required' && d.project_id).slice(0, 10);
  const needs = await Promise.all(need.map((d) => M.api(`/project/${M.checkId(d.project_id)}`).then((p) => p.title, () => null)));
  return { title: project.title, enabled: canEnable, needs: needs.filter(Boolean) };
}

module.exports = { list, toggle, up, add, remove, install, folder };

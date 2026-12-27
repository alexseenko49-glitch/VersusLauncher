'use strict';
// Моды: свой набор на каждую связку «версия + загрузчик», поиск и установка с Modrinth.
const fsp = require('fs').promises;
const path = require('path');
const { getJson, download } = require('../core/net');
const { JAR: COSMETICS_JAR } = require('../core/cosmetics');

const API = 'https://api.modrinth.com/v2';
const headers = { 'User-Agent': 'VersusLauncher/1.3.0' };
const api = (p) => getJson(`${API}${p}`, { headers });

const safeName = (f) => {
  const n = path.basename(String(f));
  if (n !== f || !/\.jar(\.disabled)?$/i.test(n)) throw new Error('Недопустимое имя файла.');
  return n;
};

async function list(dir) {
  const files = await fsp.readdir(dir).catch(() => []);
  return files.filter((f) => /\.jar(\.disabled)?$/i.test(f) && f !== COSMETICS_JAR).sort((a, b) => a.localeCompare(b))
    .map((f) => ({ file: f, name: f.replace(/\.jar(\.disabled)?$/i, ''), enabled: !/\.disabled$/i.test(f) }));
}

async function add(dir, paths) {
  await fsp.mkdir(dir, { recursive: true });
  for (const p of paths) if (/\.jar$/i.test(p)) await fsp.copyFile(p, path.join(dir, path.basename(p)));
}

async function toggle(dir, file) {
  const f = safeName(file);
  const to = /\.disabled$/i.test(f) ? f.replace(/\.disabled$/i, '') : `${f}.disabled`;
  await fsp.rename(path.join(dir, f), path.join(dir, to));
}

const remove = (dir, file) => fsp.rm(path.join(dir, safeName(file)));

async function search(query, mc, loader, offset = 0) {
  const facets = [['project_type:mod'], [`versions:${mc}`], [`categories:${loader}`]];
  const q = new URLSearchParams({ query: String(query).slice(0, 100), limit: '20', offset: String(offset | 0), facets: JSON.stringify(facets) });
  const r = await api(`/search?${q}`);
  return {
    total: r.total_hits,
    hits: r.hits.map((h) => ({ id: h.project_id, title: h.title, text: h.description, icon: h.icon_url, author: h.author, downloads: h.downloads })),
  };
}

/** Ставит мод и все обязательные зависимости. Возвращает имена файлов. */
async function install(dir, id, mc, loader, seen = new Set()) {
  if (seen.has(id)) return [];
  seen.add(id);
  if (!/^[\w-]+$/.test(id)) throw new Error('Недопустимый мод.');
  const q = new URLSearchParams({ loaders: JSON.stringify([loader]), game_versions: JSON.stringify([mc]) });
  const versions = await api(`/project/${id}/version?${q}`);
  const v = versions.find((x) => x.version_type === 'release') || versions[0];
  if (!v) throw new Error(`Нет сборки для ${mc} (${loader}).`);
  const file = v.files.find((f) => f.primary) || v.files[0];
  const done = [];
  for (const d of v.dependencies || []) {
    if (d.dependency_type === 'required' && d.project_id) done.push(...await install(dir, d.project_id, mc, loader, seen));
  }
  const name = safeName(file.filename);
  await download(file.url, path.join(dir, name), { sha1: file.hashes.sha1, size: file.size });
  return [...done, name];
}

module.exports = { list, add, toggle, remove, search, install };

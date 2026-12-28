'use strict';
// Моды: свой набор на каждую связку «версия + загрузчик», каталог и установка с Modrinth.
const fsp = require('fs').promises;
const path = require('path');
const { getJson, download } = require('../core/net');
const { JAR: COSMETICS_JAR } = require('../core/cosmetics');

const API = 'https://api.modrinth.com/v2';
const headers = { 'User-Agent': 'VersusLauncher/1.8.0' };
const api = (p) => getJson(`${API}${p}`, { headers });
const META = 'versus-mods.json'; // какой файл к какому моду каталога относится
const SORTS = ['relevance', 'downloads', 'follows', 'newest', 'updated'];
const CATEGORIES = ['optimization', 'adventure', 'decoration', 'equipment', 'food', 'game-mechanics', 'library', 'magic', 'mobs', 'storage', 'technology', 'transportation', 'utility', 'worldgen'];

const PACK_CATEGORIES = ['vanilla-like', 'realistic', 'simplistic', 'themed', 'tweaks', 'decoration', 'combat', 'cursed', 'utility', 'gui', 'blocks', 'items', 'entities', 'environment', 'audio', 'fonts', '16x', '32x', '64x', '128x', '256x', '512x+'];

const SHADER_CATEGORIES = ['vanilla-like', 'semi-realistic', 'realistic', 'fantasy', 'cartoon', 'potato', 'low', 'medium', 'high', 'screenshot', 'shadows', 'reflections', 'atmosphere', 'bloom', 'colored-lighting', 'foliage', 'path-tracing', 'pbr', 'cursed'];
// Iris работает только с той версией Sodium, которую сам назвал: здесь «последняя» не подходит.
const EXACT = new Set(['AANobbMI']);

const safeName = (f) => {
  const n = path.basename(String(f));
  if (n !== f || !/\.jar(\.disabled)?$/i.test(n)) throw new Error('Недопустимое имя файла.');
  return n;
};
const plain = (f) => f.replace(/\.disabled$/i, '');

async function readMeta(dir, name = META) {
  try { return JSON.parse(await fsp.readFile(path.join(dir, name), 'utf8')); } catch { return {}; }
}
const writeMeta = (dir, meta, name = META) => fsp.writeFile(path.join(dir, name), JSON.stringify(meta, null, 2));

/** Windows не даёт менять файлы, которые держит запущенная игра. */
async function locked(fn) {
  try { return await fn(); } catch (e) {
    if (['EBUSY', 'EPERM', 'EACCES'].includes(e.code)) throw new Error('Файл занят. Закрой игру и попробуй снова.');
    throw e;
  }
}

async function list(dir) {
  const files = (await fsp.readdir(dir).catch(() => [])).filter((f) => /\.jar(\.disabled)?$/i.test(f) && f !== COSMETICS_JAR);
  const byFile = Object.fromEntries(Object.entries(await readMeta(dir)).map(([id, m]) => [m.file, { id, ...m }]));
  return files.map((f) => {
    const m = byFile[plain(f)];
    return { file: f, name: m?.title || f.replace(/\.jar(\.disabled)?$/i, ''), enabled: !/\.disabled$/i.test(f), id: m?.id || null, icon: m?.icon || null };
  }).sort((a, b) => a.name.localeCompare(b.name));
}

async function add(dir, paths) {
  await fsp.mkdir(dir, { recursive: true });
  for (const p of paths) if (/\.jar$/i.test(p)) await locked(() => fsp.copyFile(p, path.join(dir, path.basename(p))));
}

async function toggle(dir, file) {
  const f = safeName(file);
  const to = /\.disabled$/i.test(f) ? plain(f) : `${f}.disabled`;
  await locked(() => fsp.rename(path.join(dir, f), path.join(dir, to)));
}

async function remove(dir, file) {
  const f = safeName(file);
  await locked(() => fsp.rm(path.join(dir, f)));
  const meta = await readMeta(dir);
  const id = Object.keys(meta).find((k) => meta[k].file === plain(f));
  if (id) { delete meta[id]; await writeMeta(dir, meta); }
}

/** loader = null — ищем ресурспаки, 'iris' или 'optifine' — шейдеры. */
async function search({ query = '', offset = 0, sort = 'relevance', category = null }, mc, loader) {
  const shader = ['iris', 'optifine'].includes(loader);
  const known = shader ? SHADER_CATEGORIES : loader ? CATEGORIES : PACK_CATEGORIES;
  const facets = shader ? [['project_type:shader'], [`versions:${mc}`], [`categories:${loader}`]] : loader ? [['project_type:mod'], [`versions:${mc}`], [`categories:${loader}`], ['client_side:required', 'client_side:optional']] : [['project_type:resourcepack'], [`versions:${mc}`]];
  if (known.includes(category)) facets.push([`categories:${category}`]);
  const q = new URLSearchParams({ query: String(query).slice(0, 100), limit: '24', offset: String(offset | 0), index: SORTS.includes(sort) ? sort : 'relevance', facets: JSON.stringify(facets) });
  const r = await api(`/search?${q}`);
  return {
    total: r.total_hits,
    hits: r.hits.map((h) => ({ id: h.project_id, slug: h.slug, title: h.title, text: h.description, icon: h.icon_url || null, author: h.author, downloads: h.downloads, updated: h.date_modified, categories: h.display_categories.filter((c) => known.includes(c)) })),
  };
}

const checkId = (id) => { if (typeof id !== 'string' || !/^[\w-]+$/.test(id)) throw new Error('Недопустимый мод.'); return id; };

async function details(id) {
  const p = await api(`/project/${checkId(id)}`);
  return { gallery: (p.gallery || []).slice(0, 8).map((g) => ({ url: g.url, title: g.title || '' })), license: p.license?.id || '', followers: p.followers };
}

/** Ставит мод и обязательные зависимости; уже установленные зависимости не дублирует. */
async function install(dir, id, mc, loader) {
  await fsp.mkdir(dir, { recursive: true });
  const meta = await readMeta(dir);
  const files = await fsp.readdir(dir);
  const present = (key) => meta[key] && files.some((f) => plain(f) === meta[key].file);
  const seen = new Set();
  const done = [];

  const one = async (pid, main, pinned) => {
    if (seen.has(pid)) return;
    seen.add(pid);
    checkId(pid);
    if (!main && present(pid) && !(pinned && meta[pid].version !== pinned)) return;
    const q = new URLSearchParams({ loaders: JSON.stringify([loader]), game_versions: JSON.stringify([mc]) });
    const [versions, project] = await Promise.all([api(`/project/${pid}/version?${q}`), api(`/project/${pid}`)]);
    const v = versions.find((x) => x.id === pinned) || versions.find((x) => x.version_type === 'release') || versions[0];
    if (!v) throw new Error(`Нет сборки «${project.title}» для ${mc} (${loader}).`);
    // Ключ — настоящий id: в каталоге и в зависимостях он один и тот же.
    for (const d of v.dependencies || []) if (d.dependency_type === 'required' && d.project_id) await one(d.project_id, false, EXACT.has(d.project_id) ? d.version_id : null);
    const file = v.files.find((f) => f.primary) || v.files[0];
    const name = safeName(file.filename);
    await locked(() => download(file.url, path.join(dir, name), { sha1: file.hashes.sha1, size: file.size }));
    const old = meta[project.id]?.file;
    for (const f of files) if (f === `${name}.disabled` || (old && old !== name && plain(f) === old)) await locked(() => fsp.rm(path.join(dir, f), { force: true }));
    meta[project.id] = { file: name, version: v.id, title: project.title, icon: project.icon_url || null };
    await writeMeta(dir, meta);
    done.push(project.title);
  };
  await one(id, true);
  return done;
}

module.exports = { list, add, toggle, remove, search, details, install, CATEGORIES, PACK_CATEGORIES, api, checkId, readMeta, writeMeta, locked };

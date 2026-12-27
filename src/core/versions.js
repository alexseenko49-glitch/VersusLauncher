'use strict';
// Чтение version.json: список версий, наследование, правила, библиотеки.
const fsp = require('fs').promises;
const path = require('path');
const { getJson, download, isValid } = require('./net');

const MANIFEST = 'https://piston-meta.mojang.com/mc/game/version_manifest_v2.json';
const LIBS = 'https://libraries.minecraft.net/';

const readJson = async (f) => JSON.parse(await fsp.readFile(f, 'utf8'));
const exists = (f) => fsp.access(f).then(() => true, () => false);

const versionDir = (root, id) => path.join(root, 'versions', id);
const versionJson = (root, id) => path.join(versionDir(root, id), `${id}.json`);
const versionJar = (root, id) => path.join(versionDir(root, id), `${id}.jar`);

async function getManifest(root) {
  const cache = path.join(root, 'version_manifest.json');
  try {
    const m = await getJson(MANIFEST, { tries: 2 });
    await fsp.mkdir(root, { recursive: true });
    await fsp.writeFile(cache, JSON.stringify(m));
    return m;
  } catch (e) {
    try { return await readJson(cache); } catch { throw e; }
  }
}

async function ensureVanillaJson(root, id, signal) {
  const file = versionJson(root, id);
  let entry;
  try { entry = (await getManifest(root)).versions.find((v) => v.id === id); } catch { /* офлайн: берём локальную копию */ }
  if (entry && !(await isValid(file, { sha1: entry.sha1 }, true))) {
    await download(entry.url, file, { sha1: entry.sha1, signal });
  } else if (!entry && !(await exists(file))) {
    throw new Error(`Версия ${id} не найдена. Проверь подключение к интернету.`);
  }
  return readJson(file);
}

const osName = { win32: 'windows', darwin: 'osx' }[process.platform] || 'linux';

function allowed(rules, features = {}) {
  if (!rules?.length) return true;
  let ok = false;
  for (const r of rules) {
    let match = true;
    if (r.os?.name && r.os.name !== osName) match = false;
    if (r.os?.arch && r.os.arch !== (process.arch === 'ia32' ? 'x86' : process.arch)) match = false;
    if (r.os?.version && !new RegExp(r.os.version).test(require('os').release())) match = false;
    for (const [k, v] of Object.entries(r.features || {})) if (!!features[k] !== v) match = false;
    if (match) ok = r.action === 'allow';
  }
  return ok;
}

/** group:artifact:version[:classifier][@ext] → путь в maven-репозитории */
function mavenPath(name) {
  const [coord, ext = 'jar'] = name.split('@');
  const [g, a, v, c] = coord.split(':');
  return `${g.replace(/\./g, '/')}/${a}/${v}/${a}-${v}${c ? `-${c}` : ''}.${ext}`;
}

function libKey(lib) {
  const [g, a, , c = ''] = lib.name.split('@')[0].split(':');
  return `${g}:${a}:${c}${lib.natives ? ':natives' : ''}`;
}

/** Собирает версию вместе со всеми родителями (Fabric/Forge/OptiFine → ваниль). */
async function resolveVersion(root, id) {
  const v = await readJson(versionJson(root, id));
  if (!v.inheritsFrom) return { ...v, jarId: id };
  const parent = await resolveVersion(root, v.inheritsFrom);
  const own = new Set((v.libraries || []).map(libKey));
  return {
    ...parent,
    ...v,
    assetIndex: v.assetIndex || parent.assetIndex,
    downloads: parent.downloads,
    javaVersion: v.javaVersion || parent.javaVersion,
    logging: v.logging?.client ? v.logging : parent.logging,
    jarId: parent.jarId,
    libraries: [...(v.libraries || []), ...parent.libraries.filter((l) => !own.has(libKey(l)))],
    minecraftArguments: v.minecraftArguments || parent.minecraftArguments,
    arguments: parent.arguments && {
      game: [...(parent.arguments.game || []), ...(v.arguments?.game || [])],
      jvm: [...(parent.arguments.jvm || []), ...(v.arguments?.jvm || [])],
    },
  };
}

/** Какие файлы нужны библиотеке на этой ОС: [{path,url,sha1,size,native}] */
function libraryFiles(root, lib) {
  if (!allowed(lib.rules) || lib.clientreq === false) return [];
  const base = path.join(root, 'libraries');
  const out = [];
  const arch = process.arch === 'ia32' ? '32' : '64';
  const classifier = lib.natives?.[osName]?.replace('${arch}', arch);
  if (lib.downloads) {
    const art = lib.downloads.artifact;
    if (art) {
      const rel = art.path || mavenPath(lib.name);
      out.push({ path: path.join(base, rel), url: art.url, sha1: art.sha1, size: art.size });
    }
    const nat = classifier && lib.downloads.classifiers?.[classifier];
    if (nat) out.push({ path: path.join(base, nat.path), url: nat.url, sha1: nat.sha1, size: nat.size, native: lib.extract || {} });
    return out;
  }
  const repo = (lib.url || LIBS).replace(/^http:/, 'https:').replace(/\/?$/, '/');
  const rel = mavenPath(classifier ? `${lib.name}:${classifier}` : lib.name);
  // У Mojang в старых записях один и тот же файл мог лежать только в основном репозитории.
  out.push({ path: path.join(base, rel), url: repo + rel, sha1: lib.sha1, size: lib.size, ...(classifier && { native: lib.extract || {} }) });
  return out;
}

module.exports = {
  getManifest, ensureVanillaJson, resolveVersion, libraryFiles, mavenPath, allowed,
  versionDir, versionJson, versionJar, readJson, exists, osName,
};

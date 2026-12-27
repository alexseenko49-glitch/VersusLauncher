'use strict';
// Установка Fabric, Forge и OptiFine поверх обычной версии.
const fsp = require('fs').promises;
const path = require('path');
const { spawn } = require('child_process');
const crypto = require('crypto');
const AdmZip = require('adm-zip');
const { getJson, getText, download, downloadAll, throwIfAborted } = require('./net');
const V = require('./versions');

const FABRIC = 'https://meta.fabricmc.net/v2/versions/loader';
const FORGE_PROMO = 'https://files.minecraftforge.net/net/minecraftforge/forge/promotions_slim.json';
const FORGE_MAVEN = 'https://maven.minecraftforge.net/net/minecraftforge/forge';

/** Java-утилита (процессоры Forge, патчер OptiFine). */
function runJava(java, args, { cwd, signal } = {}) {
  const exe = java.replace(/javaw\.exe$/i, 'java.exe');
  return new Promise((resolve, reject) => {
    const p = spawn(exe, args, { cwd, signal, windowsHide: true });
    let log = '';
    const add = (d) => { log = (log + d).slice(-6000); };
    p.stdout.on('data', add);
    p.stderr.on('data', add);
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve(log) : reject(new Error(`Установщик завершился с кодом ${code}\n${log.slice(-1200)}`))));
  });
}

async function writeVersion(root, json) {
  await fsp.mkdir(V.versionDir(root, json.id), { recursive: true });
  await fsp.writeFile(V.versionJson(root, json.id), JSON.stringify(json, null, 2));
  return json.id;
}

/** Последняя уже установленная сборка — запасной вариант, когда нет сети. */
async function installedMatching(root, test) {
  const dirs = await fsp.readdir(path.join(root, 'versions')).catch(() => []);
  const hits = [];
  for (const id of dirs.filter(test)) if (await V.exists(V.versionJson(root, id))) hits.push(id);
  return hits.sort((a, b) => a.localeCompare(b, undefined, { numeric: true })).pop();
}

// ---------- Fabric ----------
async function installFabric(root, mc, { signal } = {}) {
  let list;
  try {
    list = await getJson(`${FABRIC}/${mc}`, { signal });
  } catch (e) {
    throwIfAborted(signal);
    const local = await installedMatching(root, (id) => id.startsWith('fabric-loader-') && id.endsWith(`-${mc}`));
    if (local) return local;
    if (e.status === 400 || e.status === 404) list = []; else throw e;
  }
  if (!list.length) throw new Error(`Fabric не поддерживает Minecraft ${mc}. Нужна версия 1.14 или новее.`);
  const loader = (list.find((l) => l.loader.stable) || list[0]).loader.version;
  const json = await getJson(`${FABRIC}/${mc}/${loader}/profile/json`, { signal });
  return writeVersion(root, json);
}

// ---------- Forge ----------
async function findForge(mc, signal) {
  const { promos } = await getJson(FORGE_PROMO, { signal });
  const build = promos[`${mc}-recommended`] || promos[`${mc}-latest`];
  if (!build) throw new Error(`Forge для Minecraft ${mc} не найден. Выбери другую версию.`);
  const meta = await getText(`${FORGE_MAVEN}/maven-metadata.xml`, { signal });
  const all = [...meta.matchAll(/<version>([^<]+)<\/version>/g)].map((m) => m[1]);
  const full = all.find((v) => v === `${mc}-${build}`) || all.find((v) => v.startsWith(`${mc}-${build}-`));
  if (!full) throw new Error(`Установщик Forge для ${mc} недоступен.`);
  return full;
}

async function installForge(root, mc, java, { signal, onProgress, onStage } = {}) {
  const tag = path.join(root, 'forge', `${mc}.json`);
  let full;
  try {
    full = await findForge(mc, signal);
  } catch (e) {
    throwIfAborted(signal);
    if (await V.exists(tag)) return (await V.readJson(tag)).id;
    throw e;
  }
  if (await V.exists(tag)) {
    const t = await V.readJson(tag);
    if (t.full === full && await V.exists(V.versionJson(root, t.id))) return t.id;
  }
  const jar = path.join(root, 'forge', `forge-${full}-installer.jar`);
  onStage?.('Скачиваю Forge');
  try {
    await download(`${FORGE_MAVEN}/${full}/forge-${full}-installer.jar`, jar, { signal });
  } catch (e) {
    if (/HTTP 404/.test(e.message)) throw new Error(`Для Minecraft ${mc} нет автоматического установщика Forge.`);
    throw e;
  }
  const zip = new AdmZip(jar);
  const profile = JSON.parse(zip.readAsText('install_profile.json'));
  let id;
  if (profile.versionInfo) {
    // Старый формат (до 1.12.2): готовый version.json и universal-jar внутри установщика.
    id = await writeVersion(root, { inheritsFrom: mc, ...profile.versionInfo, jar: undefined });
    const dest = path.join(root, 'libraries', V.mavenPath(profile.install.path));
    await fsp.mkdir(path.dirname(dest), { recursive: true });
    await fsp.writeFile(dest, zip.readFile(profile.install.filePath));
  } else {
    const json = JSON.parse(zip.readAsText(profile.json.replace(/^\//, '')));
    await extractMaven(root, zip);
    onStage?.('Скачиваю библиотеки Forge');
    const libs = [...profile.libraries, ...json.libraries].flatMap((l) => V.libraryFiles(root, l)).filter((f) => f.url);
    await downloadAll(libs, { signal, onProgress });
    onStage?.('Устанавливаю Forge — это займёт пару минут');
    await runProcessors(root, mc, zip, profile, jar, java, { signal, onProgress });
    id = await writeVersion(root, json);
  }
  await fsp.writeFile(tag, JSON.stringify({ full, id }));
  await fsp.rm(jar, { force: true });
  return id;
}

async function extractMaven(root, zip) {
  const base = path.resolve(root, 'libraries');
  for (const e of zip.getEntries()) {
    if (e.isDirectory || !e.entryName.startsWith('maven/')) continue;
    const dest = path.resolve(base, e.entryName.slice(6));
    if (!dest.startsWith(base + path.sep)) continue;
    await fsp.mkdir(path.dirname(dest), { recursive: true });
    await fsp.writeFile(dest, e.getData());
  }
}

async function runProcessors(root, mc, zip, profile, jar, java, { signal, onProgress }) {
  const lib = (name) => path.join(root, 'libraries', V.mavenPath(name));
  const tmp = await fsp.mkdtemp(path.join(root, 'forge', 'tmp-'));
  try {
    const data = {
      SIDE: 'client', MINECRAFT_JAR: V.versionJar(root, mc), MINECRAFT_VERSION: mc,
      ROOT: root, INSTALLER: jar, LIBRARY_DIR: path.join(root, 'libraries'),
    };
    for (const [k, { client }] of Object.entries(profile.data || {})) {
      if (client.startsWith('[')) data[k] = lib(client.slice(1, -1));
      else if (client.startsWith("'")) data[k] = client.slice(1, -1);
      else {
        const f = path.join(tmp, path.basename(client));
        await fsp.writeFile(f, zip.readFile(client.replace(/^\//, '')));
        data[k] = f;
      }
    }
    const fill = (s) => {
      if (/^\[.*\]$/.test(s)) return lib(s.slice(1, -1));
      return s.replace(/\{(\w+)\}/g, (m, k) => data[k] ?? m).replace(/^'(.*)'$/, '$1');
    };
    const steps = profile.processors.filter((p) => !p.sides || p.sides.includes('client'));
    let n = 0;
    for (const p of steps) {
      throwIfAborted(signal);
      onProgress?.({ done: n, total: steps.length, steps: true });
      const main = lib(p.jar);
      const manifest = new AdmZip(main).readAsText('META-INF/MANIFEST.MF').replace(/\r?\n /g, '');
      const cls = manifest.match(/^Main-Class:\s*(\S+)/m)[1];
      const cp = [main, ...p.classpath.map(lib)].join(path.delimiter);
      await runJava(java, ['-cp', cp, cls, ...p.args.map(fill)], { cwd: root, signal });
      for (const [f, sum] of Object.entries(p.outputs || {})) {
        const got = crypto.createHash('sha1').update(await fsp.readFile(fill(f))).digest('hex');
        if (got !== fill(sum)) throw new Error(`Forge: файл ${path.basename(fill(f))} не прошёл проверку.`);
      }
      n++;
    }
  } finally {
    await fsp.rm(tmp, { recursive: true, force: true });
  }
}

// ---------- OptiFine ----------
/** OptiFine_1.20.4_HD_U_I7.jar → {mc:'1.20.4', edition:'HD_U_I7'} */
function parseOptiFine(file) {
  const m = path.basename(file).match(/^(?:preview_)?OptiFine_(\d+(?:\.\d+)+)_(HD_.+?)\.jar$/i);
  return m && { mc: m[1], edition: m[2] };
}

async function findOptiFine(root, mc) {
  const dir = path.join(root, 'optifine');
  const files = await fsp.readdir(dir).catch(() => []);
  // На сайте 1.8 и 1.9 называются 1.8.0 / 1.9.0.
  const names = [mc, `${mc}.0`];
  const hits = files.filter((f) => names.includes(parseOptiFine(f)?.mc));
  hits.sort((a, b) => a.startsWith('preview') === b.startsWith('preview') ? a.localeCompare(b) : a.startsWith('preview') ? -1 : 1);
  return hits.length ? path.join(dir, hits.pop()) : null;
}

async function installOptiFine(root, mc, file, java, { signal } = {}) {
  const { edition } = parseOptiFine(file);
  const id = `${mc}-OptiFine_${edition}`;
  if (await V.exists(V.versionJson(root, id))) return id;
  const zip = new AdmZip(file);
  const ofLib = `optifine:OptiFine:${mc}_${edition}`;
  const dest = path.join(root, 'libraries', V.mavenPath(ofLib));
  await fsp.mkdir(path.dirname(dest), { recursive: true });
  if (zip.getEntry('optifine/Patcher.class')) {
    await runJava(java, ['-cp', file, 'optifine.Patcher', V.versionJar(root, mc), file, dest], { signal });
  } else {
    await fsp.copyFile(file, dest);
  }
  let wrapper = 'net.minecraft:launchwrapper:1.12';
  const ver = zip.getEntry('launchwrapper-of.txt') && zip.readAsText('launchwrapper-of.txt').trim();
  if (ver && zip.getEntry(`launchwrapper-of-${ver}.jar`)) {
    wrapper = `optifine:launchwrapper-of:${ver}`;
    const w = path.join(root, 'libraries', V.mavenPath(wrapper));
    await fsp.mkdir(path.dirname(w), { recursive: true });
    await fsp.writeFile(w, zip.readFile(`launchwrapper-of-${ver}.jar`));
  }
  const local = (name) => ({ name, downloads: { artifact: { path: V.mavenPath(name), url: '' } } });
  const parent = await V.resolveVersion(root, mc);
  const tweak = ['--tweakClass', 'optifine.OptiFineTweaker'];
  return writeVersion(root, {
    id, inheritsFrom: mc, type: 'release',
    mainClass: 'net.minecraft.launchwrapper.Launch',
    libraries: [local(ofLib), wrapper.startsWith('optifine') ? local(wrapper) : { name: wrapper }],
    ...(parent.minecraftArguments
      ? { minecraftArguments: `${parent.minecraftArguments} ${tweak.join(' ')}` }
      : { arguments: { game: tweak } }),
  });
}

module.exports = { installFabric, installForge, installOptiFine, findOptiFine, parseOptiFine };

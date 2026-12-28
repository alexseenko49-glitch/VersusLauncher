'use strict';
// Подготовка и запуск игры.
const fsp = require('fs').promises;
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const AdmZip = require('adm-zip');
const { downloadAll, download, isValid, throwIfAborted } = require('./net');
const V = require('./versions');
const { planJava } = require('./java');
const L = require('./loaders');
const cosmetics = require('./cosmetics');
const { syncPacks } = require('./packs');

const DEFAULT_JVM = '-XX:+UnlockExperimentalVMOptions -XX:+UseG1GC -XX:G1NewSizePercent=20 -XX:G1ReservePercent=20 -XX:MaxGCPauseMillis=50 -XX:G1HeapRegionSize=32M';

/** UUID, который сам Minecraft выдаёт игроку без лицензии. */
function offlineUuid(name) {
  const h = crypto.createHash('md5').update(`OfflinePlayer:${name}`).digest();
  h[6] = (h[6] & 0x0f) | 0x30;
  h[8] = (h[8] & 0x3f) | 0x80;
  return h.toString('hex');
}

/** Делит строку аргументов с учётом кавычек. */
function splitArgs(s) {
  return [...String(s || '').matchAll(/(?:"([^"]*)"|[^\s"])+/g)].map((m) => m[0].replace(/"/g, ''));
}

async function readAssetIndex(root, v, signal) {
  const file = path.join(root, 'assets', 'indexes', `${v.assetIndex.id}.json`);
  if (!(await isValid(file, v.assetIndex))) await download(v.assetIndex.url, file, { ...v.assetIndex, signal });
  return V.readJson(file);
}

/** Список всех файлов версии (id может быть и Fabric/Forge). */
async function planFiles(root, id, signal) {
  const v = await V.resolveVersion(root, id);
  const files = v.libraries.flatMap((l) => V.libraryFiles(root, l));
  const missing = [];
  for (const f of files) if (!f.url && !(await V.exists(f.path))) missing.push(path.basename(f.path));
  if (missing.length) throw new Error(`Не хватает файлов: ${missing.join(', ')}. Нажми «Проверить файлы» в настройках.`);
  const list = files.filter((f) => f.url);
  list.push({ path: V.versionJar(root, v.jarId), ...v.downloads.client });
  const log = v.logging?.client?.file;
  if (log) list.push({ path: path.join(root, 'assets', 'log_configs', log.id), url: log.url, sha1: log.sha1, size: log.size });
  const index = await readAssetIndex(root, v, signal);
  for (const { hash, size } of Object.values(index.objects)) {
    const rel = `${hash.slice(0, 2)}/${hash}`;
    list.push({ path: path.join(root, 'assets', 'objects', rel), url: `https://resources.download.minecraft.net/${rel}`, sha1: hash, size });
  }
  return { v, list };
}

/** Совсем старые версии читают ресурсы обычными файлами, а не по хешам. */
async function legacyAssets(root, v, gameDir) {
  const index = await V.readJson(path.join(root, 'assets', 'indexes', `${v.assetIndex.id}.json`));
  if (!index.virtual && !index.map_to_resources) return path.join(root, 'assets');
  const dir = index.map_to_resources ? path.join(gameDir, 'resources') : path.join(root, 'assets', 'virtual', v.assetIndex.id);
  for (const [name, { hash, size }] of Object.entries(index.objects)) {
    const dest = path.join(dir, name);
    if (await isValid(dest, { size })) continue;
    await fsp.mkdir(path.dirname(dest), { recursive: true });
    await fsp.copyFile(path.join(root, 'assets', 'objects', hash.slice(0, 2), hash), dest);
  }
  return dir;
}

async function extractNatives(root, v, dir) {
  await fsp.mkdir(dir, { recursive: true });
  for (const f of v.libraries.flatMap((l) => V.libraryFiles(root, l)).filter((x) => x.native)) {
    const skip = ['META-INF/', ...(f.native.exclude || [])];
    for (const e of new AdmZip(f.path).getEntries()) {
      if (e.isDirectory || skip.some((s) => e.entryName.startsWith(s))) continue;
      const dest = path.join(dir, path.basename(e.entryName));
      // Занятые запущенной игрой .dll уже распакованы — пропускаем.
      if (!(await isValid(dest, { size: e.header.size }))) await fsp.writeFile(dest, e.getData());
    }
  }
}

function buildArgs(root, v, o) {
  const jar = V.versionJar(root, v.jarId);
  const cp = [...new Set(v.libraries.flatMap((l) => V.libraryFiles(root, l)).filter((f) => !f.native).map((f) => f.path)), jar];
  const features = { has_custom_resolution: !!o.resolution };
  const vars = {
    auth_player_name: o.account.name, auth_uuid: o.account.uuid, auth_access_token: o.account.token,
    auth_session: o.account.licensed ? `token:${o.account.token}:${o.account.uuid}` : '-',
    auth_xuid: o.account.xuid || '', clientid: '', user_type: o.account.licensed ? 'msa' : 'legacy', user_properties: '{}',
    // Forge исключает из модулей файл ${version_name}.jar, поэтому имя должно совпадать с jar-файлом игры.
    version_name: v.jarId, version_type: v.type || 'release',
    game_directory: o.gameDir, assets_root: path.join(root, 'assets'), game_assets: o.legacyDir, assets_index_name: v.assetIndex.id,
    natives_directory: o.nativesDir, launcher_name: 'VersusLauncher', launcher_version: o.launcherVersion || '1.0',
    classpath: cp.join(path.delimiter), classpath_separator: path.delimiter, library_directory: path.join(root, 'libraries'),
    resolution_width: o.resolution?.[0], resolution_height: o.resolution?.[1],
  };
  const fill = (s) => s.replace(/\$\{(\w+)\}/g, (m, k) => vars[k] ?? m);
  const flat = (list) => list.flatMap((a) => (typeof a === 'string' ? [a] : V.allowed(a.rules, features) ? [].concat(a.value) : [])).map(fill);

  const args = [`-Xmx${o.memoryMb}M`, ...splitArgs(o.jvmArgs)];
  if (v.logging?.client?.file) {
    args.push(v.logging.client.argument.replace('${path}', path.join(root, 'assets', 'log_configs', v.logging.client.file.id)));
  }
  const modern = v.arguments;
  args.push(...(modern?.jvm?.length ? flat(modern.jvm) : [`-Djava.library.path=${o.nativesDir}`, '-cp', vars.classpath]));
  args.push(v.mainClass);
  args.push(...(modern ? flat(modern.game) : v.minecraftArguments.split(' ').map(fill)));
  if (!modern && o.resolution) args.push('--width', String(o.resolution[0]), '--height', String(o.resolution[1]));
  if (o.fullscreen) args.push('--fullscreen');
  if (o.join) {
    const port = o.join.port || 25565;
    // С 1.20 у игры новый способ сразу зайти на сервер, раньше были --server и --port.
    if (/^(\d{2,}\.|1\.(2\d|[3-9]\d))/.test(v.jarId)) args.push('--quickPlayMultiplayer', o.join.port ? `${o.join.host}:${port}` : o.join.host);
    else args.push('--server', o.join.host, '--port', String(port));
  }
  return args;
}

/** Если игра запомнила полный экран, а в лаунчере включён оконный режим — уважаем лаунчер. */
async function applyWindowMode(gameDir, fullscreen) {
  if (fullscreen) return;
  const f = path.join(gameDir, 'options.txt');
  try {
    const s = await fsp.readFile(f, 'utf8');
    if (/^fullscreen:true$/m.test(s)) await fsp.writeFile(f, s.replace(/^fullscreen:true$/m, 'fullscreen:false'));
  } catch { /* файла ещё нет — игра создаст его сама */ }
}

/** У каждой версии+загрузчика свой набор модов; папка mods — ссылка на нужный набор. */
const modSetDir = (gameDir, mc, loader) => path.join(gameDir, 'modsets', `${mc}-${loader}`);

async function linkMods(gameDir, target) {
  await fsp.mkdir(target, { recursive: true });
  const link = path.join(gameDir, 'mods');
  const st = await fsp.lstat(link).catch(() => null);
  if (st?.isSymbolicLink()) await fsp.unlink(link);
  else if (st) {
    // Обычная папка (создана вручную): переносим её файлы в набор, ничего не удаляя.
    for (const f of await fsp.readdir(link)) {
      const to = path.join(target, f);
      await fsp.rename(path.join(link, f), (await V.exists(to)) ? `${to}.${Date.now()}.disabled` : to);
    }
    await fsp.rmdir(link);
  }
  await fsp.symlink(target, link, 'junction');
}

async function syncOptiFineMod(dir, file) {
  for (const f of await fsp.readdir(dir)) if (L.parseOptiFine(f) && f !== (file && path.basename(file))) await fsp.rm(path.join(dir, f));
  if (file) await fsp.copyFile(file, path.join(dir, path.basename(file)));
}

/**
 * Готовит всё к запуску. o: {root, mc, loader:'forge'|'fabric'|null, optifine, mods, gameDir, account,
 * memoryMb, jvmArgs, resolution, fullscreen, javaPath, signal, onStage, onProgress, deep}
 */
async function prepare(o) {
  const { root, mc, signal, onStage, onProgress } = o;
  // Общая полоса не идёт назад: игра с Java занимает почти всю, загрузчик — последний кусочек.
  const split = o.loader || o.optifine ? 0.92 : 1;
  const span = (from, to) => (p) => onProgress?.({ ...p, k: from + (to - from) * (p.total ? Math.min(1, p.done / p.total) : 0) });
  const ctx = { signal, onStage, onProgress: span(split, 1), deep: o.deep };
  await fsp.mkdir(o.gameDir, { recursive: true });
  onStage?.('Проверяю версию');
  await V.ensureVanillaJson(root, mc, signal);
  const { v: base, list } = await planFiles(root, mc, signal);
  const runtime = o.javaPath ? null : await planJava(root, base.javaVersion?.component, signal);
  onStage?.('Проверяю файлы');
  let downloading = false;
  await downloadAll([...(runtime?.list || []), ...list], {
    signal, deep: o.deep,
    onProgress: (p) => { if (!downloading) { downloading = true; onStage?.('Скачиваю Minecraft'); } span(0, split)(p); },
  });
  await runtime?.finish();
  const java = o.javaPath || runtime.bin;

  let id = mc;
  const optifine = o.optifine ? await L.findOptiFine(root, mc) : null;
  if (o.optifine && !optifine) throw Object.assign(new Error(`OptiFine для ${mc} ещё не скачан.`), { code: 'NO_OPTIFINE' });
  if (o.loader === 'fabric') { onStage?.('Устанавливаю Fabric'); id = await L.installFabric(root, mc, ctx); }
  else if (o.loader === 'forge') { id = await L.installForge(root, mc, java, ctx); }
  else if (optifine) { onStage?.('Устанавливаю OptiFine'); id = await L.installOptiFine(root, mc, optifine, java, ctx); }
  let v = base;
  if (id !== mc) {
    const full = await planFiles(root, id, signal);
    v = full.v;
    await downloadAll(full.list, ctx);
  }
  throwIfAborted(signal);

  if (o.loader) {
    const set = o.mods ? modSetDir(o.gameDir, mc, o.loader) : path.join(o.gameDir, 'modsets', 'off');
    await linkMods(o.gameDir, set);
    await syncOptiFineMod(set, o.loader === 'forge' ? optifine : null);
    await cosmetics.sync(set, o.gameDir, mc, o.loader, o.cosmetics);
  }
  onStage?.('Запускаю');
  const nativesDir = path.join(root, 'natives', mc);
  await extractNatives(root, v, nativesDir);
  await applyWindowMode(o.gameDir, o.fullscreen);
  await syncPacks(o.gameDir, V.versionJar(root, mc), mc);
  const legacyDir = await legacyAssets(root, v, o.gameDir);
  return { java, id, args: buildArgs(root, v, { ...o, nativesDir, legacyDir }), cwd: o.gameDir };
}

function launch({ java, args, cwd }, { onLog } = {}) {
  const p = spawn(java, args, { cwd, stdio: ['ignore', 'pipe', 'pipe'] });
  p.stdout.on('data', (d) => onLog?.(d.toString()));
  p.stderr.on('data', (d) => onLog?.(d.toString()));
  return p;
}

const isInstalled = (root, mc) => V.exists(V.versionJar(root, mc));

module.exports = { prepare, launch, offlineUuid, splitArgs, buildArgs, isInstalled, modSetDir, DEFAULT_JVM };

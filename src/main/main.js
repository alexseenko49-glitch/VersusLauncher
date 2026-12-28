'use strict';
const { app, BrowserWindow, ipcMain, shell, dialog, net, screen, session, protocol, powerSaveBlocker, nativeImage, clipboard } = require('electron');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { pathToFileURL } = require('url');
const os = require('os');
const core = require('../core/net');
const game = require('../core/game');
const { getManifest } = require('../core/versions');
const { parseOptiFine, findOptiFine } = require('../core/loaders');
const { Config, totalGb } = require('./config');
const { Auth } = require('./auth');
const { Builds } = require('./builds');
const art = require('../core/art');
const { Library } = require('./library');
const { Friends } = require('./friends');
const { parseAddress } = require('../core/server');
const mods = require('./mods');
const packs = require('./packs');
const shaders = require('./shaders');
const { Music, TYPES } = require('./music');
const { Overlay } = require('./overlay');
const cosmetics = require('../core/cosmetics');
const i18n = require('../shared/i18n');

const W = 1672;
const H = 941;
const SHOT = process.env.VERSUS_SHOT; // снимок интерфейса для проверки сборки
if (SHOT) app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'versus-shot-')));

const ROOT = process.env.VERSUS_ROOT || path.join(app.getPath('appData'), '.versuslauncher');
const NEWS = 'https://launchercontent.mojang.com/v2/';
const LINKS = /^https:\/\/((www|help|bugs|feedback)\.)?(aka\.ms|youtube\.com|minecraft\.net|mojang\.com|modrinth\.com|optifine\.net|microsoft\.com|xbox\.com|minecraftforge\.net|files\.minecraftforge\.net|fabricmc\.net)(\/|$)/;

let win;
const t = (s) => i18n.translate(s, config.data.lang);
let config;
let auth;
let builds;
let library;
let friends;
let music;
let overlay;
let job = null; // идёт установка: AbortController
let proc = null; // запущенная игра
let runningDir = null; // папка, из которой она запущена

const send = (ch, data) => { if (win && !win.isDestroyed()) win.webContents.send(ch, data); };
const instanceDir = (p = config.profile) => path.join(ROOT, 'instances', p.id);

/** С чем работаем: обычная игра (настройки главной) или сборка по её id. */
function target(id) {
  if (id) {
    const b = builds.get(id);
    return { version: b.version, loader: b.loader, mods: true, optifine: false, dir: builds.folder(id), modsDir: builds.modsDir(b) };
  }
  const { version, loader, mods: on, optifine } = config.data;
  return { version, loader, mods: on, optifine, dir: instanceDir(), modsDir: game.modSetDir(instanceDir(), version, loader || 'fabric') };
}

// Картинки сборок и фон отдаём интерфейсу через свой протокол — доступа к остальным файлам у него нет.
protocol.registerSchemesAsPrivileged([{ scheme: 'versus-file', privileges: { standard: true, secure: true, corsEnabled: true, supportFetchAPI: true, stream: true } }]);
async function serveFile(req) {
  const u = new URL(req.url);
  const parts = u.pathname.split('/').filter(Boolean);
  if (u.host === 'music') return music.serve(parts[0] || '', req.headers.get('range'));
  const shot = () => library.shotPath(parts[0], decodeURIComponent(parts[1] || '')).catch(() => null);
  const file = u.host === 'shot' ? await shot() : u.host === 'art' && parts.length && parts.every((x) => /^[\w.-]+$/.test(x) && !x.includes('..')) ? path.join(art.artDir(ROOT), ...parts) : builds.resolve(u.host, parts);
  const none = () => new Response(null, { status: 404 });
  if (!file) return none();
  // Заголовок нужен, чтобы страница могла прочитать пиксели панорамы.
  return net.fetch(pathToFileURL(file).href).then((r) => new Response(r.body, { headers: { 'Content-Type': r.headers.get('content-type') || 'image/png', 'Access-Control-Allow-Origin': '*' } }), none);
}

// ---------- окно ----------
function fitZoom() {
  if (win.isMinimized()) return;
  const [w, h] = win.getContentSize();
  win.webContents.setZoomFactor(Math.max(0.3, Math.min(w / W, h / H)));
}

function createWindow() {
  const area = screen.getPrimaryDisplay().workAreaSize;
  const k = SHOT ? 1 : Math.min(1, (area.width * 0.86) / W, (area.height * 0.9) / H);
  win = new BrowserWindow({
    width: Math.round(W * k), height: Math.round(H * k), minWidth: 836, minHeight: 471,
    useContentSize: true, frame: false, show: false, backgroundColor: '#12131c', title: 'VersusLauncher', enableLargerThanScreen: !!SHOT,
    icon: path.join(__dirname, '../renderer/assets/icon.png'),
    webPreferences: { preload: path.join(__dirname, 'preload.js'), autoplayPolicy: 'no-user-gesture-required', sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  win.removeMenu();
  win.on('resize', fitZoom);
  win.on('closed', () => overlay.destroy());
  win.on('maximize', () => send('window', { maximized: true }));
  win.on('unmaximize', () => send('window', { maximized: false }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('did-finish-load', () => { fitZoom(); if (!SHOT) win.show(); });
  win.loadFile(path.join(__dirname, '../renderer/index.html'), SHOT ? { hash: process.env.VERSUS_SCENE || 'shot' } : undefined);
  if (SHOT) takeShot();
}

function takeShot() {
  win.webContents.once('did-finish-load', async () => {
    win.showInactive();
    for (let i = 0; i < 100 && !(await win.webContents.executeJavaScript('!!window.shotReady')); i++) await new Promise((r) => setTimeout(r, 200));
    await new Promise((r) => setTimeout(r, 1500));
    const img = await win.webContents.capturePage();
    await fsp.writeFile(SHOT, img.toPNG());
    app.exit(0);
  });
}

// ---------- запуск игры ----------
function onProgress(p) {
  if (win && !win.isDestroyed()) win.setProgressBar(p.k ?? -1);
  send('progress', p);
}

function gameOptions(account, id) {
  const c = config.data;
  const x = target(id);
  return {
    root: ROOT, mc: x.version, loader: x.loader, optifine: x.optifine, mods: x.mods, cosmetics: c.cosmetics, gameDir: x.dir, account,
    memoryMb: c.memory * 1024, jvmArgs: c.jvmOn ? c.jvmArgs : '', fullscreen: !c.windowed,
    resolution: c.resolution === 'auto' ? null : c.resolution.split('x').map(Number),
    javaPath: c.javaPath, launcherVersion: app.getVersion(),
  };
}

async function play({ deep = false, build = null, join = null } = {}) {
  if (job || proc) throw new Error('Игра уже запускается.');
  if (build) builds.get(build);
  if (join && !parseAddress(join)) throw new Error('Неправильный адрес сервера.');
  job = new AbortController();
  const { signal } = job;
  let plan;
  const awake = powerSaveBlocker.start('prevent-app-suspension'); // компьютер не уснёт посреди загрузки
  send('game', { state: 'preparing', stage: 'Проверяю аккаунт' });
  try {
    const p = config.profile;
    let account = { name: p.nick, uuid: game.offlineUuid(p.nick), token: '0', licensed: false };
    if (p.type === 'microsoft') {
      try {
        account = await auth.account(p);
      } catch (e) {
        if (net.isOnline() || e.code === 'RELOGIN') throw e;
        // Нет интернета: одиночная игра всё равно доступна.
        account = { name: p.nick, uuid: p.uuid, token: '0', licensed: true };
        send('toast', { text: 'Нет интернета — доступна только одиночная игра.' });
      }
    }
    plan = await game.prepare({ ...gameOptions(account, build), join: join && parseAddress(join), signal, deep, onProgress, onStage: (stage) => send('game', { state: 'preparing', stage }) });
    core.throwIfAborted(signal);
  } catch (e) {
    send('game', { state: 'idle' });
    if (signal.aborted) return { cancelled: true };
    throw e;
  } finally {
    job = null;
    powerSaveBlocker.stop(awake);
    if (!win.isDestroyed()) win.setProgressBar(-1);
  }

  const logFile = path.join(ROOT, 'logs', 'game.log');
  await fsp.mkdir(path.dirname(logFile), { recursive: true });
  const out = fs.createWriteStream(logFile);
  let tail = '';
  let killed = false;
  runningDir = target(build).dir;
  // Время в игре записываем каждую минуту: не потеряется, даже если закрыть лаунчер.
  let counted = Date.now();
  const count = () => {
    const key = build || 'main';
    const now = Date.now();
    config.data.playtime[key] = Math.round(((config.data.playtime[key] || 0) + (now - counted) / 1000) * 10) / 10;
    counted = now;
    config.save();
    send('config', config.data);
  };
  const clock = setInterval(count, 60000);
  let finished = false;
  proc = game.launch(plan, { onLog: (s) => { out.write(s); tail = (tail + s).slice(-20000); } });
  proc.stopByUser = () => { killed = true; proc.kill(); };
  send('game', { state: 'running' });
  overlay.setGame(true);
  if (config.data.hideOnPlay) win.hide();
  const finish = (code, err) => {
    if (finished) return;
    finished = true;
    clearInterval(clock);
    count();
    out.end();
    proc = null;
    overlay.setGame(false);
    if (!win.isDestroyed()) win.show();
    send('game', { state: 'idle', crash: (code || err) && !killed ? explain(err ? err.message : tail, code) : null });
  };
  proc.on('error', (e) => finish(null, e));
  proc.on('close', (code) => finish(code));
  return { started: true };
}

function explain(log, code) {
  const hint = [
    [/OutOfMemoryError|Could not reserve enough space/, 'Игре не хватило памяти. Измени «Выделение памяти» или закрой другие программы.'],
    [/Unrecognized (VM )?option|Could not create the Java Virtual Machine/, 'Java не приняла аргументы JVM. Открой «…» и сбрось их к стандартным.'],
    [/Incompatible mods? found|ModResolutionException|Missing or unsupported mandatory dependencies|requires .* of (fabric|mod)/i, 'Моды несовместимы между собой или не хватает зависимостей. Отключи недавно добавленные.'],
    [/GLFW error 65542|Pixel format not accelerated|does not appear to support OpenGL/i, 'Видеодрайвер не поддерживает OpenGL. Обнови драйвер видеокарты.'],
    [/ENOENT/, 'Не найдена Java. Проверь путь к Java в настройках.'],
  ].find(([re]) => re.test(log));
  return { code, hint: hint?.[1] || 'Подробности — в журнале игры.', tail: log.split('\n').slice(-12).join('\n').slice(-1500) };
}

// ---------- OptiFine ----------
/** Открывает официальный сайт и сам подхватывает скачанный файл. */
function openOptiFine() {
  const ses = session.fromPartition('optifine');
  const mc = config.data.version;
  const child = new BrowserWindow({ parent: win, width: 1100, height: 760, autoHideMenuBar: true, title: t(`Скачай OptiFine для ${mc}`), webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false } });
  child.on('page-title-updated', (e) => e.preventDefault());
  child.webContents.setWindowOpenHandler(({ url }) => (/^https:/.test(url)
    ? { action: 'allow', overrideBrowserWindowOptions: { parent: win, autoHideMenuBar: true, webPreferences: { session: ses, sandbox: true } } }
    : { action: 'deny' }));
  const onDownload = (_e, item) => {
    const name = path.basename(item.getFilename());
    const info = parseOptiFine(name);
    // Принимаем только файлы OptiFine с официального сайта: этот jar потом выполняется.
    if (!info || !/^https:\/\/(www\.)?optifine\.net\//.test(item.getURL())) { item.cancel(); return; }
    fs.mkdirSync(path.join(ROOT, 'optifine'), { recursive: true });
    const dest = path.join(ROOT, 'optifine', name);
    item.setSavePath(`${dest}.part`);
    item.once('done', (_ev, state) => {
      if (state !== 'completed') { fs.rmSync(`${dest}.part`, { force: true }); send('toast', { text: 'OptiFine не скачался. Попробуй ещё раз.', kind: 'error' }); return; }
      fs.renameSync(`${dest}.part`, dest);
      const ok = [mc, `${mc}.0`].includes(info.mc);
      send('optifine', { ready: ok, mc: info.mc });
      if (ok && !child.isDestroyed()) child.close();
    });
  };
  ses.on('will-download', onDownload);
  child.on('closed', () => ses.off('will-download', onDownload));
  child.loadURL('https://optifine.net/downloads').catch(() => {});
}

// ---------- команды интерфейса ----------
/** Запущенная игра перезаписывает options.txt при выходе, поэтому список паков меняем только без неё. */
const inGame = (x) => !!proc && runningDir === x.dir;
const closed = (x) => { if (inGame(x)) throw new Error('Сначала закрой игру или поменяй ресурспаки в её настройках.'); };

const closedShaders = () => { throw new Error('Сначала закрой игру или поменяй шейдеры в её настройках видео.'); };

let newsCache;
let newsTime = 0;
const newsImage = (i) => (i?.url ? new URL(i.url, NEWS).href : null);
/** Две официальные ленты: заметки о версиях и общие новости Minecraft. Обновляются раз в 5 минут. */
async function news(force) {
  if (newsCache && !force && Date.now() - newsTime < 300000) return newsCache;
  const [notes, feed] = await Promise.allSettled([core.getJson(`${NEWS}javaPatchNotes.json`), core.getJson(`${NEWS}news.json`)]);
  if (notes.status === 'rejected' && feed.status === 'rejected') {
    if (newsCache) return newsCache;
    throw notes.reason;
  }
  const versions = (notes.value?.entries || []).map((e) => ({ kind: 'version', title: e.title, version: e.version, type: e.type, date: e.date, text: e.shortText || '', image: newsImage(e.image), path: e.contentPath }));
  const other = (feed.value?.entries || []).map((e) => ({ kind: /java/i.test(e.category) ? 'java' : 'other', title: e.title, category: e.category, date: e.date, text: e.text || '', image: newsImage(e.newsPageImage || e.playPageImage), link: e.readMoreLink }));
  newsCache = [...versions, ...other].sort((a, b) => new Date(b.date) - new Date(a.date));
  newsTime = Date.now();
  return newsCache;
}

const folders = {
  game: (x) => x.dir,
  mods: (x) => x.modsDir,
  packs: (x) => packs.folder(x.dir),
  shaders: (x) => shaders.folder(x.dir),
  root: () => ROOT,
  logs: () => path.join(ROOT, 'logs'),
};

const commands = {
  state: () => ({ config: config.data, version: app.getVersion(), totalGb, root: ROOT, busy: !!job, running: !!proc, defaultJvm: game.DEFAULT_JVM }),
  set: async (p) => {
    const { pos } = config.data.player; // место мини-плеера знает только главный процесс
    config.patch(p);
    // Мод перечитывает выбор на лету, поэтому обновляем файл, даже если игра уже запущена.
    if (p.player) { config.data.player = { ...p.player, pos }; config.save(); overlay.update(); }
    if (p.cosmetics) await cosmetics.writeConfig(proc ? runningDir : instanceDir(), config.data.cosmetics);
    return config.data;
  },
  versions: async () => (await getManifest(ROOT)).versions.map((v) => ({ id: v.id, type: v.type, date: v.releaseTime })),
  installed: async (ids) => Object.fromEntries(await Promise.all([].concat(ids).slice(0, 2000).map(async (id) => [id, await game.isInstalled(ROOT, String(id))]))),
  news,
  article: async (p) => {
    if (!(await news()).some((n) => n.path && n.path === p)) throw new Error('Новость не найдена.');
    return (await core.getJson(new URL(p, NEWS).href)).body;
  },
  'profile.save': (p) => { config.saveProfile(p); return config.data; },
  'profile.remove': async (id) => {
    const p = config.removeProfile(id);
    if (p?.type === 'microsoft') await auth.forget(p.uuid);
    return config.data; // папка с мирами остаётся на диске
  },
  login: async () => { config.saveMicrosoft(await auth.login(win, t('Вход в Microsoft'))); return config.data; },
  play,
  cancel: () => { job?.abort(); },
  stop: () => { proc?.stopByUser(); },
  folder: async (a) => {
    const { kind, build } = typeof a === 'string' ? { kind: a } : a || {};
    const dir = Object.hasOwn(folders, kind) ? folders[kind](target(build)) : null;
    if (!dir) throw new Error('Неизвестная папка.');
    await fsp.mkdir(dir, { recursive: true });
    const err = await shell.openPath(dir);
    if (err) throw new Error(err);
  },
  link: (url) => { if (LINKS.test(url)) return shell.openExternal(url); throw new Error('Ссылка заблокирована.'); },
  'mods.list': (a) => mods.list(target(a?.build).modsDir),
  'mods.pick': async (a) => {
    const dir = target(a?.build).modsDir;
    const r = await dialog.showOpenDialog(win, { title: t('Выбери моды'), filters: [{ name: t('Моды'), extensions: ['jar'] }], properties: ['openFile', 'multiSelections'] });
    if (!r.canceled) await mods.add(dir, r.filePaths);
    return r.canceled ? 0 : r.filePaths.length;
  },
  'mods.add': ({ build, paths }) => mods.add(target(build).modsDir, paths),
  'mods.toggle': ({ build, file }) => mods.toggle(target(build).modsDir, file),
  'mods.remove': ({ build, file }) => mods.remove(target(build).modsDir, file),
  'mods.search': (q) => { const x = target(q?.build); return mods.search(q || {}, x.version, x.loader || q?.loader || 'fabric'); },
  'mods.details': (id) => mods.details(id),
  'mods.install': ({ build, id }) => { const x = target(build); return mods.install(x.modsDir, id, x.version, x.loader || 'fabric'); },
  'packs.list': (a) => packs.list(target(a?.build).dir),
  'packs.search': (q) => mods.search(q || {}, target(q?.build).version, null),
  'packs.install': ({ build, id }) => { const x = target(build); return packs.install(x.dir, id, x.version, !inGame(x)); },
  'packs.toggle': ({ build, file }) => { const x = target(build); closed(x); return packs.toggle(x.dir, file, x.version); },
  'packs.up': ({ build, file }) => { const x = target(build); closed(x); return packs.up(x.dir, file); },
  'packs.remove': ({ build, file }) => { const x = target(build); return packs.remove(x.dir, file, (p) => shell.trashItem(p), !inGame(x)); },
  'packs.add': ({ build, paths }) => { const x = target(build); return packs.add(x.dir, paths, x.version, !inGame(x)); },
  'packs.pick': async (a) => {
    const x = target(a?.build);
    const r = await dialog.showOpenDialog(win, { title: t('Выбери ресурспаки'), filters: [{ name: t('Ресурспаки'), extensions: ['zip'] }], properties: ['openFile', 'multiSelections'] });
    if (!r.canceled) await packs.add(x.dir, r.filePaths, x.version, !inGame(x));
    return r.canceled ? 0 : r.filePaths.length;
  },
  'shaders.list': (a) => shaders.list(target(a?.build)),
  'shaders.search': (q) => { const x = target(q?.build); return mods.search(q || {}, x.version, shaders.engine(x) || 'iris'); },
  'shaders.install': ({ build, id }) => { const x = target(build); if (inGame(x)) closedShaders(); return shaders.install(x, id, true); },
  'shaders.toggle': ({ build, file }) => { const x = target(build); if (inGame(x)) closedShaders(); return shaders.toggle(x, file); },
  'shaders.remove': ({ build, file }) => { const x = target(build); if (inGame(x)) closedShaders(); return shaders.remove(x, file, (p) => shell.trashItem(p)); },
  'shaders.add': ({ build, paths }) => { const x = target(build); return shaders.add(x, paths, !inGame(x)); },
  'shaders.pick': async (a) => {
    const x = target(a?.build);
    const r = await dialog.showOpenDialog(win, { title: t('Выбери шейдеры'), filters: [{ name: t('Шейдеры'), extensions: ['zip'] }], properties: ['openFile', 'multiSelections'] });
    if (!r.canceled) await shaders.add(x, r.filePaths, !inGame(x));
    return r.canceled ? 0 : r.filePaths.length;
  },
  'music.pick': async () => {
    const r = await dialog.showOpenDialog(win, { title: t('Выбери музыку'), filters: [{ name: t('Музыка'), extensions: Object.keys(TYPES).map((x) => x.slice(1)) }], properties: ['openFile', 'multiSelections'] });
    const added = r.canceled ? 0 : await music.add(r.filePaths);
    return { added, config: config.data };
  },
  'music.add': async (paths) => ({ added: await music.add(paths), config: config.data }),
  'music.remove': async (id) => { await music.remove(id); return config.data; },
  'music.state': (s) => { overlay.setState(s ? { title: String(s.title).slice(0, 120), artist: String(s.artist || '').slice(0, 120), cover: music.tracks.some((x) => x.cover && x.cover === s.cover) ? s.cover : null, playing: !!s.playing, time: +s.time || 0, duration: +s.duration || 0 } : null); },
  'builds.save': async (p) => ({ build: await builds.save(p || {}), config: config.data }),
  'builds.migrate': ({ id, from }) => builds.migrate(id, from),
  'builds.remove': async (id) => {
    if (proc && runningDir === builds.folder(id)) throw new Error('Сначала закрой игру.');
    await builds.remove(id, (dir) => shell.trashItem(dir));
    return config.data;
  },
  'builds.pick': async (file) => {
    if (typeof file === 'string') return builds.pick(file);
    const r = await dialog.showOpenDialog(win, { title: t('Выбери картинку'), properties: ['openFile'], filters: [{ name: t('Картинки'), extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif'] }] });
    return r.canceled ? null : builds.pick(r.filePaths[0]);
  },
  'builds.export': async (id) => {
    const b = builds.get(id);
    const r = await dialog.showSaveDialog(win, { title: t('Поделиться сборкой'), defaultPath: `${b.name.replace(/[<>:"/\\|?*]/g, '')}.versus`, filters: [{ name: t('Сборка VersusLauncher'), extensions: ['versus'] }] });
    return r.canceled ? null : { file: path.basename(r.filePath), own: await builds.export(id, r.filePath) };
  },
  'builds.import': async (file) => {
    if (typeof file !== 'string') {
      const r = await dialog.showOpenDialog(win, { title: t('Открыть сборку'), properties: ['openFile'], filters: [{ name: t('Сборка VersusLauncher'), extensions: ['versus'] }] });
      if (r.canceled) return null;
      [file] = r.filePaths;
    }
    return { ...(await builds.import(file)), config: config.data };
  },
  'builds.installAll': ({ id, mods: list }) => builds.installAll(builds.get(id), list),
  'friends.save': async (f) => { await friends.save(f || {}); return config.data; },
  'friends.remove': (id) => { friends.remove(id); return config.data; },
  'friends.decode': (text) => friends.decode(text),
  'friends.status': () => friends.status(),
  'friends.copyCard': (server) => {
    const me = friends.check({ nick: config.profile.nick, server });
    config.data.myServer = me.server;
    config.save();
    clipboard.writeText(Friends.encode(me));
    return config.data;
  },
  shots: () => library.shots(),
  'shots.thumb': async ({ source, file }) => {
    const p = await library.shotPath(source, file);
    try {
      const img = process.platform === 'linux' ? nativeImage.createFromPath(p).resize({ width: 480 }) : await nativeImage.createThumbnailFromPath(p, { width: 480, height: 270 });
      return `data:image/jpeg;base64,${img.toJPEG(82).toString('base64')}`;
    } catch { return null; }
  },
  'shots.show': async ({ source, file }) => shell.showItemInFolder(await library.shotPath(source, file)),
  'shots.trash': async ({ source, file }) => shell.trashItem(await library.shotPath(source, file)),
  worlds: () => library.worlds(),
  'worlds.backup': async ({ source, world }) => {
    if (proc && runningDir === library.source(source).dir) throw new Error('Сначала закрой игру: мир сейчас меняется, и копия может испортиться.');
    await library.backup(source, world);
  },
  'worlds.backupAll': (id) => library.backupAll(id),
  'worlds.restore': ({ source, world, copy }) => library.restore(source, world, copy),
  'worlds.folder': async () => { await fsp.mkdir(library.backups, { recursive: true }); return shell.openPath(library.backups); },
  'art.panorama': (mc) => art.panorama(ROOT, String(mc)),
  'art.logo': () => art.logo(ROOT),
  'optifine.has': async () => !!(await findOptiFine(ROOT, config.data.version)),
  'optifine.get': () => openOptiFine(),
  'java.pick': async () => {
    const r = await dialog.showOpenDialog(win, { title: t('Выбери javaw.exe'), properties: ['openFile'], filters: process.platform === 'win32' ? [{ name: 'Java', extensions: ['exe'] }] : [] });
    if (!r.canceled) {
      if (!/^javaw?(\.exe)?$/i.test(path.basename(r.filePaths[0]))) throw new Error('Нужен файл javaw.exe или java.exe.');
      config.data.javaPath = r.filePaths[0];
      config.save();
    }
    return config.data;
  },
  'java.reset': () => { config.data.javaPath = ''; config.save(); return config.data; },
  'win.min': () => win.minimize(),
  'win.max': () => (win.isMaximized() ? win.unmaximize() : win.maximize()),
  'win.close': () => win.close(),
};

ipcMain.handle('versus', async (e, cmd, arg) => {
  if (e.sender !== win?.webContents || !Object.hasOwn(commands, cmd)) return { error: 'Неизвестная команда' };
  try {
    return { data: await commands[cmd](arg) };
  } catch (err) {
    console.error(cmd, err);
    return { error: err.message, code: err.code };
  }
});

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => { if (win) { win.show(); if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(() => {
    // Сеть Node открывает много соединений сразу, сеть Chromium — не больше шести, зато знает системный прокси.
    const direct = (url, o) => globalThis.fetch(url, o);
    const system = (url, o) => net.fetch(url, o);
    core.setFetch(direct, system);
    session.defaultSession.resolveProxy('https://resources.download.minecraft.net/').then((x) => { if (x !== 'DIRECT') core.setFetch(system, direct); }, () => {});
    const lang = SHOT ? process.env.VERSUS_LANG || 'ru' : /^(ru|uk|be|kk)/i.test(app.getLocale()) ? 'ru' : 'en';
    config = new Config(app.getPath('userData'), lang);
    auth = new Auth(app.getPath('userData'), (url, o) => net.fetch(url, o));
    builds = new Builds(config, ROOT);
    friends = new Friends(config);
    music = new Music(config, ROOT);
    overlay = new Overlay(config, (cmd) => send('player', cmd));
    library = new Library(() => [{ id: 'main', name: '', dir: instanceDir() }, ...config.data.builds.map((b) => ({ id: b.id, name: b.name, dir: builds.folder(b.id) }))], ROOT);
    protocol.handle('versus-file', serveFile);
    createWindow();
  });
  app.on('window-all-closed', () => app.quit());
}

'use strict';
const { app, BrowserWindow, ipcMain, shell, dialog, net, screen, session } = require('electron');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');
const core = require('../core/net');
const game = require('../core/game');
const { getManifest } = require('../core/versions');
const { parseOptiFine, findOptiFine } = require('../core/loaders');
const { Config, totalGb } = require('./config');
const { Auth } = require('./auth');
const mods = require('./mods');

const W = 1672;
const H = 941;
const SHOT = process.env.VERSUS_SHOT; // снимок интерфейса для проверки сборки
if (SHOT) app.setPath('userData', fs.mkdtempSync(path.join(os.tmpdir(), 'versus-shot-')));

const ROOT = process.env.VERSUS_ROOT || path.join(app.getPath('appData'), '.versuslauncher');
const NEWS = 'https://launchercontent.mojang.com/v2/';
const LINKS = /^https:\/\/((www|help|bugs|feedback)\.)?(minecraft\.net|mojang\.com|modrinth\.com|optifine\.net|microsoft\.com|xbox\.com|minecraftforge\.net|files\.minecraftforge\.net|fabricmc\.net)(\/|$)/;

let win;
let config;
let auth;
let job = null; // идёт установка: AbortController
let proc = null; // запущенная игра

const send = (ch, data) => { if (win && !win.isDestroyed()) win.webContents.send(ch, data); };
const instanceDir = (p = config.profile) => path.join(ROOT, 'instances', p.id);
const modsDir = () => game.modSetDir(instanceDir(), config.data.version, config.data.loader || 'fabric');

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
    webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  win.removeMenu();
  win.on('resize', fitZoom);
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
    await new Promise((r) => setTimeout(r, 2500));
    const img = await win.webContents.capturePage();
    await fsp.writeFile(SHOT, img.toPNG());
    app.exit(0);
  });
}

// ---------- запуск игры ----------
let lastSent = 0;
function onProgress(p) {
  const now = Date.now();
  if (now - lastSent < 80 && !p.steps) return;
  lastSent = now;
  send('progress', p);
}

function gameOptions(account) {
  const c = config.data;
  return {
    root: ROOT, mc: c.version, loader: c.loader, optifine: c.optifine, mods: c.mods, gameDir: instanceDir(), account,
    memoryMb: c.memory * 1024, jvmArgs: c.jvmOn ? c.jvmArgs : '', fullscreen: !c.windowed,
    resolution: c.resolution === 'auto' ? null : c.resolution.split('x').map(Number),
    javaPath: c.javaPath, launcherVersion: app.getVersion(),
  };
}

async function play({ deep = false } = {}) {
  if (job || proc) throw new Error('Игра уже запускается.');
  job = new AbortController();
  const { signal } = job;
  let plan;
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
    plan = await game.prepare({ ...gameOptions(account), signal, deep, onProgress, onStage: (stage) => send('game', { state: 'preparing', stage }) });
    core.throwIfAborted(signal);
  } catch (e) {
    send('game', { state: 'idle' });
    if (signal.aborted) return { cancelled: true };
    throw e;
  } finally {
    job = null;
  }

  const logFile = path.join(ROOT, 'logs', 'game.log');
  await fsp.mkdir(path.dirname(logFile), { recursive: true });
  const out = fs.createWriteStream(logFile);
  let tail = '';
  let killed = false;
  let finished = false;
  proc = game.launch(plan, { onLog: (s) => { out.write(s); tail = (tail + s).slice(-20000); } });
  proc.stopByUser = () => { killed = true; proc.kill(); };
  send('game', { state: 'running' });
  if (config.data.hideOnPlay) win.hide();
  const finish = (code, err) => {
    if (finished) return;
    finished = true;
    out.end();
    proc = null;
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
  const child = new BrowserWindow({ parent: win, width: 1100, height: 760, autoHideMenuBar: true, title: `Скачай OptiFine для ${mc}`, webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false } });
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
let newsCache;
async function news() {
  if (!newsCache) {
    const { entries } = await core.getJson(`${NEWS}javaPatchNotes.json`);
    newsCache = entries.map((e) => ({ title: e.title, version: e.version, type: e.type, date: e.date, text: e.shortText || '', image: e.image?.url ? new URL(e.image.url, NEWS).href : null, path: e.contentPath }));
  }
  return newsCache;
}

const folders = {
  game: () => instanceDir(),
  mods: () => modsDir(),
  root: () => ROOT,
  logs: () => path.join(ROOT, 'logs'),
};

const commands = {
  state: () => ({ config: config.data, version: app.getVersion(), totalGb, root: ROOT, busy: !!job, running: !!proc, defaultJvm: game.DEFAULT_JVM }),
  set: (p) => config.patch(p),
  versions: async () => (await getManifest(ROOT)).versions.map((v) => ({ id: v.id, type: v.type, date: v.releaseTime })),
  installed: async (ids) => Object.fromEntries(await Promise.all([].concat(ids).slice(0, 2000).map(async (id) => [id, await game.isInstalled(ROOT, String(id))]))),
  news,
  article: async (p) => {
    if (!(await news()).some((n) => n.path === p)) throw new Error('Новость не найдена.');
    return (await core.getJson(new URL(p, NEWS).href)).body;
  },
  'profile.save': (p) => { config.saveProfile(p); return config.data; },
  'profile.remove': async (id) => {
    const p = config.removeProfile(id);
    if (p?.type === 'microsoft') await auth.forget(p.uuid);
    return config.data; // папка с мирами остаётся на диске
  },
  login: async () => { config.saveMicrosoft(await auth.login(win)); return config.data; },
  play,
  cancel: () => { job?.abort(); },
  stop: () => { proc?.stopByUser(); },
  folder: async (kind) => {
    const dir = folders[kind]?.();
    if (!dir) throw new Error('Неизвестная папка.');
    await fsp.mkdir(dir, { recursive: true });
    const err = await shell.openPath(dir);
    if (err) throw new Error(err);
  },
  link: (url) => { if (LINKS.test(url)) return shell.openExternal(url); throw new Error('Ссылка заблокирована.'); },
  'mods.list': () => mods.list(modsDir()),
  'mods.pick': async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Выбери моды', filters: [{ name: 'Моды', extensions: ['jar'] }], properties: ['openFile', 'multiSelections'] });
    if (!r.canceled) await mods.add(modsDir(), r.filePaths);
    return mods.list(modsDir());
  },
  'mods.add': async (paths) => { await mods.add(modsDir(), paths); return mods.list(modsDir()); },
  'mods.toggle': async (f) => { await mods.toggle(modsDir(), f); return mods.list(modsDir()); },
  'mods.remove': async (f) => { await mods.remove(modsDir(), f); return mods.list(modsDir()); },
  'mods.search': ({ query, offset }) => mods.search(query, config.data.version, config.data.loader || 'fabric', offset),
  'mods.install': (id) => mods.install(modsDir(), id, config.data.version, config.data.loader || 'fabric'),
  'optifine.has': async () => !!(await findOptiFine(ROOT, config.data.version)),
  'optifine.get': () => openOptiFine(),
  'java.pick': async () => {
    const r = await dialog.showOpenDialog(win, { title: 'Выбери javaw.exe', properties: ['openFile'], filters: process.platform === 'win32' ? [{ name: 'Java', extensions: ['exe'] }] : [] });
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
    core.setFetch((url, o) => net.fetch(url, o));
    config = new Config(app.getPath('userData'));
    auth = new Auth(app.getPath('userData'), (url, o) => net.fetch(url, o));
    createWindow();
  });
  app.on('window-all-closed', () => app.quit());
}

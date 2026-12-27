'use strict';
// Официальные сборки Java от Mojang: та же среда, что ставит оригинальный лаунчер.
const fsp = require('fs').promises;
const path = require('path');
const { getJson, downloadAll } = require('./net');
const { exists } = require('./versions');

const ALL = 'https://launchermeta.mojang.com/v1/products/java-runtime/2ec0cc96c44e5a76b9c8b7c39df7210883d12871/all.json';

function platforms() {
  if (process.platform === 'win32') {
    if (process.arch === 'ia32') return ['windows-x86'];
    return process.arch === 'arm64' ? ['windows-arm64', 'windows-x64'] : ['windows-x64'];
  }
  if (process.platform === 'darwin') return process.arch === 'arm64' ? ['mac-os-arm64', 'mac-os'] : ['mac-os'];
  return ['linux'];
}

function javaBin(dir) {
  if (process.platform === 'win32') return path.join(dir, 'bin', 'javaw.exe');
  if (process.platform === 'darwin') return path.join(dir, 'jre.bundle/Contents/Home/bin/java');
  return path.join(dir, 'bin', 'java');
}

async function ensureJava(root, component = 'jre-legacy', { signal, onProgress } = {}) {
  const dir = path.join(root, 'runtime', component);
  const bin = javaBin(dir);
  const marker = path.join(dir, '.versus-ready');
  if (await exists(marker) && await exists(bin)) return bin;

  const all = await getJson(ALL, { signal });
  const entry = platforms().map((p) => all[p]?.[component]?.[0]).find(Boolean);
  if (!entry) throw new Error(`Для этой системы нет подходящей Java (${component}). Укажи свою Java в настройках.`);
  const { files } = await getJson(entry.manifest.url, { signal });
  const list = [];
  for (const [rel, f] of Object.entries(files)) {
    const p = path.join(dir, rel);
    if (f.type === 'directory') await fsp.mkdir(p, { recursive: true });
    else if (f.type === 'file') list.push({ path: p, ...f.downloads.raw, executable: f.executable });
  }
  await downloadAll(list, { signal, onProgress });
  for (const [rel, f] of Object.entries(files)) {
    if (f.type !== 'link') continue;
    const p = path.join(dir, rel);
    await fsp.mkdir(path.dirname(p), { recursive: true });
    await fsp.rm(p, { force: true });
    await fsp.symlink(f.target, p);
  }
  await fsp.writeFile(marker, entry.version.name);
  return bin;
}

module.exports = { ensureJava };

'use strict';
// Косметика: свой Fabric-мод, который рисует предметы только на экране игрока.
const fsp = require('fs').promises;
const path = require('path');
const SLOTS = require('./cosmetics-ids.json');

const JAR = 'versus-cosmetics.jar';
// Начало каждой группы версий; диапазоны совпадают с mod/build.gradle.
const BUILDS = [['1.16.5', 'mc1165'], ['1.17', 'mc1170'], ['1.19.3', 'mc1193'], ['1.21', 'mc1210'], ['1.21.2', 'mc1212'], ['1.21.9', 'mc1219'], ['1.21.11', 'mc12111'], ['1.22', null]];

const cmp = (a, b) => {
  const x = a.split('.').map(Number); const y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) - (y[i] || 0);
  return 0;
};

/** Какая сборка мода нужна версии; null — версия не поддерживается. */
function buildFor(mc) {
  if (!/^1\.\d+(\.\d+)?$/.test(mc)) return null;
  return BUILDS.filter(([v]) => cmp(mc, v) >= 0).pop()?.[1] || null;
}

const MAX = 6; // столько предметов можно надеть из одной вкладки
/** Плоский список надетого: {back:['angel-wings'], pet:['bee','cat']} → ['angel-wings','bee','cat'] */
const valid = (items) => Object.entries(items || {}).flatMap(([slot, ids]) => [...new Set([].concat(ids || []))].filter((id) => SLOTS[id] === slot).slice(0, MAX));

/** Мод перечитывает этот файл каждую секунду, поэтому выбор меняется прямо в игре. */
async function writeConfig(gameDir, { enabled, items, hues = {}, speed = 1 }) {
  const dir = path.join(gameDir, 'config');
  await fsp.mkdir(dir, { recursive: true });
  const f = path.join(dir, 'versuslauncher-cosmetics.json');
  await fsp.writeFile(`${f}.tmp`, JSON.stringify({ enabled: !!enabled, items: valid(items), hues, speed }));
  await fsp.rename(`${f}.tmp`, f);
}

/** Кладёт мод в набор модов или убирает его оттуда. */
async function sync(modsDir, gameDir, mc, loader, c) {
  const build = loader === 'fabric' && c?.enabled && valid(c.items).length ? buildFor(mc) : null;
  const dest = path.join(modsDir, JAR);
  if (!build) { await fsp.rm(dest, { force: true }); return false; }
  await fsp.writeFile(dest, await fsp.readFile(path.join(__dirname, '../cosmetics', `versus-cosmetics-${build}.jar`)));
  await writeConfig(gameDir, c);
  return true;
}

module.exports = { buildFor, valid, MAX, writeConfig, sync, SLOTS, JAR };

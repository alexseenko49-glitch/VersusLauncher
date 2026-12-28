'use strict';
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { DEFAULT_JVM } = require('../core/game');
const { SLOTS, MAX } = require('../core/cosmetics');

const totalGb = Math.max(2, Math.floor(os.totalmem() / 2 ** 30));
const NICK = /^[A-Za-z0-9_]{3,16}$/;

const defaults = (lang = 'ru') => ({
  lang,
  cosmetics: { enabled: true, items: {}, hues: {}, speed: 1, outfits: [] },
  playtime: {},
  version: '1.20.4', loader: null, optifine: false, mods: false,
  resolution: 'auto', memory: 4, windowed: true, jvmOn: true, jvmArgs: DEFAULT_JVM,
  javaPath: '', snapshots: false, hideOnPlay: false, animations: true,
  termsAccepted: false, tutorialDone: false, offlineNoticeHidden: false,
  builds: [], buildId: null, friends: [], myServer: '',
  theme: 'classic', themeReset: 1, tracks: [], player: { volume: 0.7, shuffle: false, repeat: 'all', overlay: true, pos: null },
  profileId: 'default',
  profiles: [{ id: 'default', name: 'Default', type: 'offline', nick: `Player${100 + crypto.randomInt(900)}` }],
});

const bool = (v) => typeof v === 'boolean';
const str = (max) => (v) => typeof v === 'string' && v.length <= max;
// Только эти поля может менять интерфейс; профили и путь к Java меняются отдельными командами.
const isObject = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const goodItems = (v) => isObject(v) && Object.entries(v).every(([slot, ids]) => Array.isArray(ids) && ids.length <= MAX && new Set(ids).size === ids.length && ids.every((id) => SLOTS[id] === slot));
const goodHues = (v) => isObject(v) && Object.entries(v).every(([id, h]) => SLOTS[id] && Number.isInteger(h) && h > 0 && h < 360);
const goodOutfit = (o) => isObject(o) && str(24)(o.name) && o.name.trim() && goodItems(o.items) && goodHues(o.hues);
/** До 1.6.0 в каждой вкладке был один предмет строкой — превращаем в список. */
function upgradeCosmetics(c) {
  const items = Object.fromEntries(Object.entries(isObject(c?.items) ? c.items : {}).map(([slot, v]) => [slot, [].concat(v || []).filter((id) => SLOTS[id] === slot)]));
  return { ...defaults().cosmetics, ...c, items };
}

const goodPlayer = (v) => isObject(v) && typeof v.volume === 'number' && v.volume >= 0 && v.volume <= 1 && bool(v.shuffle) && bool(v.overlay) && ['off', 'all', 'one'].includes(v.repeat) && (v.pos === null || (Array.isArray(v.pos) && v.pos.length === 2 && v.pos.every(Number.isInteger)));

const editable = {
  theme: (v) => ['new', 'classic'].includes(v),
  player: goodPlayer,
  lang: (v) => ['ru', 'en'].includes(v),
  cosmetics: (v) => isObject(v) && bool(v.enabled) && goodItems(v.items) && goodHues(v.hues) && [0.5, 1, 2].includes(v.speed) && Array.isArray(v.outfits) && v.outfits.length <= 12 && v.outfits.every(goodOutfit),
  version: (v) => str(64)(v) && /^[\w.\- ]+$/.test(v) && !v.includes('..'),
  loader: (v) => [null, 'forge', 'fabric'].includes(v),
  optifine: bool, mods: bool, windowed: bool, jvmOn: bool, snapshots: bool, hideOnPlay: bool, animations: bool,
  termsAccepted: bool, tutorialDone: bool, offlineNoticeHidden: bool,
  resolution: (v) => v === 'auto' || /^\d{3,4}x\d{3,4}$/.test(v),
  memory: (v) => Number.isInteger(v) && v >= 1 && v <= 64,
  jvmArgs: str(4000),
  profileId: str(64),
  buildId: str(64),
};

class Config {
  constructor(dir, lang) {
    this.file = path.join(dir, 'config.json');
    this.data = defaults(lang);
    try {
      const saved = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      Object.assign(this.data, saved);
      this.data.cosmetics = upgradeCosmetics(this.data.cosmetics);
      if (!Array.isArray(this.data.builds)) this.data.builds = [];
      if (!Array.isArray(this.data.friends)) this.data.friends = [];
      if (!Array.isArray(this.data.tracks)) this.data.tracks = [];
      // «Полный бак»: один раз возвращаем классический вид тем, у кого сохранился новый. Дальше решает переключатель.
      if (saved.themeReset !== 1) Object.assign(this.data, { theme: 'classic', themeReset: 1 });
      if (!goodPlayer(this.data.player)) this.data.player = defaults().player;
      if (!Array.isArray(this.data.profiles) || !this.data.profiles.length) this.data.profiles = defaults().profiles;
    } catch (e) {
      // Повреждённый файл сохраняем рядом, а не затираем.
      if (e.code !== 'ENOENT') try { fs.renameSync(this.file, `${this.file}.broken`); } catch { /* не критично */ }
    }
  }

  save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(`${this.file}.tmp`, JSON.stringify(this.data, null, 2));
    fs.renameSync(`${this.file}.tmp`, this.file);
  }

  patch(p) {
    for (const [k, v] of Object.entries(p || {})) {
      if (!editable[k]?.(v)) throw new Error(`Недопустимое значение: ${k}`);
      if (k === 'profileId' && !this.data.profiles.some((x) => x.id === v)) throw new Error('Профиль не найден');
      if (k === 'buildId' && !this.data.builds.some((x) => x.id === v)) throw new Error('Сборка не найдена.');
      this.data[k] = v;
    }
    this.save();
    return this.data;
  }

  get profile() {
    return this.data.profiles.find((p) => p.id === this.data.profileId) || this.data.profiles[0];
  }

  saveProfile({ id, name, nick }) {
    name = String(name || '').trim().slice(0, 24);
    const p = this.data.profiles.find((x) => x.id === id);
    if (!name) throw new Error('Введи название профиля.');
    if ((!p || p.type === 'offline') && !NICK.test(nick || '')) throw new Error('Ник: 3–16 символов, латинские буквы, цифры и «_».');
    if (p) {
      p.name = name;
      if (p.type === 'offline') p.nick = nick;
    } else {
      const n = { id: crypto.randomUUID(), name, type: 'offline', nick };
      this.data.profiles.push(n);
      this.data.profileId = n.id;
    }
    this.save();
  }

  saveMicrosoft({ uuid, nick, skin }) {
    let p = this.data.profiles.find((x) => x.type === 'microsoft' && x.uuid === uuid);
    if (!p) {
      p = { id: crypto.randomUUID(), type: 'microsoft', uuid, name: nick };
      this.data.profiles.push(p);
    }
    Object.assign(p, { nick, skin });
    this.data.profileId = p.id;
    this.save();
  }

  removeProfile(id) {
    if (this.data.profiles.length === 1) throw new Error('Нельзя удалить единственный профиль.');
    const p = this.data.profiles.find((x) => x.id === id);
    this.data.profiles = this.data.profiles.filter((x) => x.id !== id);
    if (this.data.profileId === id) this.data.profileId = this.data.profiles[0].id;
    this.save();
    return p;
  }
}

module.exports = { Config, totalGb, defaults };

'use strict';
// Друзья хранятся только на этом компьютере. Своего сервера нет: добавляем по нику или по карточке-коду.
const crypto = require('crypto');
const { getJson } = require('../core/net');
const { ping, parseAddress } = require('../core/server');

const NICK = /^[A-Za-z0-9_]{3,16}$/;
const PREFIX = 'VERSUS-';
const MAX = 100;

class Friends {
  constructor(config) { this.config = config; }

  get list() { return this.config.data.friends; }

  /** Скин есть только у лицензионных ников; остальным показываем Стива. */
  async skin(nick) {
    try {
      const { id } = await getJson(`https://api.mojang.com/users/profiles/minecraft/${nick}`, { tries: 2 });
      const p = await getJson(`https://sessionserver.mojang.com/session/minecraft/profile/${id}`, { tries: 2 });
      const t = JSON.parse(Buffer.from(p.properties.find((x) => x.name === 'textures').value, 'base64').toString());
      const url = t.textures.SKIN?.url?.replace(/^http:/, 'https:');
      return url?.startsWith('https://textures.minecraft.net/') ? url : null;
    } catch { return null; }
  }

  check({ nick, server, note }) {
    nick = String(nick || '').trim();
    server = String(server || '').trim();
    if (!NICK.test(nick)) throw new Error('Ник: 3–16 символов, латинские буквы, цифры и «_».');
    if (server && !parseAddress(server)) throw new Error('Неправильный адрес сервера.');
    return { nick, server: server.toLowerCase(), note: String(note || '').trim().slice(0, 60) };
  }

  async save(p) {
    const f = this.check(p);
    const old = p.id && this.list.find((x) => x.id === p.id);
    if (this.list.some((x) => x.id !== old?.id && x.nick.toLowerCase() === f.nick.toLowerCase())) throw new Error('Этот друг уже есть в списке.');
    if (!old && this.list.length >= MAX) throw new Error('В списке уже 100 друзей.');
    f.skin = await this.skin(f.nick);
    const n = { id: old?.id || crypto.randomUUID(), added: old?.added || Date.now(), ...f };
    this.config.data.friends = old ? this.list.map((x) => (x.id === n.id ? n : x)) : [...this.list, n];
    this.config.save();
  }

  remove(id) {
    this.config.data.friends = this.list.filter((x) => x.id !== id);
    this.config.save();
  }

  /** Карточка: ник и адрес сервера одной строкой, которую удобно отправить в чат. */
  static encode({ nick, server }) { return PREFIX + Buffer.from(JSON.stringify({ n: nick, s: server || '' })).toString('base64url'); }

  decode(text) {
    const m = /VERSUS-([A-Za-z0-9_-]{8,600})/.exec(String(text || ''));
    try {
      const { n, s } = JSON.parse(Buffer.from(m[1], 'base64url').toString());
      const { nick, server } = this.check({ nick: n, server: s });
      return { nick, server };
    } catch { throw new Error('Это не карточка друга. Скопируй код целиком.'); }
  }

  /** Состояние всех серверов из списка; каждый адрес спрашиваем один раз. */
  async status() {
    const all = [...new Set(this.list.map((f) => f.server).filter(Boolean))];
    return Object.fromEntries(await Promise.all(all.map(async (a) => [a, await ping(a).catch(() => null)])));
  }
}

module.exports = { Friends };

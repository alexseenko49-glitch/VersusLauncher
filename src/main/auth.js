'use strict';
// Вход через Microsoft. Пароль вводится на странице Microsoft — лаунчер его не видит.
const { BrowserWindow, safeStorage, session } = require('electron');
const fsp = require('fs').promises;
const path = require('path');

const CLIENT_ID = process.env.VERSUS_MS_CLIENT_ID || '00000000402b5328';
const REDIRECT = 'https://login.live.com/oauth20_desktop.srf';
const SCOPE = 'XboxLive.signin offline_access';
const PARTITION = 'ms-login'; // без persist: — куки живут только до закрытия лаунчера

class Auth {
  constructor(dir, fetchFn) {
    this.file = path.join(dir, 'accounts.dat');
    this.fetch = fetchFn;
    this.tokens = null;
  }

  async load() {
    if (this.tokens) return this.tokens;
    try {
      const raw = await fsp.readFile(this.file);
      this.tokens = JSON.parse(safeStorage.decryptString(raw));
    } catch { this.tokens = {}; }
    return this.tokens;
  }

  /** Токены пишем на диск только зашифрованными (DPAPI в Windows); иначе держим в памяти. */
  async save() {
    if (!safeStorage.isEncryptionAvailable()) return;
    await fsp.mkdir(path.dirname(this.file), { recursive: true });
    await fsp.writeFile(this.file, safeStorage.encryptString(JSON.stringify(this.tokens)));
  }

  askCode(parent, title) {
    const q = new URLSearchParams({ client_id: CLIENT_ID, response_type: 'code', redirect_uri: REDIRECT, scope: SCOPE, prompt: 'select_account' });
    return new Promise((resolve, reject) => {
      const win = new BrowserWindow({
        parent, modal: true, width: 520, height: 680, autoHideMenuBar: true, title, backgroundColor: '#ffffff',
        webPreferences: { partition: PARTITION, sandbox: true, contextIsolation: true, nodeIntegration: false },
      });
      let done = false;
      const check = (url) => {
        if (done || !url.startsWith(REDIRECT)) return;
        const p = new URL(url).searchParams;
        if (!p.get('code') && !p.get('error')) return;
        done = true;
        if (p.get('code')) resolve(p.get('code'));
        else reject(new Error(p.get('error') === 'access_denied' ? 'Вход отменён.' : p.get('error_description') || 'Вход не удался.'));
        win.destroy();
      };
      win.webContents.on('will-redirect', (_e, url) => check(url));
      win.webContents.on('did-navigate', (_e, url) => check(url));
      win.on('closed', () => { if (!done) reject(new Error('Вход отменён.')); });
      win.loadURL(`https://login.live.com/oauth20_authorize.srf?${q}`).catch((e) => {
        if (!done && !/ERR_ABORTED/.test(e.message)) { done = true; reject(new Error('Страница входа Microsoft не открылась. Проверь интернет.')); win.destroy(); }
      });
    });
  }

  async post(url, body, headers = {}) {
    const form = body instanceof URLSearchParams;
    const res = await this.fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': form ? 'application/x-www-form-urlencoded' : 'application/json', Accept: 'application/json', ...headers },
      body: form ? body.toString() : JSON.stringify(body),
      signal: AbortSignal.timeout(30000),
    });
    return { ok: res.ok, status: res.status, data: await res.json().catch(() => ({})) };
  }

  async exchange(grant) {
    const ms = await this.post('https://login.live.com/oauth20_token.srf', new URLSearchParams({ client_id: CLIENT_ID, redirect_uri: REDIRECT, scope: SCOPE, ...grant }));
    if (!ms.ok) throw Object.assign(new Error('Microsoft отклонила вход. Войди в аккаунт ещё раз.'), { code: 'RELOGIN' });

    const xbl = await this.post('https://user.auth.xboxlive.com/user/authenticate', {
      Properties: { AuthMethod: 'RPS', SiteName: 'user.auth.xboxlive.com', RpsTicket: `d=${ms.data.access_token}` },
      RelyingParty: 'http://auth.xboxlive.com', TokenType: 'JWT',
    });
    if (!xbl.ok) throw new Error('Не удалось войти в Xbox Live.');
    const xsts = await this.post('https://xsts.auth.xboxlive.com/xsts/authorize', {
      Properties: { SandboxId: 'RETAIL', UserTokens: [xbl.data.Token] }, RelyingParty: 'rp://api.minecraftservices.com/', TokenType: 'JWT',
    });
    if (!xsts.ok) {
      throw new Error({
        2148916233: 'К аккаунту Microsoft не привязан профиль Xbox. Создай его на xbox.com и попробуй снова.',
        2148916235: 'Xbox Live недоступен в стране этого аккаунта.',
        2148916238: 'Это детский аккаунт: взрослый должен добавить его в семейную группу Microsoft.',
      }[xsts.data.XErr] || 'Xbox Live отклонил вход.');
    }
    const mc = await this.post('https://api.minecraftservices.com/authentication/login_with_xbox', {
      identityToken: `XBL3.0 x=${xsts.data.DisplayClaims.xui[0].uhs};${xsts.data.Token}`,
    });
    if (!mc.ok) throw new Error(`Сервис Minecraft отклонил вход (код ${mc.status}).`);

    const res = await this.fetch('https://api.minecraftservices.com/minecraft/profile', { headers: { Authorization: `Bearer ${mc.data.access_token}` }, signal: AbortSignal.timeout(30000) });
    if (res.status === 404) throw new Error('На этом аккаунте нет купленной Minecraft: Java Edition.');
    if (!res.ok) throw new Error(`Не удалось получить профиль Minecraft (код ${res.status}).`);
    const p = await res.json();
    let xuid = '';
    try { xuid = JSON.parse(Buffer.from(mc.data.access_token.split('.')[1], 'base64url')).xuid || ''; } catch { /* необязательное поле */ }
    await this.load();
    this.tokens[p.id] = { refresh: ms.data.refresh_token, access: mc.data.access_token, expires: Date.now() + (mc.data.expires_in - 300) * 1000, xuid };
    await this.save();
    const skin = p.skins?.find((s) => s.state === 'ACTIVE')?.url?.replace(/^http:/, 'https:') || null;
    return { uuid: p.id, nick: p.name, skin };
  }

  async login(parent, title) {
    const code = await this.askCode(parent, title);
    return this.exchange({ grant_type: 'authorization_code', code });
  }

  /** Данные для запуска игры; просроченный токен обновляется сам. */
  async account(profile) {
    const all = await this.load();
    let t = all[profile.uuid];
    if (!t) throw Object.assign(new Error('Сессия закончилась. Войди в аккаунт Microsoft ещё раз.'), { code: 'RELOGIN' });
    if (t.expires < Date.now()) {
      await this.exchange({ grant_type: 'refresh_token', refresh_token: t.refresh });
      t = all[profile.uuid];
    }
    return { name: profile.nick, uuid: profile.uuid, token: t.access, xuid: t.xuid, licensed: true };
  }

  async forget(uuid) {
    await this.load();
    delete this.tokens[uuid];
    await this.save();
    await session.fromPartition(PARTITION).clearStorageData();
  }
}

module.exports = { Auth };

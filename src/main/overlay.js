'use strict';
// Мини-плеер поверх игры: маленькое окно, которое не забирает фокус у Minecraft.
const { BrowserWindow, globalShortcut, ipcMain, screen } = require('electron');
const path = require('path');

const W = 372;
const H = 84;
// Работают и в полноэкранной игре, где окно поверх не показать.
const KEYS = { 'Control+Alt+P': 'toggle', 'Control+Alt+Right': 'next', 'Control+Alt+Left': 'prev', 'Control+Alt+S': 'stop' };

class Overlay {
  constructor(config, command) {
    this.config = config;
    this.command = command;
    this.state = null;
    this.game = false;
    ipcMain.on('overlay', (e, cmd) => { if (e.sender === this.win?.webContents && ['toggle', 'next', 'prev', 'stop', 'hide'].includes(cmd)) this.run(cmd); });
  }

  run(cmd) {
    if (cmd === 'hide') { this.hidden = true; this.update(); return; }
    this.command(cmd);
  }

  setGame(on) { this.game = on; this.hidden = false; this.update(); }

  setState(s) {
    const had = !!this.state;
    this.state = s;
    if (!!s !== had) {
      for (const [k, cmd] of Object.entries(KEYS)) { try { if (s) globalShortcut.register(k, () => this.run(cmd)); else globalShortcut.unregister(k); } catch { /* сочетание занято другой программой */ } }
    }
    this.update();
  }

  update() {
    const show = this.game && this.state && this.config.data.player.overlay && !this.hidden;
    if (!show) { this.win?.destroy(); this.win = null; return; }
    if (!this.win) this.create();
    this.win.webContents.send('state', { ...this.state, lang: this.config.data.lang });
  }

  create() {
    const area = screen.getPrimaryDisplay().workArea;
    const [x, y] = this.config.data.player.pos || [area.x + area.width - W - 18, area.y + 18];
    const inside = screen.getAllDisplays().some(({ workArea: a }) => x >= a.x - W / 2 && y >= a.y - 10 && x < a.x + a.width - 40 && y < a.y + a.height - 20);
    this.win = new BrowserWindow({
      width: W, height: H, x: inside ? x : area.x + area.width - W - 18, y: inside ? y : area.y + 18,
      frame: false, transparent: true, resizable: false, skipTaskbar: true, focusable: false, show: false, alwaysOnTop: true, title: 'VersusLauncher Player',
      webPreferences: { preload: path.join(__dirname, 'overlay-preload.js'), sandbox: true, contextIsolation: true, nodeIntegration: false },
    });
    this.win.setAlwaysOnTop(true, 'screen-saver');
    this.win.on('moved', () => { if (this.win) { this.config.data.player.pos = this.win.getPosition(); this.config.save(); } });
    this.win.webContents.on('did-finish-load', () => { if (this.win) { this.win.webContents.send('state', { ...this.state, lang: this.config.data.lang }); this.win.showInactive(); } });
    this.win.loadFile(path.join(__dirname, '../renderer/overlay.html'));
  }

  destroy() { globalShortcut.unregisterAll(); this.win?.destroy(); this.win = null; }
}

module.exports = { Overlay };

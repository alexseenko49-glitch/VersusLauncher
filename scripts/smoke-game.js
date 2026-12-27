'use strict';
// Проверка на живых серверах: скачать версию с загрузчиком, запустить и дождаться старта игры.
// node scripts/smoke-game.js 1.20.4 fabric
const os = require('os');
const path = require('path');
const G = require('../src/core/game');

const [mc = '1.20.4', loader = 'fabric'] = process.argv.slice(2);
const root = process.env.VERSUS_ROOT || path.join(os.tmpdir(), 'versus-smoke');

(async () => {
  const plan = await G.prepare({
    root, mc, loader: loader === 'none' ? null : loader, mods: true, cosmetics: { enabled: true, items: { back: ['angel-wings'], pet: ['chess-knight', 'mini-chests'] } }, gameDir: path.join(root, 'instances', 'smoke'),
    account: { name: 'Smoke', uuid: G.offlineUuid('Smoke'), token: '0' },
    memoryMb: 2048, jvmArgs: G.DEFAULT_JVM, onStage: (s) => console.log(s),
  });
  let log = '';
  const p = G.launch(plan, { onLog: (d) => { log += d; } });
  const ok = await new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), 90000);
    const poll = setInterval(() => { if (log.includes('Setting user: Smoke')) { clearInterval(poll); clearTimeout(timer); resolve(true); } }, 300);
    p.on('close', () => { clearInterval(poll); clearTimeout(timer); resolve(log.includes('Setting user: Smoke')); });
  });
  p.kill();
  if (loader === 'fabric' && !log.includes('versus_cosmetics')) throw new Error('Мод косметики не загрузился');
  console.log(ok ? `OK: Minecraft ${plan.id} запустился` : `ОШИБКА:\n${log.slice(-4000)}`);
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });

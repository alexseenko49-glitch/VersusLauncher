'use strict';
// Проверка установленного лаунчера: node scripts/check-windows.js <VersusLauncher.exe> <папка для снимков>
// Нужен playwright-core. Управляет настоящим окном: первый запуск, косметика, языки, кнопка «Играть».
const { _electron } = require('playwright-core');
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const [exe, out] = process.argv.slice(2);
const root = process.env.VERSUS_ROOT;
fs.mkdirSync(out, { recursive: true });
const desktop = (name) => execFileSync('powershell', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Windows.Forms,System.Drawing; $b=[System.Windows.Forms.Screen]::PrimaryScreen.Bounds; $i=New-Object System.Drawing.Bitmap $b.Width,$b.Height; [System.Drawing.Graphics]::FromImage($i).CopyFromScreen(0,0,0,0,$i.Size); $i.Save('${path.resolve(out, name)}')`]);

(async () => {
  const app = await _electron.launch({ executablePath: exe, args: [`--user-data-dir=${fs.mkdtempSync(path.join(os.tmpdir(), 'versus-check-'))}`], env: process.env });
  const p = await app.firstWindow();
  p.setDefaultTimeout(15000);
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  const wait = (ms) => p.waitForTimeout(ms);
  const config = () => p.evaluate(() => window.versus.call('state').then((r) => r.data.config));
  const must = (ok, text) => { if (!ok) throw new Error(text); };
  let failed = 0;
  const step = async (name, fn) => {
    if (failed) await p.keyboard.press('Escape'); // окно, оставшееся от упавшего шага, не должно ломать следующие
    await wait(300);
    try { console.log(`OK     ${name}: ${(await fn()) ?? ''}`); } catch (e) { failed++; console.log(`ОШИБКА ${name}: ${e.message.split('\n')[0]}`); await p.screenshot({ path: path.join(out, `fail-${failed}.png`) }).catch(() => {}); }
  };

  await step('первый запуск и обучение', async () => {
    await p.click('.langs >> text=Русский'); await wait(500);
    await p.click('button:text-is("Принимаю")');
    await p.click('button:text-is("Начать обучение")');
    for (let i = 0; i < 7; i++) { await wait(500); await p.click(`#tour button:text-is("${i < 6 ? 'Далее' : 'Готово'}")`); }
    await wait(400); must((await config()).tutorialDone, 'обучение не сохранилось');
  });
  await step('выбор версии', async () => {
    await p.click('#verSelect'); await wait(400);
    await p.click('#verMenu .it:has-text("1.21.11")'); await wait(400);
    must((await config()).version === '1.21.11', 'версия не выбралась');
  });
  await step('косметика', async () => {
    await p.click('[data-page=cosmetics]'); await wait(700);
    await p.click('[data-id=angel-wings]'); await wait(300);
    await p.click('.wardrobe .tabs >> text=Спутники'); await wait(400);
    await p.click('[data-id=chess-knight]'); await wait(1200);
    await p.screenshot({ path: path.join(out, '1-cosmetics.png') });
    const c = await config();
    must(c.loader === 'fabric' && c.cosmetics.items.pet === 'chess-knight', 'выбор не сохранился');
  });
  await step('поиск и установка мода', async () => {
    await p.click('[data-page=home]'); await wait(400);
    await p.click('#modsBtn'); await p.waitForSelector('.mcard'); await wait(1500);
    await p.screenshot({ path: path.join(out, '4-mods.png') });
    await p.fill('#mods input', 'modmenu');
    await p.click('.mcard:has(b:text-is("Mod Menu")) .btn');
    await p.waitForSelector('.mcard:has(b:text-is("Mod Menu")) .btn.done', { timeout: 60000 });
    await p.click('#mods .tabs button:has-text("Мои моды")'); await p.waitForSelector('.mine .mod');
    const list = await p.$$eval('.mine .mod b', (x) => x.map((y) => y.textContent).join(', '));
    must(/Fabric API/.test(list) && /Mod Menu/.test(list), list);
    return list;
  });
  await step('новости', async () => {
    await p.click('[data-page=home]'); await wait(300);
    await p.click('#allNews'); await p.waitForSelector('.ncard'); await wait(1500);
    await p.screenshot({ path: path.join(out, '2-news.png') });
    return `${(await p.$$('.ncard')).length} шт.`;
  });
  await step('английский язык', async () => {
    await p.click('[data-page=settings]'); await wait(300); await p.click('.langs >> text=English'); await wait(400);
    const nav = (await p.innerText('#nav')).replace(/\s+/g, ' ');
    await p.click('.langs >> text=Русский'); await wait(300);
    must(/Home.*Cosmetics.*Settings/.test(nav), nav);
  });
  await step('кнопки окна', async () => {
    await p.click('[data-win=max]'); await wait(700);
    const max = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isMaximized());
    await p.click('[data-win=max]'); await wait(500);
    must(max, 'окно не развернулось');
  });
  await step('страница входа Microsoft', async () => {
    await p.click('[data-page=profiles]'); await wait(400);
    const [w] = await Promise.all([app.waitForEvent('window'), p.click('button:text-is("Войти в Microsoft")')]);
    await w.waitForLoadState(); await wait(3000);
    const host = new URL(w.url()).host;
    const title = await w.title();
    await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find((x) => x.getParentWindow())?.close());
    await wait(500);
    must(/live\.com|microsoftonline\.com/.test(host), host);
    return title;
  });
  await step('кнопка «Играть» запускает Minecraft', async () => {
    await p.click('[data-page=home]'); await wait(400);
    await p.click('#play');
    await p.click('button:text-is("Играть без лицензии")');
    await p.waitForSelector('.play.run', { timeout: 240000 });
    const log = path.join(root, 'logs', 'game.log');
    const read = () => fs.readFileSync(log, 'utf8');
    for (let i = 0; i < 150 && !/gui\.png-atlas|Sound engine started/.test(read()) && await p.$('.play.run'); i++) await wait(1000);
    await wait(12000);
    desktop('3-minecraft.png');
    const s = read();
    fs.copyFileSync(log, path.join(out, 'game.log'));
    must(await p.$('.play.run'), `игра закрылась: ${(await p.innerText('#modal')).slice(0, 300)}`);
    must(/Setting user/.test(s), 'игра не дошла до старта');
    must(s.includes('versus_cosmetics'), 'мод косметики не загрузился');
    return /atlas/.test(s) ? 'графика загружена, мод косметики на месте' : 'процесс работает';
  });
  await step('закрытие игры из лаунчера', async () => {
    await p.click('#play'); await p.click('#modal button:text-is("Закрыть игру")');
    await p.waitForSelector('.play:not(.run)');
    await wait(500); must(!(await p.getAttribute('#modal', 'class')).includes('on'), 'показана ошибка');
  });
  console.log(errors.length ? `Ошибки интерфейса: ${errors.join('; ')}` : 'Ошибок интерфейса нет');
  await app.close();
  process.exit(failed || errors.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

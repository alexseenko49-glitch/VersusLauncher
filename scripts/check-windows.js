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
  // Как человек: выбрал вкладку и увёл мышь, чтобы боковая панель свернулась.
  const click = p.click.bind(p);
  p.click = async (sel, o) => { await click(sel, o); if (sel.startsWith('[data-page=')) { await p.mouse.move(700, 8); await p.waitForTimeout(450); } };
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
    while (await p.$('#tour.on')) { await wait(500); await p.click('#tour .btn.pri'); await wait(100); }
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
    await p.click('[data-slot=pet]'); await wait(400);
    await p.click('[data-id=chess-knight]'); await wait(200); await p.click('[data-id=mini-chests]'); await wait(1200);
    await p.screenshot({ path: path.join(out, '1-cosmetics.png') });
    const c = await config();
    must(c.loader === 'fabric' && c.cosmetics.items.pet.length === 2, 'выбор не сохранился');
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
  await step('ресурспаки', async () => {
    await p.click('[data-page=packs]'); await p.waitForSelector('#packs .mcard'); await wait(1500);
    await p.screenshot({ path: path.join(out, '9-packs.png') });
    await p.fill('#packs input', 'Fresh Animations');
    await p.click('#packs .mcard:has(b:text-is("Fresh Animations")) .btn');
    await p.waitForSelector('#packs .mcard:has(b:text-is("Fresh Animations")) .btn.done', { timeout: 60000 });
    const line = /^resourcePacks:.*$/m.exec(fs.readFileSync(path.join(root, 'instances', (await config()).profileId, 'options.txt'), 'utf8'))[0];
    must(/file\/.*\.zip/.test(line), line);
    return line;
  });
  await step('шейдеры', async () => {
    await p.click('[data-page=shaders]'); await p.waitForSelector('#shaders .mcard'); await wait(1500);
    await p.screenshot({ path: path.join(out, '10-shaders.png') });
    await p.fill('#shaders input', 'MakeUp - Ultra Fast');
    await p.click('#shaders .mcard:has(b:text-is("MakeUp - Ultra Fast")) .btn');
    await p.waitForSelector('#shaders .mcard:has(b:text-is("MakeUp - Ultra Fast")) .btn.done', { timeout: 90000 });
    const list = await p.evaluate(() => window.versus.call('mods.list', {}).then((r) => r.data.map((x) => x.name).join(', ')));
    must(/Iris/.test(list) && /Sodium/.test(list), list);
    return list;
  });
  await step('плеер', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'versus-music-'));
    const n = 22050 * 90; const b = Buffer.alloc(44 + n * 2);
    b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(22050, 24); b.writeUInt32LE(44100, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
    for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(6000 * Math.sin(i / 14)), 44 + i * 2);
    const files = ['Группа - Первая.wav', 'Группа - Вторая.wav'].map((f) => path.join(dir, f));
    files.forEach((f) => fs.writeFileSync(f, b));
    await p.click('[data-page=player]');
    await p.evaluate((l) => window.versus.call('music.add', l).then((r) => { cfg = r.data.config; renderPlayer(); }), files);
    await p.click('.song .pick >> nth=0'); await wait(2500);
    await p.evaluate(() => { window.music.audio.currentTime = 60; }); await wait(1500);
    const t = await p.evaluate(() => window.music.audio.currentTime);
    await p.screenshot({ path: path.join(out, '11-player.png') });
    must(t > 60 && t < 66, `перемотка: ${t}`);
    await p.click('button:text-is("Выключить песню полностью")'); await wait(300);
    must(await p.evaluate(() => window.music.current() === null && !document.body.classList.contains('has-music')), 'песня не выключилась');
    await p.click('.song .pick >> nth=1'); // оставляем играть до запуска игры
    return `перемотка на ${t.toFixed(1)} с`;
  });
  await step('классический интерфейс и обратно', async () => {
    const neo = () => p.evaluate(() => document.body.classList.contains('neo'));
    must(!(await neo()), 'по умолчанию не классический');
    await p.click('[data-page=home]'); await wait(700); await p.screenshot({ path: path.join(out, '12-classic.png') });
    await p.click('[data-page=settings]'); await p.click('button:text-is("Новый")'); await wait(400);
    must(await neo(), 'новый не включился');
    await p.click('button:text-is("Классический")'); await wait(400);
    must(!(await neo()), 'классический не вернулся');
  });
  await step('сборка: создание и мод', async () => {
    const img = path.join(os.tmpdir(), 'versus-bg.png');
    fs.copyFileSync(path.join(__dirname, '../src/renderer/assets/icon.png'), img);
    await p.click('[data-page=builds]'); await p.click('.bld.add');
    await p.fill('[aria-label="Название сборки"]', 'Проверка');
    await p.click('.presets button >> nth=1');
    await p.click('#modal button:text-is("Создать")');
    await p.waitForSelector('.bld.cur b:text-is("Проверка")');
    await p.waitForSelector('.bg.pano.on', { timeout: 60000 }); await p.waitForSelector('.biglogo img.px', { timeout: 60000 }); await wait(1500);
    await p.screenshot({ path: path.join(out, '5-builds.png') });
    await p.click('#builds .tools button:text-is("Моды")'); await p.waitForSelector('.mcard');
    await p.fill('#mods input', 'sodium');
    await p.click('.mcard:has(b:text-is("Sodium")) .btn');
    await p.waitForSelector('.mcard:has(b:text-is("Sodium")) .btn.done', { timeout: 60000 });
    await p.click('[data-page=builds]'); await wait(700);
    const c = await config();
    const b = c.builds[0];
    must(fs.readdirSync(path.join(root, 'builds', b.id, 'modsets', `${b.version}-fabric`)).some((f) => /^sodium/.test(f)), 'мод не попал в папку сборки');
    const url = await p.evaluate((f) => window.versus.call('builds.pick', f).then((r) => r.data), img);
    await p.evaluate(([x, u]) => window.versus.call('builds.save', { ...x, background: u }), [b, url]);
    must((await config()).builds[0].background, 'фон не сохранился');
    return (await p.innerText('#builds .cap')).replace(/\n/g, ' · ');
  });
  await step('новости', async () => {
    await p.click('[data-page=home]'); await wait(300);
    await p.click('#allNews'); await p.waitForSelector('.ncard'); await wait(1500);
    await p.screenshot({ path: path.join(out, '2-news.png') });
    return `${(await p.$$('.ncard')).length} шт.`;
  });
  await step('друзья', async () => {
    await p.click('[data-page=friends]'); await p.click('text=Моя карточка');
    await p.fill('[aria-label="Мой сервер"]', 'mc.hypixel.net'); await p.click('text=Скопировать код'); await wait(300);
    const code = await app.evaluate(({ clipboard }) => clipboard.readText());
    await p.click('button:text-is("Добавить друга")'); await p.fill('[aria-label="Карточка друга"]', code); await wait(400);
    await p.click('#modal button:text-is("Добавить")'); await p.waitForSelector('.friend'); await wait(7000);
    await p.screenshot({ path: path.join(out, '8-friends.png') });
    must((await config()).friends.length === 1, 'друг не сохранился');
    return (await p.innerText('.friend span')).replace(/\n/g, ' ');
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
    must(/Reloading ResourceManager:.*\.zip/.test(s), 'ресурспак не включился');
    must(/Using shaderpack: .*MakeUp/i.test(s), 'шейдер не загрузился');
    const mini = app.windows().find((w) => w.url().includes('overlay'));
    must(mini, 'нет мини-плеера поверх игры');
    must(/^(Первая|Вторая)$/.test(await mini.innerText('#title')), 'в мини-плеере не та песня'); // за время загрузки игры песня могла смениться
    await mini.click('[data-c=stop]'); await wait(800);
    must(!app.windows().some((w) => w.url().includes('overlay')), 'мини-плеер не закрылся');
    return /atlas/.test(s) ? 'графика, косметика, ресурспак, шейдер и мини-плеер на месте' : 'процесс работает';
  });
  await step('закрытие игры из лаунчера', async () => {
    await p.click('#play'); await p.click('#modal button:text-is("Закрыть игру")');
    await p.waitForSelector('.play:not(.run)');
    await wait(500); must(!(await p.getAttribute('#modal', 'class')).includes('on'), 'показана ошибка');
  });
  await step('галерея и копия мира', async () => {
    const id = (await config()).profileId;
    const dir = path.join(root, 'instances', id);
    for (const d of ['screenshots', 'saves/Мой мир']) fs.mkdirSync(path.join(dir, d), { recursive: true });
    fs.copyFileSync(path.join(out, '3-minecraft.png'), path.join(dir, 'screenshots', 'снимок 1.png'));
    fs.writeFileSync(path.join(dir, 'saves/Мой мир/level.dat'), 'мир');
    await p.click('[data-page=gallery]'); await p.waitForSelector('.pic img[src]'); await wait(800);
    await p.screenshot({ path: path.join(out, '7-gallery.png') });
    await p.click('#gallery .tabs >> text=Миры'); await p.click('button:text-is("Сделать копию")'); await p.waitForSelector('text=копий: 1');
    await p.click('.world button:text-is("Восстановить")'); await wait(400); await p.click('#modal .mod button'); await wait(1000);
    must(fs.readFileSync(path.join(dir, 'saves/Мой мир (1)/level.dat'), 'utf8') === 'мир', 'мир не восстановился');
    must((await config()).playtime.main > 5, 'время в игре не посчиталось');
    return `в игре ${(await config()).playtime.main} с`;
  });
  await step('запуск сборки', async () => {
    await p.click('[data-page=builds]'); await wait(500);
    await p.click('.glass'); await p.click('button:text-is("Играть без лицензии")');
    await p.waitForSelector('.glass >> text=Игра запущена', { timeout: 240000 });
    const read = () => fs.readFileSync(path.join(root, 'logs', 'game.log'), 'utf8');
    for (let i = 0; i < 150 && !/gui\.png-atlas|Sound engine started/.test(read()) && await p.$('.play.run'); i++) await wait(1000);
    await wait(4000);
    must(await p.$('.play.run'), 'игра закрылась');
    must(/sodium/i.test(read()), 'мод сборки не загрузился');
    desktop('6-build-game.png');
    await p.click('.glass'); await p.click('#modal button:text-is("Закрыть игру")');
    await p.waitForSelector('.glass >> text="Играть"');
    await wait(500); must(!(await p.getAttribute('#modal', 'class')).includes('on'), 'показана ошибка');
    return 'игра идёт с модами сборки';
  });
  console.log(errors.length ? `Ошибки интерфейса: ${errors.join('; ')}` : 'Ошибок интерфейса нет');
  await app.close();
  process.exit(failed || errors.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });

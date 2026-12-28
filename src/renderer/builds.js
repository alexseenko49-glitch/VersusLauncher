'use strict';
// Вкладка «Сборки»: логотип сверху, ряд сборок, подпись и прозрачная кнопка «Играть».
(() => {
  const PRESETS = ['chess-knight', 'crown', 'crossed-swords', 'mini-chests', 'backpack', 'wizard-hat', 'angel-wings', 'crystal-wings', 'jetpack', 'slime', 'bee', 'mini-ghast', 'santa-hat'];
  const LOADERS = [['fabric', 'Fabric'], ['forge', 'Forge'], [null, 'Без модов']];
  const DEFAULT_MC = '1.21.11';
  let ui;
  let shownBg = '';
  let shownLogo = '';
  let logoReady = null;
  let bgLoaded = false;
  const counts = {};

  const current = () => cfg.builds.find((b) => b.id === cfg.buildId) || cfg.builds[0] || null;
  /** Адрес картинки: выбранная только что (pick:) или уже сохранённая в сборке. */
  const artUrl = (b, v) => (v.startsWith('pick:') ? `versus-file://pick/${v.slice(5)}` : `versus-file://build/${b.id}/${v}`);
  const loaderName = (l) => LOADERS.find(([v]) => v === l)[1];

  function iconImg(b, v = b.icon) {
    if (v?.startsWith('preset:')) return el('img', { class: 'in', src: window.cosmeticThumb(v.slice(7)) || 'assets/block.svg', alt: '' });
    return v ? el('img', { class: 'full', src: artUrl(b, v), alt: '' }) : el('img', { class: 'in', src: 'assets/block.svg', alt: '' });
  }

  // ---------- фон и логотип ----------
  /** Разворачивает боковые грани панорамы в круговую ленту: её можно бесконечно двигать без швов. */
  function unroll(faces) {
    const W = 4800;
    const H = 960;
    const size = faces[0].width;
    const src = faces.map((img) => {
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const ctx = c.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(img, 0, 0, size, size);
      return new Uint32Array(ctx.getImageData(0, 0, size, size).data.buffer);
    });
    const out = el('canvas', { width: W, height: H });
    const ctx = out.getContext('2d');
    const data = ctx.createImageData(W, H);
    const px = new Uint32Array(data.data.buffer);
    const focal = W / (Math.PI * 2);
    for (let x = 0; x < W; x++) {
      const face = Math.floor(x / (W / 4));
      const a = ((x + 0.5) / (W / 4) - face - 0.5) * Math.PI / 2; // угол внутри грани, от -45 до 45 градусов
      const u = Math.min(size - 1, Math.floor((Math.tan(a) + 1) / 2 * size));
      const k = 1 / (focal * Math.cos(a));
      for (let y = 0; y < H; y++) {
        const v = Math.floor(((y + 0.5 - H / 2) * k + 1) / 2 * size);
        px[y * W + x] = src[face][Math.max(0, Math.min(size - 1, v)) * size + u];
      }
    }
    ctx.putImageData(data, 0, 0);
    return out;
  }

  function showLayer(layer) {
    const old = $$('.bg', ui.back);
    ui.back.append(layer);
    layer.getBoundingClientRect(); // чтобы сработал плавный переход
    layer.classList.add('on');
    setTimeout(() => old.forEach((x) => x.remove()), document.body.classList.contains('calm') ? 0 : 800);
  }

  async function drawBackground(b) {
    const key = b?.background ? `${b.id}/${b.background}` : `pano/${b?.version || DEFAULT_MC}`;
    if (key === shownBg) return;
    shownBg = key;
    if (b?.background) {
      const url = artUrl(b, b.background);
      const probe = new Image();
      probe.src = url;
      await probe.decode().catch(() => {});
      if (key !== shownBg) return;
      const layer = el('div', { class: 'bg img' });
      layer.style.backgroundImage = `url("${url}")`;
      showLayer(layer);
      bgLoaded = true;
      return;
    }
    // Пока панорама качается (или нет интернета), показываем картинку с главной.
    if (!$('.bg', ui.back)) { const l = el('div', { class: 'bg img' }); l.style.backgroundImage = 'url("assets/hero.webp")'; showLayer(l); }
    try {
      const mc = await call('art.panorama', b?.version || DEFAULT_MC);
      if (!mc || key !== shownBg) return;
      const faces = await Promise.all([0, 1, 2, 3].map(async (n) => {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.src = `versus-file://art/${mc}/${n}.png`;
        await img.decode();
        return img;
      }));
      if (key !== shownBg) return;
      const strip = unroll(faces);
      const copy = el('canvas', { width: strip.width, height: strip.height });
      copy.getContext('2d').drawImage(strip, 0, 0);
      showLayer(el('div', { class: 'bg pano' }, el('div', { class: 'strip' }, strip, copy)));
    } catch { if (key === shownBg) shownBg = ''; } // без сети попробуем при следующем открытии
    bgLoaded = true;
  }

  async function drawLogo(b) {
    const key = b?.logo ? `${b.id}/${b.logo}` : 'default';
    if (key === shownLogo) return;
    shownLogo = key;
    if (b?.logo) { ui.logo.replaceChildren(el('img', { src: artUrl(b, b.logo), alt: b.name })); return; }
    try {
      logoReady ||= call('art.logo');
      await logoReady;
      if (key === shownLogo) ui.logo.replaceChildren(el('img', { class: 'px', src: 'versus-file://art/logo.png', alt: 'Minecraft' }));
    } catch {
      logoReady = null;
      if (key === shownLogo) { shownLogo = ''; ui.logo.replaceChildren(el('img', { src: 'assets/logo.svg', alt: '' })); }
    }
  }

  // ---------- страница ----------
  function render() {
    if (!ui) {
      ui = { back: el('div'), logo: el('div', { class: 'biglogo' }), row: el('div', { class: 'rowb' }), cap: el('div', { class: 'cap' }), tools: el('div', { class: 'tools' }), fill: el('i'), text: el('span'), sub: el('small') };
      ui.play = el('button', { class: 'glass', onclick: guard(() => pressPlay({ build: current().id })) }, ui.fill, ui.text, ui.sub);
      ui.row.addEventListener('wheel', (e) => { if (!e.deltaX) ui.row.scrollLeft += e.deltaY; }, { passive: true });
      $('#builds').append(ui.back, el('div', { class: 'veil' }), el('div', { class: 'front' }, ui.logo, el('div', { class: 'mid' }, ui.row), ui.cap, ui.play, ui.tools));
    }
    const b = current();
    drawBackground(b);
    drawLogo(b);
    const scroll = ui.row.scrollLeft;
    const known = new Set($$('.bld', ui.row).map((x) => x.dataset.id));
    ui.row.replaceChildren(...cfg.builds.map((x) => el('button', { class: `bld${x === b ? ' cur' : ''}`, 'data-id': x.id, 'aria-pressed': String(x === b), style: known.has(x.id) ? 'animation:none' : '', onclick: guard(async () => { if (x.id !== cfg.buildId) await set({ buildId: x.id }); }) },
      el('span', { class: 'sq' }, iconImg(x)), el('b', {}, document.createTextNode(x.name)))),
    el('button', { class: 'bld add', 'data-id': 'add', style: known.has('add') ? 'animation:none' : '', onclick: () => edit(null) }, el('span', { class: 'sq' }, '+'), el('b', {}, 'Создать')),
    el('button', { class: 'bld add', 'data-id': 'open', style: known.has('open') ? 'animation:none' : '', onclick: guard(() => receive()) }, el('span', { class: 'sq', html: icon('folder') }), el('b', {}, 'Открыть файл')));
    ui.row.scrollLeft = scroll;
    $('.cur', ui.row)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    ui.play.style.display = b ? '' : 'none';
    if (!b) {
      ui.cap.replaceChildren(el('h2', {}, 'Создай первую сборку'), el('p', {}, 'Выбери версию, добавь моды и свой фон.'));
      ui.tools.replaceChildren(btn('Создать сборку', () => edit(null), 'pri'));
      return;
    }
    const info = el('small');
    const drawInfo = () => { const what = b.loader ? `${loaderName(b.loader)} · модов: ${counts[b.id] ?? 0}` : 'Без модов'; info.textContent = `Minecraft ${b.version} · ${t(what)}${played(cfg.playtime[b.id]) ? ` · ${t(`в игре ${played(cfg.playtime[b.id])}`)}` : ''}`; };
    drawInfo();
    ui.cap.replaceChildren(...[el('h2', {}, document.createTextNode(b.name)), b.caption && el('p', {}, document.createTextNode(b.caption)), info].filter(Boolean));
    ui.tools.replaceChildren(btn('Моды', () => window.openMods(b.id)), btn('Ресурспаки', () => window.openPacks(b.id)), btn('Шейдеры', () => window.openShaders(b.id)), btn('Изменить', () => edit(b)), btn('Папка', guard(() => call('folder', { kind: 'game', build: b.id }))), btn('Поделиться', guard(() => share(b))), btn('Удалить', () => remove(b), 'bad'));
    if (!SHOT) call('mods.list', { build: b.id }).then((l) => { counts[b.id] = l.filter((m) => m.enabled).length; drawInfo(); }, () => {});
    showPhase();
  }

  /** Состояние запуска общее с главной: здесь только показываем его на прозрачной кнопке. */
  function showPhase(k = 0, text = '') {
    if (!ui) return;
    const s = phase.state;
    ui.text.textContent = t(s === 'preparing' ? 'Отменить' : s === 'running' ? 'Игра запущена' : 'Играть');
    ui.sub.textContent = t(s === 'preparing' ? text || phase.stage : s === 'running' ? 'Нажми, чтобы закрыть' : '');
    ui.sub.style.display = s === 'idle' ? 'none' : '';
    ui.fill.style.transform = `scaleX(${s === 'preparing' ? Math.min(1, k) : 0})`;
  }

  function remove(b) {
    modal({
      title: `Удалить сборку «${b.name}»?`, body: el('p', {}, 'Сборка вместе с её мирами и модами переместится в корзину Windows.'),
      foot: [btn('Отмена', closeModal), btn('Удалить', guard(async () => { cfg = await call('builds.remove', b.id); closeModal(); go(page); toast('Сборка перемещена в корзину.'); }), 'bad')],
    });
  }

  async function share(b) {
    const r = await call('builds.export', b.id);
    if (!r) return;
    toast(`Сборка сохранена в «${r.file}». Отправь этот файл другу.`);
    if (r.own.length) toast(`Свои моды в файл не входят: ${r.own.join(', ')}.`, 'error');
  }

  /** Сборка от друга: создаём такую же и ставим моды из каталога. */
  async function receive(file) {
    const r = await call('builds.import', file);
    if (!r) return;
    cfg = r.config;
    go('builds');
    if (!r.mods.length) return toast(`Сборка «${r.build.name}» добавлена.`);
    toast(`Сборка «${r.build.name}» добавлена, ставлю моды: ${r.mods.length}…`);
    const x = await call('builds.installAll', { id: r.build.id, mods: r.mods });
    toast(`Моды установлены: ${x.done}.`);
    if (x.missing.length) toast(`Не нашлись: ${x.missing.join(', ')}.`, 'error');
    if (page === 'builds') render();
  }
  window.receiveBuild = receive;

  // ---------- создание и изменение ----------
  async function edit(b) {
    if (!versions.length) versions = await call('versions').catch(() => []);
    const d = { id: b?.id, name: b?.name || '', caption: b?.caption || '', version: b?.version || DEFAULT_MC, loader: b ? b.loader : 'fabric', icon: b?.icon ?? null, logo: b?.logo ?? null, background: b?.background ?? null };
    const field = (label, node, wide) => el('div', { class: `field${wide ? ' wide2' : ''}` }, el('span', {}, label), node);
    const name = el('input', { type: 'text', value: d.name, maxLength: 32, 'aria-label': 'Название сборки' });
    const caption = el('input', { type: 'text', value: d.caption, maxLength: 80, placeholder: 'Необязательно, например «Выживание с друзьями»', 'aria-label': 'Подпись' });
    const err = el('div', { class: 'err wide2' });
    const ids = versions.filter((v) => v.type === 'release' || (cfg.snapshots && v.type === 'snapshot') || v.id === d.version).map((v) => v.id);
    if (!ids.includes(d.version)) ids.unshift(d.version);
    const version = el('select', { 'aria-label': 'Версия Minecraft', onchange: (e) => { d.version = e.target.value; if (d.loader === 'fabric' && !atLeast(d.version, '1.14')) d.loader = 'forge'; drawLoaders(); } }, ids.map((id) => el('option', { value: id }, id)));
    version.value = d.version;

    const loaders = el('div', { class: 'seg' });
    const drawLoaders = () => loaders.replaceChildren(...LOADERS.map(([v, n]) => el('button', { class: d.loader === v ? 'on' : '', disabled: v === 'fabric' && !atLeast(d.version, '1.14'), onclick: () => { d.loader = v; drawLoaders(); } }, n)));
    drawLoaders();

    const pick = (kind, done) => guard(async () => { const v = await call('builds.pick'); if (v) { d[kind] = v; done(); } });
    const icons = el('div', { class: 'presets' });
    const drawIcons = () => {
      const own = d.icon && !d.icon.startsWith('preset:');
      const one = (v) => el('button', { class: d.icon === v ? 'on' : '', 'aria-label': 'Иконка', onclick: () => { d.icon = v; drawIcons(); } }, iconImg(b, v));
      icons.replaceChildren(...[one(null), ...PRESETS.map((p) => one(`preset:${p}`)), own && one(d.icon), el('button', { class: 'up', 'aria-label': 'Своя картинка', title: t('Своя картинка'), onclick: pick('icon', drawIcons) }, '+')].filter(Boolean));
    };
    drawIcons();

    const artPicker = (kind, none) => {
      const box = el('div', { class: 'artpick' });
      const draw = () => {
        const prev = el('div', { class: `prev${kind === 'logo' ? ' fit' : ''}` }, d[kind] ? '' : none);
        if (d[kind]) prev.style.backgroundImage = `url("${artUrl(b, d[kind])}")`;
        box.replaceChildren(...[prev, btn('Выбрать картинку', pick(kind, draw)), d[kind] && btn('Убрать', () => { d[kind] = null; draw(); })].filter(Boolean));
      };
      draw();
      return box;
    };

    const save = btn(b ? 'Сохранить' : 'Создать', async () => {
      save.disabled = true;
      err.textContent = '';
      try {
        const r = await call('builds.save', { ...d, name: name.value, caption: caption.value });
        cfg = r.config;
        closeModal();
        if (page === 'builds') render(); else go('builds');
        if (!b) return toast(`Сборка «${r.build.name}» создана. Добавь моды из каталога.`);
        toast('Сборка сохранена.');
        if (b.version !== d.version || b.loader !== d.loader) await migrate(r.build, b);
      } catch (e) { err.textContent = t(e.message); } finally { save.disabled = false; }
    }, 'pri');
    modal({
      title: b ? 'Изменить сборку' : 'Новая сборка', wide: true,
      body: el('div', { class: 'bform' }, field('Название сборки', name), field('Подпись', caption), field('Версия Minecraft', version), field('Загрузчик модов', loaders), field('Иконка', icons, true),
        field('Фон', artPicker('background', 'Обычный фон Minecraft')), field('Логотип', artPicker('logo', 'Обычный логотип Minecraft')), err),
      foot: [btn('Отмена', closeModal), save],
    });
    name.focus();
  }

  /** Версия или загрузчик сменились: старые моды не подойдут, ставим их заново под новую версию. */
  async function migrate(b, from) {
    const saved = await call('worlds.backupAll', b.id).catch(() => 0);
    if (saved) toast(`Перед сменой версии сохранил копии миров: ${saved}.`);
    if (!b.loader || !(counts[b.id] > 0)) return;
    toast(`Подбираю моды для ${b.version}…`);
    try {
      const r = await call('builds.migrate', { id: b.id, from: { version: from.version, loader: from.loader } });
      if (r.done) toast(`Моды перенесены: ${r.done}.`);
      if (r.missing.length) toast(`Для новой версии нет: ${r.missing.join(', ')}.`, 'error');
      if (page === 'builds') render();
    } catch (e) { toast(e.message, 'error'); }
  }

  window.renderBuilds = render;
  window.buildsPhase = showPhase;
  window.buildsReady = async () => { for (let i = 0; i < 80 && !(bgLoaded && $('.biglogo img')); i++) await new Promise((r) => setTimeout(r, 250)); };
  // Пример для снимка экрана: на диск ничего не пишется.
  window.demoBuilds = () => {
    const x = (id, name, icon, version, loader, caption = '') => ({ id, name, icon, version, loader, caption, logo: null, background: null });
    cfg.builds = [x('a', 'Выживание', 'preset:crossed-swords', '1.21.11', 'fabric', 'С друзьями на всё лето'), x('b', 'Магия', 'preset:wizard-hat', '1.20.1', 'forge'), x('c', 'Строительство', null, '1.21.11', 'fabric'), x('d', 'Приключения', 'preset:backpack', '1.20.4', 'fabric')];
    cfg.buildId = 'a';
    counts.a = 24;
  };
})();

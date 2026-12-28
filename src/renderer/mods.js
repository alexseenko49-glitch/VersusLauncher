'use strict';
// Вкладки «Моды» и «Ресурспаки»: каталог Modrinth с установкой в один клик и список установленного.
(() => {
  const MOD = {
    page: 'mods', ext: 'jar', icon: 'puzzle', title: 'Каталог модов', mine: 'Мои моды', hint: 'Название мода, например Sodium', drop: 'Перетащи сюда свои .jar-файлы', wrong: 'Нужны файлы .jar', link: 'mod',
    cats: [['optimization', 'Оптимизация'], ['utility', 'Полезное'], ['adventure', 'Приключения'], ['worldgen', 'Генерация мира'], ['mobs', 'Мобы'], ['decoration', 'Декор'], ['equipment', 'Снаряжение'], ['magic', 'Магия'], ['technology', 'Технологии'], ['storage', 'Хранение'], ['transportation', 'Транспорт'], ['food', 'Еда'], ['game-mechanics', 'Механики'], ['library', 'Библиотеки']],
  };
  const PACK = {
    page: 'packs', ext: 'zip', icon: 'image', title: 'Каталог ресурспаков', mine: 'Мои ресурспаки', hint: 'Название ресурспака, например Faithful', drop: 'Перетащи сюда свои ресурспаки (.zip)', wrong: 'Нужны файлы .zip', link: 'resourcepack', isPack: true,
    cats: [['vanilla-like', 'Как в оригинале'], ['realistic', 'Реализм'], ['simplistic', 'Минимализм'], ['themed', 'Тематические'], ['tweaks', 'Улучшения'], ['16x', '16x'], ['32x', '32x'], ['64x', '64x'], ['128x', '128x'], ['256x', '256x'], ['512x+', '512x+'], ['gui', 'Интерфейс'], ['blocks', 'Блоки'], ['items', 'Предметы'], ['entities', 'Существа'], ['environment', 'Небо и природа'], ['combat', 'Для PvP'], ['decoration', 'Декор'], ['audio', 'Звуки'], ['fonts', 'Шрифты'], ['cursed', 'Странные']],
  };

  const SHADER = {
    page: 'shaders', ext: 'zip', icon: 'sun', title: 'Каталог шейдеров', mine: 'Мои шейдеры', hint: 'Название шейдера, например Complementary', drop: 'Перетащи сюда свои шейдеры (.zip)', wrong: 'Нужны файлы .zip', link: 'shader', isShader: true,
    cats: [['potato', 'Для слабых ПК'], ['low', 'Лёгкие'], ['medium', 'Средние'], ['high', 'Тяжёлые'], ['screenshot', 'Для скриншотов'], ['vanilla-like', 'Как в оригинале'], ['semi-realistic', 'Полуреализм'], ['realistic', 'Реализм'], ['fantasy', 'Фэнтези'], ['cartoon', 'Мультяшные'], ['shadows', 'Тени'], ['reflections', 'Отражения'], ['atmosphere', 'Небо и туман'], ['bloom', 'Свечение'], ['colored-lighting', 'Цветной свет'], ['foliage', 'Растения'], ['path-tracing', 'Трассировка лучей'], ['cursed', 'Странные']],
  };

function catalog(K) {
  const SORTS = [['downloads', 'Популярные'], ['relevance', 'По совпадению'], ['follows', 'Любимые'], ['updated', 'Недавно обновлённые'], ['newest', 'Новые']];
  const CATS = K.cats;
  const catName = Object.fromEntries(CATS);
  let tab = 'catalog';
  let query = '';
  let sort = 'downloads';
  let category = null;
  let hits = [];
  let total = 0;
  let status = ''; // loading | error | ''
  let error = '';
  let seq = 0;
  let timer;
  let loadedFor = '';
  let installed = [];
  let shell; // постоянная часть страницы: поле поиска не теряет фокус при обновлении списка
  const working = new Set(); // ключи «версия-загрузчик-мод», которые ставятся прямо сейчас

  let buildId = null; // null — обычная игра, иначе моды ставятся в сборку
  const cur = () => cfg.builds.find((b) => b.id === buildId) || null;
  const mc = () => (cur() || cfg).version;
  const active = () => K.isPack || (K.isShader && !cur() && cfg.optifine) || !!(cur() || cfg).loader && (!!cur() || cfg.mods);
  const loader = () => (cur() || cfg).loader || (atLeast(mc(), '1.14') ? 'fabric' : 'forge');
  const about = () => (K.isPack ? `Minecraft ${mc()}` : K.isShader ? `Minecraft ${mc()} · ${engine()}` : `Minecraft ${mc()} · ${loaderName()}`);
  const engine = () => (!cur() && cfg.optifine && loader() !== 'fabric' ? 'OptiFine' : 'Iris');
  const loaderName = () => (loader() === 'forge' ? 'Forge' : 'Fabric');
  const target = () => `${buildId}-${mc()}-${K.isPack ? 'pack' : K.isShader ? engine() : loader()}`;
  const num = (n) => n.toLocaleString(cfg.lang === 'en' ? 'en-US' : 'ru-RU');
  const picture = (m) => (m.icon ? el('img', { src: m.icon, alt: '', loading: 'lazy' }) : el('i', { class: 'ph', html: icon(K.icon) }));

  /** Включает загрузчик, без которого моды не заработают. */
  async function activate() {
    if (active()) return;
    const b = cur();
    if (b) { cfg = (await call('builds.save', { ...b, loader: loader() })).config; toast(K.isShader ? 'Включил Fabric: он нужен шейдерам.' : `Включил ${loaderName()}: без загрузчика моды не работают.`); drawTop(); } else {
      if (!cfg.loader) toast(K.isShader ? 'Включил Fabric: он нужен шейдерам.' : `Включил ${loaderName()}: без загрузчика моды не работают.`);
      await set({ loader: loader(), mods: true, ...(loader() === 'fabric' && { optifine: false }) });
    }
  }

  async function refreshInstalled() {
    const key = target();
    const list = await call(`${K.page}.list`, { build: buildId });
    if (key !== target()) return;
    installed = list;
    drawTop();
    drawResults();
  }

  async function load(more = false) {
    const my = ++seq;
    if (!more) { hits = []; total = 0; loadedFor = target(); }
    status = 'loading';
    drawResults();
    try {
      const r = await call(`${K.page}.search`, { build: buildId, loader: loader(), query, sort: query && sort === 'downloads' ? 'relevance' : sort, category, offset: more ? hits.length : 0 });
      if (my !== seq) return;
      const known = new Set(hits.map((h) => h.id));
      hits = [...hits, ...r.hits.filter((h) => !known.has(h.id))];
      total = r.total;
      status = '';
    } catch (e) {
      if (my !== seq) return;
      status = 'error';
      error = e.message;
    }
    drawResults();
  }

  /** Один клик: включает загрузчик и моды, если нужно, и ставит мод с зависимостями. */
  async function install(m) {
    const build = buildId;
    const key = `${target()}-${m.id}`;
    if (working.has(key)) return;
    working.add(key);
    try {
      drawResults();
      if (K.isShader && loader() === 'forge' && engine() === 'Iris') throw new Error('Сейчас включён Forge. Шейдерам нужен Fabric или OptiFine.');
      await activate();
      const done = await call(`${K.page}.install`, { build, id: m.id });
      if (K.isShader) {
        if (done.added.length) toast(`Поставил всё нужное для шейдеров: ${done.added.join(', ')}.`);
        toast(`${done.title} установлен и включён.`);
        return;
      }
      if (K.isPack) {
        toast(done.enabled ? `${done.title} установлен и включён.` : `${done.title} установлен. Включи его в настройках игры: «Наборы ресурсов».`);
        if (done.needs.length) toast(`Этому ресурспаку нужны моды: ${done.needs.join(', ')}.`, 'error');
        return;
      }
      toast(done.length > 1 ? `${m.title} установлен вместе с зависимостями (${done.length - 1}).` : `${m.title} установлен.`);
      if (phase.state === 'running') toast('Мод заработает после перезапуска игры.');
    } catch (e) {
      toast(e.message, 'error');
    } finally {
      working.delete(key);
      await refreshInstalled();
    }
  }

  function installButton(m) {
    const has = installed.some((x) => x.id === m.id);
    const busy = working.has(`${target()}-${m.id}`);
    const b = btn(has ? 'Установлен' : busy ? 'Ставлю…' : 'Установить', (e) => { e.stopPropagation(); install(m); }, has ? 'done' : busy ? 'pri work' : 'pri');
    b.disabled = has || busy;
    return b;
  }

  const card = (m, i) => el('div', { class: `mcard${installed.some((x) => x.id === m.id) ? ' has' : ''}`, 'data-id': m.id, tabIndex: 0, style: `animation-delay:${Math.min(i % 24, 12) * 25}ms`, onclick: () => open(m), onkeydown: (e) => { if (e.key === 'Enter' && e.target === e.currentTarget) open(m); } },
    picture(m), el('b', {}, m.title), el('p', {}, m.text),
    el('div', { class: 'bot' }, el('small', {}, `${m.author} · ${num(m.downloads)} загрузок`), installButton(m)));

  function open(m) {
    const extra = el('div');
    modal({
      title: m.title, wide: true,
      body: el('div', {}, el('p', {}, m.text), el('div', { class: 'facts' }, [`Автор: ${m.author}`, `Скачиваний: ${num(m.downloads)}`, `Обновлён: ${date(m.updated)}`, ...m.categories.map((c) => catName[c])].map((x) => el('span', { class: 'tag' }, x))), extra),
      foot: [btn('Открыть на Modrinth', guard(() => call('link', `https://modrinth.com/${K.link}/${m.slug}`))), btn('Закрыть', closeModal),
        ...(installed.some((x) => x.id === m.id) ? [] : [btn('Установить', () => { closeModal(); install(m); }, 'pri')])],
    });
    call('mods.details', m.id).then((d) => {
      if (d.gallery.length) extra.append(el('div', { class: 'gal' }, d.gallery.map((g) => el('img', { src: g.url, alt: g.title, loading: 'lazy' }))));
    }, () => {}); // картинки необязательны
  }

  function pickTarget() {
    const sel = el('select', { 'aria-label': 'Куда устанавливать', onchange: (e) => { buildId = e.target.value || null; render(); } }, el('option', { value: '' }, 'Обычная игра'), cfg.builds.map((b) => el('option', { value: b.id }, document.createTextNode(b.name))));
    sel.value = buildId || '';
    return sel;
  }

  function drawTop() {
    if (!shell) return;
    shell.top.replaceChildren(...[el('h2', {}, tab === 'catalog' ? K.title : K.mine), el('span', { class: 'target' }, about()), cfg.builds.length > 0 && pickTarget(),
      el('div', { class: 'tabs' }, [['catalog', 'Каталог'], ['mine', `${t(K.mine)} (${installed.length})`]].map(([id, name]) => el('button', { class: id === tab ? 'on' : '', onclick: () => { tab = id; render(); } }, name)))].filter(Boolean));
    shell.filters.style.display = tab === 'catalog' ? '' : 'none';
    shell.cats.replaceChildren(...[[null, 'Все категории'], ...CATS].map(([id, name]) => el('button', { class: id === category ? 'on' : '', onclick: () => { category = id; drawTop(); load(); } }, name)));
  }

  function drawResults() {
    if (!shell) return;
    const box = shell.results;
    const y = box.scrollTop;
    box.classList.toggle('mine', tab === 'mine');
    if (tab === 'mine') { drawMine(box); return; }
    const kids = [];
    if (hits.length) kids.push(el('div', { class: 'mgrid' }, hits.map(card)));
    if (status === 'loading') kids.push(el('div', { class: 'empty' }, 'Загружаю…'));
    else if (status === 'error') kids.push(el('div', { class: 'empty' }, `Каталог не загрузился: ${error}`), btn('Повторить', () => load(hits.length > 0), 'more'));
    else if (!hits.length) kids.push(el('div', { class: 'empty' }, `Для ${mc()} ничего не нашлось. Попробуй другой запрос или категорию.`));
    else if (hits.length < total) kids.push(btn('Показать ещё', () => load(true), 'more'));
    // Анимация появления нужна только новым карточкам.
    const seen = new Set($$('.mcard', box).map((c) => c.dataset.id));
    box.replaceChildren(...kids);
    for (const c of $$('.mcard', box)) if (seen.has(c.dataset.id)) c.style.animation = 'none';
    box.scrollTop = y;
  }

  function drawMine(box) {
    const act = (cmd, m) => guard(async () => { await call(cmd, { build: buildId, file: m.file }); await refreshInstalled(); });
    const drop = el('div', { class: 'drop' }, K.drop);
    drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', guard(async (e) => {
      e.preventDefault(); drop.classList.remove('over');
      const paths = [...e.dataTransfer.files].map((f) => window.versus.pathOf(f)).filter((p) => p.toLowerCase().endsWith(`.${K.ext}`));
      if (!paths.length) return toast(K.wrong, 'error');
      await call(`${K.page}.add`, { build: buildId, paths });
      await activate();
      toast(`Добавлено: ${paths.length}`);
      await refreshInstalled();
    }));
    box.replaceChildren(...[
      installed.length > 0 && !active() && el('div', { class: 'notice' }, el('span', {}, K.isShader ? 'Шейдерам нужен Fabric, сейчас он выключен.' : 'Моды выключены, игра запустится без них.'), btn(K.isShader ? 'Включить Fabric' : 'Включить моды', guard(async () => { await activate(); await refreshInstalled(); }))),
      el('div', { class: 'row', style: 'margin-bottom:14px' }, btn('Добавить файл', guard(async () => { if (await call(`${K.page}.pick`, { build: buildId })) await activate(); await refreshInstalled(); })), btn('Открыть папку', guard(() => call('folder', { kind: K.page, build: buildId })))),
      drop,
      K.isShader && installed.length > 0 && el('p', { class: 'tip' }, 'Работает один шейдер. Если игра тормозит, выбери вариант полегче или выключи его.'),
      K.isPack && installed.length > 1 && el('p', { class: 'tip' }, 'Верхние ресурспаки перекрывают нижние.'),
      ...(installed.length ? installed.map((m, n) => el('div', { class: 'mod' }, picture(m), el('div', {}, el('b', {}, m.name), el('small', {}, m.enabled ? 'Включён' : 'Выключен')),
        K.isPack && m.enabled && n > 0 && btn('Выше', act('packs.up', m)),
        el('button', { class: `sw${m.enabled ? ' on' : ''}`, role: 'switch', 'aria-checked': String(m.enabled), 'aria-label': 'Включить или выключить', onclick: act(`${K.page}.toggle`, m) }), btn('Удалить', act(`${K.page}.remove`, m), 'bad')))
        : [el('div', { class: 'empty' }, 'Пока пусто. Загляни в каталог.'), btn('Открыть каталог', () => { tab = 'catalog'; render(); }, 'pri')]),
    ].filter(Boolean));
  }

  let shownFor = '';
  function render() {
    if (buildId && !cur()) buildId = null;
    // Поле поиска и список сортировки создаём заново только при смене языка.
    if (!shell || shell.lang !== cfg.lang) {
      const input = el('input', { type: 'text', value: query, placeholder: K.hint, oninput: (e) => { query = e.target.value.trim(); clearTimeout(timer); seq++; timer = setTimeout(load, 350); } });
      const sel = el('select', { 'aria-label': 'Сортировка', onchange: (e) => { sort = e.target.value; load(); } }, SORTS.map(([v, name]) => el('option', { value: v }, name)));
      sel.value = sort;
      shell = { lang: cfg.lang, top: el('div', { class: 'top' }), cats: el('div', { class: 'cats' }), results: el('div', { class: 'results' }) };
      shell.filters = el('div', {}, el('div', { class: 'search' }, input, sel), shell.cats);
      $(`#${K.page}`).replaceChildren(shell.top, shell.filters, shell.results);
    }
    drawTop();
    drawResults();
    if (tab === 'catalog' && loadedFor !== target()) load();
    if (shownFor !== `${target()}-${cfg.profileId}`) { shownFor = `${target()}-${cfg.profileId}`; installed = []; }
    guard(refreshInstalled)();
  }

  return {
    render,
    /** Открыть для сборки (или для обычной игры, если id пустой). */
    open: (id, where = 'catalog') => { buildId = id || null; tab = where; go(K.page); },
    ready: async () => { for (let i = 0; i < 60 && (status === 'loading' || !hits.length); i++) await new Promise((r) => setTimeout(r, 250)); },
  };
}

  const mods = catalog(MOD);
  const packs = catalog(PACK);
  const shaders = catalog(SHADER);
  window.renderMods = mods.render;
  window.openMods = mods.open;
  window.modsReady = mods.ready;
  window.renderPacks = packs.render;
  window.openPacks = packs.open;
  window.packsReady = packs.ready;
  window.renderShaders = shaders.render;
  window.openShaders = shaders.open;
  window.shadersReady = shaders.ready;
})();

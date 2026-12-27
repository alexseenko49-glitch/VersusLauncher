'use strict';
// Вкладка «Моды»: каталог Modrinth с установкой в один клик и список установленных модов.
(() => {
  const SORTS = [['downloads', 'Популярные'], ['relevance', 'По совпадению'], ['follows', 'Любимые'], ['updated', 'Недавно обновлённые'], ['newest', 'Новые']];
  const CATS = [['optimization', 'Оптимизация'], ['utility', 'Полезное'], ['adventure', 'Приключения'], ['worldgen', 'Генерация мира'], ['mobs', 'Мобы'], ['decoration', 'Декор'], ['equipment', 'Снаряжение'], ['magic', 'Магия'], ['technology', 'Технологии'], ['storage', 'Хранение'], ['transportation', 'Транспорт'], ['food', 'Еда'], ['game-mechanics', 'Механики'], ['library', 'Библиотеки']];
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
  const active = () => !!(cur() || cfg).loader && (!!cur() || cfg.mods);
  const loader = () => (cur() || cfg).loader || (atLeast(mc(), '1.14') ? 'fabric' : 'forge');
  const loaderName = () => (loader() === 'forge' ? 'Forge' : 'Fabric');
  const target = () => `${buildId}-${mc()}-${loader()}`;
  const num = (n) => n.toLocaleString(cfg.lang === 'en' ? 'en-US' : 'ru-RU');
  const picture = (m) => (m.icon ? el('img', { src: m.icon, alt: '', loading: 'lazy' }) : el('i', { class: 'ph', html: icon('puzzle') }));

  /** Включает загрузчик, без которого моды не заработают. */
  async function activate() {
    if (active()) return;
    const b = cur();
    if (b) { cfg = (await call('builds.save', { ...b, loader: loader() })).config; toast(`Включил ${loaderName()}: без загрузчика моды не работают.`); drawTop(); } else {
      if (!cfg.loader) toast(`Включил ${loaderName()}: без загрузчика моды не работают.`);
      await set({ loader: loader(), mods: true, ...(loader() === 'fabric' && { optifine: false }) });
    }
  }

  async function refreshInstalled() {
    const key = target();
    const list = await call('mods.list', { build: buildId });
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
      const r = await call('mods.search', { build: buildId, loader: loader(), query, sort: query && sort === 'downloads' ? 'relevance' : sort, category, offset: more ? hits.length : 0 });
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
      await activate();
      const done = await call('mods.install', { build, id: m.id });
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
      foot: [btn('Открыть на Modrinth', guard(() => call('link', `https://modrinth.com/mod/${m.slug}`))), btn('Закрыть', closeModal),
        ...(installed.some((x) => x.id === m.id) ? [] : [btn('Установить', () => { closeModal(); install(m); }, 'pri')])],
    });
    call('mods.details', m.id).then((d) => {
      if (d.gallery.length) extra.append(el('div', { class: 'gal' }, d.gallery.map((g) => el('img', { src: g.url, alt: g.title, loading: 'lazy' }))));
    }, () => {}); // картинки необязательны
  }

  function pickTarget() {
    const sel = el('select', { 'aria-label': 'Куда ставить моды', onchange: (e) => { buildId = e.target.value || null; render(); } }, el('option', { value: '' }, 'Обычная игра'), cfg.builds.map((b) => el('option', { value: b.id }, document.createTextNode(b.name))));
    sel.value = buildId || '';
    return sel;
  }

  function drawTop() {
    if (!shell) return;
    shell.top.replaceChildren(...[el('h2', {}, tab === 'catalog' ? 'Каталог модов' : 'Мои моды'), el('span', { class: 'target' }, `Minecraft ${mc()} · ${loaderName()}`), cfg.builds.length > 0 && pickTarget(),
      el('div', { class: 'tabs' }, [['catalog', 'Каталог'], ['mine', `Мои моды (${installed.length})`]].map(([id, name]) => el('button', { class: id === tab ? 'on' : '', onclick: () => { tab = id; render(); } }, name)))].filter(Boolean));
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
    else if (!hits.length) kids.push(el('div', { class: 'empty' }, `Для ${mc()} (${loaderName()}) ничего не нашлось. Попробуй другой запрос или категорию.`));
    else if (hits.length < total) kids.push(btn('Показать ещё', () => load(true), 'more'));
    // Анимация появления нужна только новым карточкам.
    const seen = new Set($$('.mcard', box).map((c) => c.dataset.id));
    box.replaceChildren(...kids);
    for (const c of $$('.mcard', box)) if (seen.has(c.dataset.id)) c.style.animation = 'none';
    box.scrollTop = y;
  }

  function drawMine(box) {
    const act = (cmd, m) => guard(async () => { await call(cmd, { build: buildId, file: m.file }); await refreshInstalled(); });
    const drop = el('div', { class: 'drop' }, 'Перетащи сюда свои .jar-файлы');
    drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
    drop.addEventListener('dragleave', () => drop.classList.remove('over'));
    drop.addEventListener('drop', guard(async (e) => {
      e.preventDefault(); drop.classList.remove('over');
      const paths = [...e.dataTransfer.files].map((f) => window.versus.pathOf(f)).filter((p) => /\.jar$/i.test(p));
      if (!paths.length) return toast('Нужны файлы .jar', 'error');
      await call('mods.add', { build: buildId, paths });
      await activate();
      toast(`Модов добавлено: ${paths.length}`);
      await refreshInstalled();
    }));
    box.replaceChildren(...[
      installed.length > 0 && !active() && el('div', { class: 'notice' }, el('span', {}, 'Моды выключены, игра запустится без них.'), btn('Включить моды', guard(async () => { await activate(); await refreshInstalled(); }))),
      el('div', { class: 'row', style: 'margin-bottom:14px' }, btn('Добавить файл', guard(async () => { if (await call('mods.pick', { build: buildId })) await activate(); await refreshInstalled(); })), btn('Открыть папку', guard(() => call('folder', { kind: 'mods', build: buildId })))),
      drop,
      ...(installed.length ? installed.map((m) => el('div', { class: 'mod' }, picture(m), el('div', {}, el('b', {}, m.name), el('small', {}, m.enabled ? 'Включён' : 'Выключен')),
        el('button', { class: `sw${m.enabled ? ' on' : ''}`, role: 'switch', 'aria-checked': String(m.enabled), 'aria-label': 'Включить или выключить', onclick: act('mods.toggle', m) }), btn('Удалить', act('mods.remove', m), 'bad')))
        : [el('div', { class: 'empty' }, 'Пока пусто. Загляни в каталог.'), btn('Открыть каталог', () => { tab = 'catalog'; render(); }, 'pri')]),
    ].filter(Boolean));
  }

  let shownFor = '';
  function render() {
    if (buildId && !cur()) buildId = null;
    // Поле поиска и список сортировки создаём заново только при смене языка.
    if (!shell || shell.lang !== cfg.lang) {
      const input = el('input', { type: 'text', value: query, placeholder: 'Название мода, например Sodium', oninput: (e) => { query = e.target.value.trim(); clearTimeout(timer); seq++; timer = setTimeout(load, 350); } });
      const sel = el('select', { 'aria-label': 'Сортировка', onchange: (e) => { sort = e.target.value; load(); } }, SORTS.map(([v, name]) => el('option', { value: v }, name)));
      sel.value = sort;
      shell = { lang: cfg.lang, top: el('div', { class: 'top' }), cats: el('div', { class: 'cats' }), results: el('div', { class: 'results' }) };
      shell.filters = el('div', {}, el('div', { class: 'search' }, input, sel), shell.cats);
      $('#mods').replaceChildren(shell.top, shell.filters, shell.results);
    }
    drawTop();
    drawResults();
    if (tab === 'catalog' && loadedFor !== target()) load();
    if (shownFor !== `${target()}-${cfg.profileId}`) { shownFor = `${target()}-${cfg.profileId}`; installed = []; }
    guard(refreshInstalled)();
  }

  window.renderMods = render;
  /** Открыть каталог для сборки (или для обычной игры, если id пустой). */
  window.openMods = (id, where = 'catalog') => { buildId = id || null; tab = where; go('mods'); };
  window.modsReady = async () => { for (let i = 0; i < 60 && (status === 'loading' || !hits.length); i++) await new Promise((r) => setTimeout(r, 250)); };
})();

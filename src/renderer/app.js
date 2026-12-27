'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const FEATURED = ['1.21.11', '1.21.10', '1.21.9', '1.21.8', '1.21.7', '1.21.6', '1.21.5', '1.21.4', '1.21.3', '1.21.2', '1.21.1', '1.21', '1.20.6', '1.20.5', '1.20.4', '1.20.2', '1.19.4', '1.18.2', '1.17.1'];
const icon = (n) => `<svg><use href="#i-${n}"/></svg>`;
const SHOT = location.hash.slice(1);

let S; // состояние из главного процесса
let cfg;
let versions = [];
let newsList = [];
let phase = { state: 'idle' };

const t = (s) => (typeof s === 'string' ? window.i18n.translate(s, cfg?.lang) : s);

/** Собирает DOM без innerHTML, чтобы чужой текст (моды, новости, ники) не стал разметкой. Строки сразу переводятся. */
function el(tag, props = {}, ...kids) {
  const n = document.createElement(tag);
  for (let [k, v] of Object.entries(props)) {
    if (k === 'placeholder' || k === 'aria-label') v = t(v);
    if (k === 'class') n.className = v;
    else if (k === 'html') n.innerHTML = v; // только собственные строки
    else if (k.startsWith('on')) n.addEventListener(k.slice(2), v);
    else if (k in n && k !== 'style') n[k] = v;
    else n.setAttribute(k, v);
  }
  n.append(...kids.flat().filter((x) => x != null && x !== false).map(t));
  return n;
}

async function call(cmd, arg) {
  const r = await window.versus.call(cmd, arg);
  if (r.error) throw Object.assign(new Error(r.error), { code: r.code });
  return r.data;
}
/** Обработчик кнопки: ошибки показываем всплывашкой, а не теряем. */
const guard = (fn) => async (...a) => { try { return await fn(...a); } catch (e) { toast(e.message, 'error'); } };

function toast(text, kind = '') {
  const n = el('div', { class: `toast ${kind}` }, text);
  $('#toasts').append(n);
  setTimeout(() => { n.classList.add('out'); setTimeout(() => n.remove(), 350); }, kind === 'error' ? 7000 : 4000);
}

const profile = () => cfg.profiles.find((p) => p.id === cfg.profileId) || cfg.profiles[0];
const date = (d) => new Date(d).toLocaleDateString(cfg.lang === 'en' ? 'en-GB' : 'ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric' });
const atLeast = (v, min) => {
  const a = v.split('.').map(Number); const b = min.split('.').map(Number);
  if (a.some(Number.isNaN)) return true;
  for (let i = 0; i < 3; i++) if ((a[i] || 0) !== (b[i] || 0)) return (a[i] || 0) > (b[i] || 0);
  return true;
};

async function set(patch) {
  cfg = await call('set', patch);
  render();
}

function face(node, p) {
  // Лицо на скине — квадрат 8×8 в точке (8,8) текстуры 64×64.
  node.style.background = p.skin ? `url("${encodeURI(p.skin)}") 14.2857% 14.2857% / 800%` : '';
  return node;
}

// ---------- страницы ----------
const NAV = ['home', 'profiles', 'cosmetics', 'settings', 'about'];
const pages = { home() {}, profiles: renderProfiles, cosmetics: () => window.renderCosmetics(), settings: renderSettings, about: renderAbout, news: renderNews };
let page = 'home';
function go(name) {
  page = name;
  closeMenus();
  pages[name]();
  $$('.page').forEach((p) => p.classList.toggle('on', p.id === name));
  const i = NAV.indexOf(name);
  $$('#nav button').forEach((b, n) => b.classList.toggle('on', n === i));
  const pill = $('.nav-pill');
  pill.style.opacity = i < 0 ? 0 : 1;
  if (i >= 0) pill.style.transform = `translateY(${[0, 65, 129, 193, 257][i]}px)`;
}

// ---------- выпадающие списки ----------
const menus = [['#verSelect', '#verMenu'], ['#profSelect', '#profMenu'], ['#resSelect', '#resMenu'], ['#memSelect', '#memMenu']];
function closeMenus(except) {
  for (const [b, m] of menus) {
    if (m === except) continue;
    $(b).classList.remove('open');
    $(m).classList.remove('on');
  }
  if (except !== '#verMenu') $('.deck').classList.remove('home-dd');
}
function toggleMenu(b, m) {
  closeMenus(m);
  const on = $(m).classList.toggle('on');
  $(b).classList.toggle('open', on);
  if (m === '#verMenu') {
    $('.deck').classList.toggle('home-dd', on);
    if (on) renderVersions(false);
  }
}
const item = (label, cur, onclick, ...pre) => el('button', { class: `it${cur ? ' cur' : ''}`, role: 'option', onclick }, ...pre, label, cur && el('span', { class: 'ck', html: icon('check') }));

function renderVersions(all, query = '') {
  const m = $('#verMenu');
  const list = el('div', { class: 'list' });
  let ids = FEATURED.includes(cfg.version) ? FEATURED : [cfg.version, ...FEATURED];
  if (all) ids = versions.filter((v) => (v.type === 'release' || (cfg.snapshots && v.type === 'snapshot') || v.id === cfg.version) && v.id.includes(query.trim())).map((v) => v.id);
  for (const id of ids) {
    list.append(item(id, id === cfg.version, guard(async () => { closeMenus(); await set({ version: id }); }), el('img', { src: 'assets/block.svg', alt: '' })));
  }
  if (all && !ids.length) list.append(el('div', { class: 'empty', style: 'padding:16px 22px' }, versions.length ? 'Ничего не найдено' : 'Нет связи с Mojang'));
  m.classList.toggle('all', all);
  m.style.height = all ? '430px' : '';
  if (!all) {
    m.replaceChildren(list, el('button', { class: 'more', onclick: guard(async () => {
      if (!versions.length) versions = await call('versions');
      renderVersions(true);
      $('#verMenu input').focus();
    }) }, 'Показать ещё...'));
    list.scrollTop = Math.max(0, ($('.cur', list)?.offsetTop || 0) - 4);
  } else if (m.querySelector('input')) {
    m.querySelector('.list').replaceWith(list);
  } else {
    const inp = el('input', { type: 'text', placeholder: 'Найти версию', oninput: (e) => renderVersions(true, e.target.value) });
    m.replaceChildren(inp, list, el('button', { class: 'more', onclick: () => renderVersions(false) }, 'Меньше'));
    $('.cur', list)?.scrollIntoView({ block: 'center' });
  }
}

function fillMenu(sel, options, cur, onpick) {
  $(sel).replaceChildren(...options.map(([v, label]) => item(label, v === cur, guard(async () => { closeMenus(); await onpick(v); }))));
}

// ---------- главная ----------
const RES = [['auto', 'Авто'], ['1280x720', '1280 × 720'], ['1366x768', '1366 × 768'], ['1600x900', '1600 × 900'], ['1920x1080', '1920 × 1080'], ['2560x1440', '2560 × 1440']];
function memOptions() {
  const list = [2, 3, 4, 6, 8, 12, 16, 24, 32].filter((n) => n <= Math.max(4, S.totalGb - 1));
  if (!list.includes(cfg.memory)) list.push(cfg.memory);
  return list.sort((a, b) => a - b).map((n) => [n, `${n} ГБ`]);
}

function render() {
  applyLang();
  const p = profile();
  $('#verName').textContent = cfg.version;
  $('#profName').textContent = p.name;
  face($('#profFace'), p);
  $('#profMenu').replaceChildren(...cfg.profiles.map((x) => item(x.name, x.id === p.id, guard(async () => { closeMenus(); await set({ profileId: x.id }); }), face(el('i', { class: 'face' }), x))));
  fillMenu('#resMenu', RES, cfg.resolution, (v) => set({ resolution: v }));
  fillMenu('#memMenu', memOptions(), cfg.memory, (v) => set({ memory: v }));
  $('#resSelect span').textContent = t(RES.find(([v]) => v === cfg.resolution)?.[1]) || cfg.resolution.replace('x', ' × ');
  $('#memSelect span').textContent = t(`${cfg.memory} ГБ`);
  $('#cWindowed').checked = cfg.windowed;
  $('#cJvm').checked = cfg.jvmOn;
  $('#cForge').checked = cfg.loader === 'forge';
  $('#cFabric').checked = cfg.loader === 'fabric';
  $('#cMods').checked = cfg.mods;
  $('#cOptifine').checked = cfg.optifine;
  document.body.classList.toggle('calm', !cfg.animations || !!SHOT);
  document.body.classList.toggle('shot', !!SHOT);
  renderNewsCard();
  renderStatus();
  if (page !== 'home') pages[page]();
}

let statusSeq = 0;
async function renderStatus() {
  const extra = [cfg.loader === 'forge' && 'Forge', cfg.loader === 'fabric' && 'Fabric', cfg.optifine && 'OptiFine'].filter(Boolean);
  $('#stTitle').textContent = [`Minecraft ${cfg.version}`, ...extra].join(' + ');
  if (phase.state !== 'idle') return;
  const seq = ++statusSeq;
  const has = (await call('installed', cfg.version))[cfg.version];
  if (seq !== statusSeq || phase.state !== 'idle') return;
  const lic = profile().type === 'microsoft' ? 'лицензия' : `без лицензии, ник ${profile().nick}`;
  $('#stText').textContent = t(`${has ? 'Установлена' : 'Скачается при первом запуске'} · ${lic}`);
}

function renderNewsCard() {
  const n = newsList.find((x) => x.version === cfg.version);
  const v = versions.find((x) => x.id === cfg.version);
  const def = cfg.version === '1.20.4';
  $('#newsBody h4').textContent = `Minecraft ${cfg.version}`;
  $('#newsBody p').textContent = def ? t('Исправления ошибок и улучшения производительности!') : n?.text || t('Официальная версия Minecraft: Java Edition.');
  $('#newsBody time').textContent = def ? '24.05.2024' : v ? date(v.date) : n ? date(n.date) : '';
  const img = $('#newsBody img');
  const src = !def && n?.image ? n.image : 'assets/news.webp';
  if (img.getAttribute('src') !== src) img.src = src;
  img.onerror = () => { img.onerror = null; img.src = 'assets/news.webp'; };
}

const isUnder = (min) => !atLeast(cfg.version, min);
const loaderBox = (name) => guard(async (e) => {
  const on = e.target.checked;
  if (!on) return set({ loader: null, ...(cfg.mods && { mods: false }) });
  if (name === 'fabric' && isUnder('1.14')) { render(); return toast('Fabric работает с версии 1.14. Для этой версии выбери Forge.', 'error'); }
  const patch = { loader: name };
  if (name === 'fabric' && cfg.optifine) { patch.optifine = false; toast('OptiFine выключен: он не работает с Fabric.'); }
  await set(patch);
});

async function modsBox(e) {
  if (!e.target.checked) return set({ mods: false });
  await enableMods();
  openMods();
}
async function enableMods() {
  const patch = { mods: true };
  if (!cfg.loader) {
    patch.loader = isUnder('1.14') || cfg.optifine ? 'forge' : 'fabric';
    toast(`Включил ${patch.loader === 'forge' ? 'Forge' : 'Fabric'}: без загрузчика моды не работают.`);
  }
  await set(patch);
}

async function optifineBox(e) {
  if (!e.target.checked) return set({ optifine: false });
  const patch = { optifine: true };
  if (cfg.loader === 'fabric') { patch.loader = null; patch.mods = false; toast('Fabric выключен: он не работает с OptiFine.'); }
  await set(patch);
  if (!(await call('optifine.has'))) askOptiFine();
}
function askOptiFine() {
  modal({
    title: `Скачать OptiFine для ${cfg.version}`,
    body: el('div', {}, el('p', {}, `Откроется официальный сайт OptiFine. Найди версию ${cfg.version}, нажми «Mirror», затем «Download» — файл попадёт в лаунчер автоматически.`), el('p', {}, 'Если нужной версии в списке нет, OptiFine для неё ещё не вышел.')),
    foot: [
      btn('Не сейчас', guard(async () => { closeModal(); await set({ optifine: false }); })),
      btn('Открыть сайт', guard(async () => { closeModal(); await call('optifine.get'); }), 'pri'),
    ],
  });
}

// ---------- запуск ----------
async function pressPlay() {
  if (phase.state === 'preparing') return call('cancel');
  if (phase.state === 'running') {
    return modal({ title: 'Закрыть игру?', body: el('p', {}, 'Несохранённый прогресс может потеряться. Лучше выйти через меню самой игры.'), foot: [btn('Отмена', closeModal), btn('Закрыть игру', () => { closeModal(); call('stop'); }, 'bad')] });
  }
  if (cfg.optifine && !(await call('optifine.has'))) return askOptiFine();
  if (profile().type === 'offline' && !cfg.offlineNoticeHidden) return offlineNotice();
  return start();
}

async function start(opts) {
  try {
    await call('play', opts);
  } catch (e) {
    if (e.code === 'RELOGIN') {
      modal({ title: 'Войди в аккаунт ещё раз', body: el('p', {}, e.message), foot: [btn('Отмена', closeModal), btn('Войти в Microsoft', () => { closeModal(); login(); }, 'pri')] });
    } else {
      modal({ title: 'Не получилось запустить', body: el('div', { class: 'log' }, e.message), foot: [btn('Закрыть', closeModal), btn('Повторить', () => { closeModal(); start(opts); }, 'pri')] });
    }
  }
}

function offlineNotice() {
  const p = profile();
  const nick = el('input', { type: 'text', value: p.nick, maxLength: 16 });
  const hide = el('input', { type: 'checkbox' });
  const err = el('div', { class: 'err' });
  modal({
    title: 'Игра без лицензии',
    body: el('div', {},
      el('div', { class: 'warnbox' }, 'Играть без лицензии — не очень хорошо: разработчики не получают денег за свою работу. На официальные серверы и в Realms зайти не получится, скина тоже не будет. Если игра нравится — лучше купи её.'),
      el('label', { class: 'field' }, el('span', {}, 'Твой ник'), nick), err,
      el('label', { class: 'chk' }, hide, el('i', { html: icon('check') }), 'Больше не показывать')),
    foot: [
      btn('Купить игру', guard(() => call('link', 'https://www.minecraft.net/ru-ru/store/minecraft-java-bedrock-edition-pc'))),
      btn('Играть без лицензии', async () => {
        try { cfg = await call('profile.save', { id: p.id, name: p.name, nick: nick.value.trim() }); } catch (e) { err.textContent = t(e.message); return; }
        closeModal();
        await set({ offlineNoticeHidden: hide.checked });
        start();
      }),
      btn('Войти в Microsoft', () => { closeModal(); login(); }, 'pri'),
    ],
  });
}

const login = guard(async () => {
  cfg = await call('login');
  render();
  toast(`Привет, ${profile().nick}! Лицензия подключена.`);
});

const mb = (n) => (n / 1048576).toFixed(n < 1e7 ? 1 : 0);
window.versus.on('game', (d) => {
  phase = d;
  const b = $('#play');
  b.classList.toggle('busy', d.state === 'preparing');
  b.classList.toggle('run', d.state === 'running');
  $('#bar').classList.toggle('on', d.state === 'preparing');
  if (d.state === 'preparing') {
    $('#playText').textContent = t('Отменить');
    $('#playSub').textContent = $('#stText').textContent = t(d.stage);
    bar(0);
  } else if (d.state === 'running') {
    $('#playText').textContent = t('Игра запущена');
    $('#playSub').textContent = t('Нажми, чтобы закрыть');
    $('#stText').textContent = t('Игра запущена');
  } else {
    $('#playText').textContent = t('Играть');
    bar(0);
    renderStatus();
    if (d.crash) showCrash(d.crash);
  }
});
function bar(k) { $('.play .fill').style.transform = $('#bar i').style.transform = `scaleX(${k})`; }
window.versus.on('progress', (p) => {
  if (phase.state !== 'preparing' || !p.total) return;
  bar(Math.min(1, p.done / p.total));
  const text = p.steps ? `${phase.stage}: шаг ${p.done + 1} из ${p.total}` : `${phase.stage}: ${mb(p.done)} из ${mb(p.total)} МБ`;
  $('#playSub').textContent = $('#stText').textContent = t(text);
});
window.versus.on('toast', (t) => toast(t.text, t.kind));
window.versus.on('optifine', guard(async (d) => {
  if (d.ready) { await set({ optifine: true }); toast('OptiFine скачан. Можно играть!'); } else toast(`Это OptiFine для ${d.mc}, а выбрана версия ${cfg.version}.`, 'error');
}));

function showCrash(c) {
  modal({
    title: 'Игра закрылась с ошибкой',
    body: el('div', {}, el('p', {}, c.hint), el('div', { class: 'log' }, c.tail || `Код ${c.code}`)),
    foot: [btn('Открыть журнал', guard(() => call('folder', 'logs'))), btn('Понятно', closeModal, 'pri')],
  });
}

// ---------- окна ----------
const btn = (label, onclick, kind = '') => el('button', { class: `btn p ${kind}`, onclick }, label);
let modalLocked = false;
function modal({ title, body, foot = [], wide, lock }) {
  modalLocked = !!lock;
  const box = el('div', { class: `box${wide ? ' wide' : ''}`, role: 'dialog' }, el('h2', {}, title), el('div', { class: 'body' }, body), el('div', { class: 'foot' }, foot));
  $('#modal').replaceChildren(box);
  $('#modal').classList.add('on');
  hideTip();
  return box;
}
function closeModal() { modalLocked = false; $('#modal').classList.remove('on'); }

function editJvm() {
  const area = el('textarea', { value: cfg.jvmArgs, spellcheck: false });
  modal({
    title: 'Аргументы JVM',
    body: el('div', {}, el('p', {}, 'Для опытных игроков. Память здесь указывать не нужно — она задаётся в «Выделении памяти».'), area),
    foot: [btn('Сбросить', () => { area.value = S.defaultJvm; }), btn('Отмена', closeModal), btn('Сохранить', guard(async () => { await set({ jvmArgs: area.value.replace(/\s+/g, ' ').trim(), jvmOn: true }); closeModal(); toast('Аргументы сохранены.'); }), 'pri')],
  });
}

function editProfile(p) {
  const name = el('input', { type: 'text', value: p?.name || '', maxLength: 24, placeholder: 'Например, Выживание' });
  const nick = el('input', { type: 'text', value: p?.nick || '', maxLength: 16, placeholder: 'Steve_2024' });
  const err = el('div', { class: 'err' });
  const lic = p?.type === 'microsoft';
  modal({
    title: p ? 'Изменить профиль' : 'Новый профиль без лицензии',
    body: el('div', {},
      !lic && el('div', { class: 'warnbox' }, 'Без лицензии играть можно, но это не очень хорошо, и на официальные серверы зайти нельзя.'),
      el('label', { class: 'field' }, el('span', {}, 'Название'), name),
      !lic && el('label', { class: 'field' }, el('span', {}, 'Ник в игре'), nick), err),
    foot: [btn('Отмена', closeModal), btn('Сохранить', async () => {
      try { cfg = await call('profile.save', { id: p?.id, name: name.value, nick: nick.value.trim() }); closeModal(); render(); } catch (e) { err.textContent = t(e.message); }
    }, 'pri')],
  });
  name.focus();
}

function openMods() {
  const loaderName = cfg.loader === 'forge' ? 'Forge' : 'Fabric';
  const pane = el('div');
  // Состояние установки живёт дольше карточек: список перерисовывается при каждом поиске.
  const installs = new Map();
  const tabs = el('div', { class: 'tabs' });
  const show = (i) => { $$('button', tabs).forEach((b, n) => b.classList.toggle('on', n === i)); (i ? find : mine)(); };
  tabs.append(el('button', { onclick: () => show(0) }, 'Мои моды'), el('button', { onclick: () => show(1) }, 'Найти на Modrinth'));

  function draw(list) {
    pane.replaceChildren(...(list.length ? list.map((m) => el('div', { class: 'mod' },
      el('div', {}, el('b', {}, m.name), el('small', {}, m.enabled ? 'Включён' : 'Выключен')),
      el('button', { class: `sw${m.enabled ? ' on' : ''}`, 'aria-label': 'Включить или выключить', onclick: guard(async () => draw(await call('mods.toggle', m.file))) }),
      btn('Удалить', guard(async () => { draw(await call('mods.remove', m.file)); installs.clear(); }), 'bad')))
      : [el('div', { class: 'empty' }, 'Пока пусто. Найди мод на Modrinth или перетащи сюда .jar-файл.')]));
  }
  const mine = guard(async () => draw(await call('mods.list')));

  function find() {
    const out = el('div', { style: 'margin-top:14px' });
    let timer; let seq = 0;
    const run = async (offset = 0) => {
      const my = ++seq;
      if (!offset) out.replaceChildren(el('div', { class: 'empty' }, 'Ищу…'));
      try {
        const r = await call('mods.search', { query: inp.value, offset });
        if (my !== seq) return;
        if (!offset) out.replaceChildren(); else out.lastChild.remove();
        out.append(...r.hits.map(hit));
        if (!r.hits.length) out.append(el('div', { class: 'empty' }, 'Ничего не найдено для этой версии.'));
        if (offset + 20 < r.total) out.append(btn('Показать ещё', () => run(offset + 20)));
      } catch (e) { if (my === seq) out.replaceChildren(el('div', { class: 'empty' }, e.message)); }
    };
    const inp = el('input', { type: 'text', placeholder: `Моды для ${cfg.version} (${loaderName})`, oninput: () => { clearTimeout(timer); timer = setTimeout(run, 350); } });
    pane.replaceChildren(inp, out);
    inp.focus();
    run();
  }
  function hit(m) {
    const st = installs.get(m.id) || { state: 'Установить' };
    installs.set(m.id, st);
    const b = btn('Установить', async () => {
      paint('Ставлю…');
      try {
        const files = await call('mods.install', m.id);
        paint('Готово');
        toast(files.length > 1 ? `${m.title} установлен вместе с зависимостями (${files.length - 1}).` : `${m.title} установлен.`);
      } catch (e) { paint('Установить'); toast(e.message, 'error'); }
    }, 'pri');
    const paint = (state) => { st.state = state; st.button.disabled = state !== 'Установить'; st.button.textContent = t(state); };
    st.button = b;
    paint(st.state);
    return el('div', { class: 'mod' }, m.icon ? el('img', { src: m.icon, alt: '', loading: 'lazy' }) : el('i', { class: 'ph' }), el('div', {}, el('b', {}, m.title), el('small', {}, m.text), el('small', {}, `${m.author} · ${m.downloads.toLocaleString(cfg.lang === 'en' ? 'en-US' : 'ru-RU')} загрузок`)), b);
  }

  const box = modal({
    title: `Моды · ${cfg.version} · ${loaderName}`, wide: true, body: el('div', {}, tabs, pane),
    foot: [btn('Открыть папку', guard(() => call('folder', 'mods'))), btn('Добавить файл', guard(async () => { await call('mods.pick'); show(0); })), btn('Готово', closeModal, 'pri')],
  });
  box.addEventListener('dragover', (e) => { e.preventDefault(); box.classList.add('drop'); });
  box.addEventListener('dragleave', () => box.classList.remove('drop'));
  box.addEventListener('drop', guard(async (e) => {
    e.preventDefault(); box.classList.remove('drop');
    const paths = [...e.dataTransfer.files].map((f) => window.versus.pathOf(f)).filter((p) => /\.jar$/i.test(p));
    if (!paths.length) return toast('Нужны файлы .jar', 'error');
    await call('mods.add', paths); show(0);
  }));
  show(0);
}

// ---------- остальные страницы ----------
function renderProfiles() {
  const cur = profile();
  $('#profiles').replaceChildren(
    el('h2', {}, 'Профили'), el('p', { class: 'lead' }, 'У каждого профиля свои миры и моды.'),
    el('div', { class: 'row' }, btn('Войти в Microsoft', login, 'pri'), btn('Добавить без лицензии', () => editProfile())),
    el('div', { class: 'cards' }, cfg.profiles.map((p) => el('div', { class: `card pcard${p.id === cur.id ? ' cur' : ''}` },
      face(el('i', { class: 'face' }), p), el('b', {}, p.name),
      el('span', {}, `${p.nick} `, el('i', { class: `tag ${p.type === 'microsoft' ? 'ok' : 'warn'}`, style: 'font-style:normal' }, p.type === 'microsoft' ? 'Лицензия' : 'Без лицензии')),
      el('div', { class: 'acts' },
        p.id === cur.id ? el('button', { class: 'btn p', disabled: true }, 'Выбран') : btn('Выбрать', guard(() => set({ profileId: p.id })), 'pri'),
        btn('Изменить', () => editProfile(p)),
        cfg.profiles.length > 1 && btn('Удалить', () => modal({
          title: `Удалить профиль «${p.name}»?`, body: el('p', {}, 'Профиль исчезнет из лаунчера. Папка с мирами останется на диске.'),
          foot: [btn('Отмена', closeModal), btn('Удалить', guard(async () => { cfg = await call('profile.remove', p.id); closeModal(); render(); }), 'bad')],
        }), 'bad'))))),
  );
}

function renderSettings() {
  const row = (title, text, ...acts) => el('div', { class: 'set' }, el('div', {}, el('b', {}, title), el('small', {}, text)), el('div', { class: 'acts' }, acts));
  const sw = (key) => el('button', { class: `sw${cfg[key] ? ' on' : ''}`, role: 'switch', 'aria-checked': String(cfg[key]), onclick: guard(async (e) => {
    e.target.classList.toggle('on');
    await new Promise((r) => setTimeout(r, cfg.animations ? 250 : 0));
    await set({ [key]: !cfg[key] });
  }) });
  const cosSwitch = el('button', { class: `sw${cfg.cosmetics.enabled ? ' on' : ''}`, id: 'cosSwitch', style: 'align-self:center', role: 'switch', 'aria-checked': String(cfg.cosmetics.enabled), 'aria-label': 'Косметика', onclick: guard(() => set({ cosmetics: { ...cfg.cosmetics, enabled: !cfg.cosmetics.enabled } })) });
  const y = $('#settings').scrollTop;
  $('#settings').replaceChildren(
    el('h2', {}, 'Настройки'), el('p', { class: 'lead' }, 'Память, разрешение и моды настраиваются на главной.'),
    row('Язык', 'Язык лаунчера. Язык игры меняется в самой игре.', langButtons()),
    row('Косметика', 'Показывать выбранную косметику в игре.', cosSwitch, btn('Выбрать', () => go('cosmetics'))),
    row('Скрывать лаунчер во время игры', 'Окно вернётся, когда игра закроется.', sw('hideOnPlay')),
    row('Показывать снапшоты', 'Тестовые версии появятся в полном списке и новостях.', sw('snapshots')),
    row('Плавные анимации', 'Выключи, если компьютер слабый.', sw('animations')),
    row('Java', cfg.javaPath || 'Автоматически: официальная сборка для каждой версии.', cfg.javaPath && btn('Сбросить', guard(async () => { cfg = await call('java.reset'); render(); })), btn('Выбрать файл', guard(async () => { cfg = await call('java.pick'); render(); }))),
    row('Папка лаунчера', S.root, btn('Открыть', guard(() => call('folder', 'root')))),
    row('Проверить файлы', `Перепроверит Minecraft ${cfg.version}, докачает повреждённое и запустит игру.`, btn('Проверить', () => { go('home'); if (phase.state === 'idle') start({ deep: true }); })),
    row('Журнал игры', 'Пригодится, если игра закрывается с ошибкой.', btn('Открыть', guard(() => call('folder', 'logs')))),
    row('Обучение', 'Короткая экскурсия по лаунчеру.', btn('Пройти снова', () => { go('home'); setTimeout(startTour, 400); })),
  );
  $('#settings').scrollTop = y;
}

function renderAbout() {
  $('#about').replaceChildren(
    el('h2', {}, `VersusLauncher ${S.version}`), el('p', { class: 'lead' }, 'Быстрый. Удобный. Для тебя.'),
    el('div', { class: 'row' }, btn('Сайт Minecraft', guard(() => call('link', 'https://www.minecraft.net/ru-ru'))), btn('Купить лицензию', guard(() => call('link', 'https://www.minecraft.net/ru-ru/store/minecraft-java-bedrock-edition-pc'))), btn('Пройти обучение', () => { go('home'); setTimeout(startTour, 400); })),
    el('div', { class: 'card prose', style: 'max-width:980px' }, el('h2', { style: 'margin-top:0' }, 'Политика использования'), el('div', { html: window.TEXTS[cfg.lang].terms })),
  );
}

let newsTab = 'all';
const NEWS_TABS = [['all', 'Все'], ['version', 'Версии'], ['java', 'Java Edition'], ['other', 'Другие игры']];
async function renderNews(refresh) {
  const root = $('#news');
  const head = [el('h2', {}, 'Новости Minecraft'), el('p', { class: 'lead' }, 'Свежая официальная лента. Mojang публикует её на английском.')];
  if (!newsList.length || refresh === true) {
    if (!newsList.length) root.replaceChildren(...head, el('div', { class: 'empty' }, 'Загружаю…'));
    try { newsList = await call('news', refresh === true); } catch (e) {
      if (newsList.length) return toast(e.message, 'error');
      root.replaceChildren(...head, el('div', { class: 'empty' }, e.message), btn('Повторить', () => renderNews(true)));
      return;
    }
    if (refresh === true) toast('Новости обновлены.');
  }
  const list = newsList.filter((n) => (n.kind !== 'version' || cfg.snapshots || n.type === 'release') && (newsTab === 'all' ? n.kind !== 'other' || !/dungeons/i.test(n.category) : n.kind === newsTab)).slice(0, 60);
  root.replaceChildren(...head,
    el('div', { class: 'tabs' }, NEWS_TABS.map(([id, name]) => el('button', { class: id === newsTab ? 'on' : '', onclick: () => { newsTab = id; renderNews(); } }, name)), btn('Обновить', () => renderNews(true))),
    list.length ? el('div', { class: 'cards' }, list.map((n) => el('button', { class: 'card ncard', onclick: guard(() => (n.link ? call('link', n.link) : openArticle(n))) },
      n.image && el('img', { src: n.image, alt: '', loading: 'lazy' }),
      el('div', {}, el('b', {}, n.title), el('p', {}, n.text), el('time', {}, `${date(n.date)}${n.category ? ` · ${n.category.replace(/^Minecraft: /, '')}` : ''}`))))) : el('div', { class: 'empty' }, 'Здесь пока пусто.'));
}

/** Статья приходит как HTML — переносим только безопасные теги. */
function sanitize(html) {
  const ok = new Set(['P', 'UL', 'OL', 'LI', 'H1', 'H2', 'H3', 'H4', 'B', 'STRONG', 'EM', 'I', 'CODE', 'PRE', 'BR', 'A', 'BLOCKQUOTE']);
  const walk = (from, to) => {
    for (const n of from.childNodes) {
      if (n.nodeType === 3) to.append(n.textContent);
      else if (n.nodeType === 1 && !['SCRIPT', 'STYLE'].includes(n.tagName)) {
        let t = to;
        if (ok.has(n.tagName)) { t = document.createElement(n.tagName); if (n.tagName === 'A') { t.href = '#'; t.dataset.link = n.getAttribute('href') || ''; } to.append(t); }
        walk(n, t);
      }
    }
  };
  const out = el('div', { class: 'prose' });
  walk(new DOMParser().parseFromString(html, 'text/html').body, out);
  return out;
}
const openArticle = guard(async (n) => {
  const box = modal({ title: n.title, wide: true, body: el('div', { class: 'empty' }, 'Загружаю…'), foot: [btn('Закрыть', closeModal, 'pri')] });
  const body = $('.body', box);
  try { body.replaceChildren(sanitize(await call('article', n.path))); } catch (e) { body.textContent = t(e.message); }
});

// ---------- подсказки ----------
function showTip(b) {
  const tip = $('#tip');
  tip.innerHTML = window.TEXTS[cfg.lang].help[b.dataset.help];
  const r = b.getBoundingClientRect();
  tip.style.left = `${Math.min(innerWidth - 360, Math.max(12, r.left - 160))}px`;
  tip.style.top = `${r.top - tip.offsetHeight - 12}px`;
  tip.classList.add('on');
}
function hideTip() { $('#tip').classList.remove('on'); }

// ---------- язык ----------
const langButtons = (after) => el('div', { class: 'langs' }, [['ru', 'Русский'], ['en', 'English']].map(([id, name]) => el('button', { class: `btn p${cfg.lang === id ? ' sel' : ''}`, onclick: guard(async () => { await set({ lang: id }); after?.(); }) }, el('span', {}, document.createTextNode(name)))));

/** Переводит разметку из index.html: исходный русский текст запоминаем у каждого узла. */
let shownLang = 'ru';
const originals = new Map();
function applyLang() {
  if (shownLang === cfg.lang) return;
  shownLang = cfg.lang;
  document.documentElement.lang = cfg.lang;
  if (!originals.size) {
    const skip = '#profiles,#cosmetics,#settings,#about,#news,#modal,#tour,#tip,#toasts,.menu,.status,#newsBody,script';
    const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) { const n = walk.currentNode; if (/[а-яё]/i.test(n.data) && !n.parentElement.closest(skip)) originals.set(n, n.data); }
  }
  for (const [n, text] of originals) n.data = t(text);
  for (const n of $$('[aria-label]')) { n.dataset.ru ||= n.getAttribute('aria-label'); n.setAttribute('aria-label', t(n.dataset.ru)); }
}

// ---------- первый запуск и обучение ----------
function askTerms() {
  modal({
    title: 'Добро пожаловать в VersusLauncher', lock: true,
    body: el('div', { class: 'prose' }, langButtons(async () => { askTerms(); }), el('p', {}, 'Перед началом прочитай политику использования.'), el('div', { html: window.TEXTS[cfg.lang].terms })),
    foot: [btn('Выйти', () => call('win.close')), btn('Принимаю', guard(async () => { await set({ termsAccepted: true }); askTour(); }), 'pri')],
  });
}
function askTour() {
  modal({
    title: 'Показать, что здесь где?', lock: true,
    body: el('p', {}, 'Мини-обучение займёт меньше минуты. Его можно пропустить, а потом пройти в настройках.'),
    foot: [btn('Пропустить', guard(async () => { closeModal(); await set({ tutorialDone: true }); })), btn('Начать обучение', () => { closeModal(); startTour(); }, 'pri')],
  });
}

let tourStep = 0;
function startTour() { tourStep = 0; $('#tour').replaceChildren(el('div', { class: 'hole' }), el('div', { class: 'card' })); $('#tour').classList.add('on'); drawTour(); }
function endTour() { $('#tour').classList.remove('on'); guard(set)({ tutorialDone: true }); }
function drawTour() {
  const steps = window.TEXTS[cfg.lang].tour;
  const s = steps[tourStep];
  const rs = s.on.map((q) => $(q).getBoundingClientRect());
  const r = { l: Math.min(...rs.map((x) => x.left)) - 10, t: Math.min(...rs.map((x) => x.top)) - 10, r: Math.max(...rs.map((x) => x.right)) + 10, b: Math.max(...rs.map((x) => x.bottom)) + 10 };
  Object.assign($('#tour .hole').style, { left: `${r.l}px`, top: `${r.t}px`, width: `${r.r - r.l}px`, height: `${r.b - r.t}px` });
  const card = $('#tour .card');
  const last = tourStep === steps.length - 1;
  card.replaceChildren(el('b', {}, s.title), el('p', {}, s.text), el('div', { class: 'foot' }, el('span', { class: 'dots' }, `${tourStep + 1} из ${steps.length}`),
    !last && btn('Пропустить', endTour), tourStep > 0 && btn('Назад', () => { tourStep--; drawTour(); }), btn(last ? 'Готово' : 'Далее', () => { if (last) endTour(); else { tourStep++; drawTour(); } }, 'pri')));
  const h = card.offsetHeight;
  const below = r.b + 18 + h < innerHeight - 10;
  const above = r.t - 18 - h > 60;
  let x = Math.min(innerWidth - 440, Math.max(266, r.l));
  let y = below ? r.b + 18 : above ? r.t - 18 - h : Math.max(70, innerHeight - h - 30);
  if (!below && !above) x = r.l - 440 > 250 ? r.l - 440 : Math.min(innerWidth - 440, r.r + 20);
  Object.assign(card.style, { left: `${x}px`, top: `${y}px` });
}

// ---------- события ----------
function wire() {
  $$('#nav button').forEach((b) => b.addEventListener('click', () => go(b.dataset.page)));
  $$('[data-win]').forEach((b) => b.addEventListener('click', () => call(`win.${b.dataset.win}`)));
  for (const [b, m] of menus) $(b).addEventListener('click', (e) => { e.stopPropagation(); toggleMenu(b, m); });
  $$('.menu').forEach((m) => m.addEventListener('click', (e) => e.stopPropagation()));
  document.addEventListener('click', (e) => {
    closeMenus();
    const a = e.target.closest?.('a');
    if (a) { e.preventDefault(); if (a.dataset.link) guard(call)('link', a.dataset.link); }
  });
  document.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    if ($('#tour').classList.contains('on')) endTour(); else if (!modalLocked) closeModal();
    closeMenus();
  });
  $('#modal').addEventListener('mousedown', (e) => { if (e.target.id === 'modal' && !modalLocked) closeModal(); });
  $('#verBox').addEventListener('click', () => go('about'));
  $('#manage').addEventListener('click', () => go('profiles'));
  $('#openGame').addEventListener('click', guard(() => call('folder', 'game')));
  $('#allNews').addEventListener('click', () => go('news'));
  $('#newsBody').addEventListener('click', () => { const n = newsList.find((x) => x.version === cfg.version); if (n) openArticle(n); else go('news'); });
  $('#play').addEventListener('click', guard(pressPlay));
  $('#jvmEdit').addEventListener('click', editJvm);
  $('#modsBtn').addEventListener('click', guard(async () => { if (!cfg.mods || !cfg.loader) await enableMods(); openMods(); }));
  $('#cWindowed').addEventListener('change', guard((e) => set({ windowed: e.target.checked })));
  $('#cJvm').addEventListener('change', guard((e) => set({ jvmOn: e.target.checked })));
  $('#cForge').addEventListener('change', loaderBox('forge'));
  $('#cFabric').addEventListener('change', loaderBox('fabric'));
  $('#cMods').addEventListener('change', guard(modsBox));
  $('#cOptifine').addEventListener('change', guard(optifineBox));
  $$('.q').forEach((q) => { q.addEventListener('mouseenter', () => showTip(q)); q.addEventListener('mouseleave', hideTip); q.addEventListener('focus', () => showTip(q)); q.addEventListener('blur', hideTip); });
  window.addEventListener('resize', () => { if ($('#tour').classList.contains('on')) drawTour(); });
  document.addEventListener('dragover', (e) => e.preventDefault());
  document.addEventListener('drop', (e) => e.preventDefault());
}

// Ждём все скрипты: вкладка косметики загружается после этого файла.
document.addEventListener('DOMContentLoaded', async () => {
  S = await call('state');
  cfg = S.config;
  $('#appVersion').textContent = S.version;
  for (let i = 0; i < 16; i++) $('.sparks').append(el('i', { style: `left:${35 + Math.random() * 62}%;animation-duration:${7 + Math.random() * 9}s;animation-delay:${-Math.random() * 14}s` }));
  wire();
  render();
  go('home');
  if (SHOT) {
    if (SHOT === 'shot') toggleMenu('#verSelect', '#verMenu'); // ровно сцена с макета
    if (SHOT === 'cosmetics') {
      Object.assign(cfg, { version: '1.21.11', loader: 'fabric', cosmetics: { enabled: true, items: { back: 'angel-wings', pet: 'mini-chests', head: 'halo' } } });
      render();
      go('cosmetics');
    }
    window.shotReady = true;
    return;
  }
  document.body.classList.add('enter');
  setTimeout(() => document.body.classList.remove('enter'), 1900);
  if (!cfg.termsAccepted) setTimeout(askTerms, 900); else if (!cfg.tutorialDone) setTimeout(askTour, 900);
  Promise.allSettled([call('versions'), call('news')]).then(([v, n]) => { if (v.value) versions = v.value; if (n.value) newsList = n.value; renderNewsCard(); });
});

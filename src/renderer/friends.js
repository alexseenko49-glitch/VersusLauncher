'use strict';
// Вкладка «Друзья»: список, карточка-код и вход на сервер друга.
(() => {
  let status = {};
  let checked = 0;
  let busy = false;

  const serverOf = (f) => (f.server ? status[f.server] : undefined);
  const here = (f) => !!serverOf(f)?.players.some((n) => n.toLowerCase() === f.nick.toLowerCase());
  const rank = (f) => (here(f) ? 0 : serverOf(f) ? 1 : f.server ? 2 : 3);

  /** Что можем сказать честно: сервер показывает не всех игроков, поэтому «не в игре» не пишем. */
  function state(f) {
    if (!f.server) return ['', 'Сервер не указан'];
    if (!(f.server in status)) return ['', 'Проверяю сервер…'];
    const s = status[f.server];
    if (!s) return ['off', 'Сервер не отвечает'];
    return here(f) ? ['on', 'Сейчас на сервере'] : ['up', `Сервер работает · игроков: ${s.online} из ${s.max}`];
  }

  function render() {
    const root = $('#friends');
    const y = $('.body', root)?.scrollTop || 0;
    const known = new Set($$('.friend', root).map((n) => n.dataset.id));
    const list = [...cfg.friends].sort((a, b) => rank(a) - rank(b) || a.nick.localeCompare(b.nick));
    const body = el('div', { class: 'body' });
    if (list.length) {
      body.append(el('div', { class: 'cards' }, list.map((f) => {
        const [dot, text] = state(f);
        return el('div', { class: `card pcard friend${here(f) ? ' cur' : ''}`, 'data-id': f.id, style: known.has(f.id) ? 'animation:none' : '' },
          face(el('i', { class: 'face' }), f), el('b', {}, document.createTextNode(f.nick)),
          el('span', {}, el('i', { class: `dot ${dot}` }), text, (f.note || f.server) && el('br'), document.createTextNode([f.note, f.server].filter(Boolean).join(' · '))),
          el('div', { class: 'acts' }, f.server && btn('Играть вместе', () => join(f), 'pri'), btn('Изменить', () => edit(f)), btn('Удалить', () => remove(f), 'bad')));
      })));
    } else {
      body.append(el('div', { class: 'empty' }, el('p', {}, 'Здесь пока никого нет. Добавь друга по нику или попроси у него карточку.')));
    }
    root.replaceChildren(el('div', { class: 'top' }, el('h2', {}, 'Друзья'), btn('Моя карточка', card), list.length > 0 && btn('Обновить', () => refresh(true)), btn('Добавить друга', () => edit(null), 'pri')),
      el('p', { class: 'lead' }, 'Список хранится только на твоём компьютере. Статус виден, если у друга указан сервер.'), body);
    body.scrollTop = y;
    refresh();
  }

  /** Серверы спрашиваем, только пока вкладка открыта, и не чаще раза в 30 секунд. */
  async function refresh(force = false) {
    if (busy || page !== 'friends' || document.hidden) return;
    const fresh = cfg.friends.every((f) => !f.server || f.server in status);
    if (!force && fresh && Date.now() - checked < 30000) return;
    busy = true;
    try { status = await call('friends.status'); checked = Date.now(); } catch { /* повторим через полминуты */ } finally { busy = false; }
    if (page === 'friends') render();
  }
  setInterval(() => { if (page === 'friends') refresh(); }, 5000);

  function edit(f) {
    const nick = el('input', { type: 'text', value: f?.nick || '', maxLength: 16, placeholder: 'Steve_2024', 'aria-label': 'Ник друга' });
    const server = el('input', { type: 'text', value: f?.server || '', maxLength: 260, placeholder: 'play.example.com', 'aria-label': 'Сервер' });
    const note = el('input', { type: 'text', value: f?.note || '', maxLength: 60, placeholder: 'Например, Саша из школы', 'aria-label': 'Заметка' });
    const code = el('input', { type: 'text', placeholder: 'VERSUS-…', 'aria-label': 'Карточка друга' });
    const err = el('div', { class: 'err' });
    code.addEventListener('input', async () => {
      if (!code.value.trim()) return;
      try { const r = await call('friends.decode', code.value); nick.value = r.nick; server.value = r.server; err.textContent = ''; } catch (e) { err.textContent = t(e.message); }
    });
    const save = btn(f ? 'Сохранить' : 'Добавить', async () => {
      save.disabled = true;
      try {
        cfg = await call('friends.save', { id: f?.id, nick: nick.value, server: server.value, note: note.value });
        closeModal();
        render();
        toast(f ? 'Сохранено.' : `${nick.value.trim()} теперь в друзьях.`);
      } catch (e) { err.textContent = t(e.message); } finally { save.disabled = false; }
    }, 'pri');
    const field = (label, node) => el('label', { class: 'field' }, el('span', {}, label), node);
    modal({
      title: f ? 'Изменить друга' : 'Добавить друга',
      body: el('div', {}, !f && field('Карточка друга, если он её прислал', code), field('Ник друга', nick), field('Сервер, где вы играете (необязательно)', server), field('Заметка (необязательно)', note), err),
      foot: [btn('Отмена', closeModal), save],
    });
    (f ? nick : code).focus();
  }

  function remove(f) {
    modal({ title: `Удалить ${f.nick} из друзей?`, body: el('p', {}, 'Друг исчезнет только из твоего списка.'), foot: [btn('Отмена', closeModal), btn('Удалить', guard(async () => { cfg = await call('friends.remove', f.id); closeModal(); render(); }), 'bad')] });
  }

  /** Моя карточка: код с ником и сервером, который друг вставит у себя. */
  function card() {
    const server = el('input', { type: 'text', value: cfg.myServer, maxLength: 260, placeholder: 'play.example.com', 'aria-label': 'Мой сервер' });
    const err = el('div', { class: 'err' });
    modal({
      title: 'Моя карточка',
      body: el('div', {}, el('div', { class: 'pcard', style: 'margin-bottom:18px' }, face(el('i', { class: 'face' }), profile()), el('b', {}, document.createTextNode(profile().nick)), el('span', {}, 'Отправь код другу. Он вставит его в «Добавить друга».')),
        el('label', { class: 'field' }, el('span', {}, 'Сервер, где ты играешь (необязательно)'), server), err),
      foot: [btn('Закрыть', closeModal), btn('Скопировать код', async () => {
        try { cfg = await call('friends.copyCard', server.value); closeModal(); toast('Код скопирован. Отправь его другу.'); } catch (e) { err.textContent = t(e.message); }
      }, 'pri')],
    });
  }

  function join(f) {
    const s = serverOf(f);
    const what = el('select', { 'aria-label': 'Во что играть' }, el('option', { value: '' }, `Обычная игра (${cfg.version})`), cfg.builds.map((b) => el('option', { value: b.id }, document.createTextNode(`${b.name} (${b.version})`))));
    modal({
      title: `Играть вместе: ${f.nick}`,
      body: el('div', {}, el('p', {}, document.createTextNode(f.server)), s?.version && el('p', {}, `Версия сервера: ${s.version}`), s === null && el('div', { class: 'warnbox' }, 'Сервер сейчас не отвечает. Игра запустится, но подключиться может не получиться.'),
        profile().type === 'offline' && el('div', { class: 'warnbox' }, 'Ты играешь без лицензии: на официальные и лицензионные серверы зайти не получится.'),
        el('label', { class: 'field' }, el('span', {}, 'Во что играть'), what), el('p', {}, 'Версия игры должна подходить серверу.')),
      foot: [btn('Отмена', closeModal), btn('Подключиться', guard(async () => { closeModal(); go(what.value ? 'builds' : 'home'); if (what.value) await set({ buildId: what.value }); if (phase.state !== 'idle') return toast('Игра уже запущена. Сначала закрой её.', 'error'); return pressPlay({ join: f.server, ...(what.value && { build: what.value }) }); }), 'pri')],
    });
  }

  window.renderFriends = render;
})();

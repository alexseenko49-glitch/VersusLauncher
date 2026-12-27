'use strict';
// Вкладка «Галерея»: скриншоты и миры обычной игры и всех сборок.
(() => {
  let tab = 'shots';
  let seq = 0;
  let watcher;
  const from = (x) => x.from || t('Обычная игра');
  const size = (n) => (n >= 1e9 ? t(`${(n / 1073741824).toFixed(1)} ГБ`) : t(`${Math.max(1, Math.round(n / 1048576))} МБ`));
  const url = (s) => `versus-file://shot/${s.source}/${encodeURIComponent(s.file)}`;

  function render() {
    const root = $('#gallery');
    const old = $('.body', root);
    const body = el('div', { class: 'body' });
    if (old?.dataset.tab === tab) body.append(...old.childNodes);
    body.dataset.tab = tab;
    root.replaceChildren(el('div', { class: 'top' }, el('h2', {}, tab === 'shots' ? 'Скриншоты' : 'Миры'), tab === 'worlds' && btn('Папка с копиями', guard(() => call('worlds.folder'))), btn('Обновить', () => load(body)),
      el('div', { class: 'tabs' }, [['shots', 'Скриншоты'], ['worlds', 'Миры']].map(([id, n]) => el('button', { class: id === tab ? 'on' : '', onclick: () => { tab = id; render(); } }, n)))), body);
    load(body);
  }

  async function load(body) {
    const my = ++seq;
    if (!body.childNodes.length) body.append(el('div', { class: 'empty' }, 'Загружаю…'));
    try {
      const list = await call(tab === 'shots' ? 'shots' : 'worlds');
      if (my !== seq) return;
      const y = body.scrollTop;
      if (tab === 'shots') drawShots(body, list); else drawWorlds(body, list);
      body.scrollTop = y;
    } catch (e) { if (my === seq) body.replaceChildren(el('div', { class: 'empty' }, e.message)); }
  }

  function drawShots(body, list) {
    watcher?.disconnect();
    if (!list.length) return body.replaceChildren(el('div', { class: 'empty' }, 'Скриншотов пока нет. Нажми F2 в игре.'));
    // Уменьшенные картинки делаем только для тех, что видны на экране.
    watcher = new IntersectionObserver((all) => {
      for (const { isIntersecting, target } of all) {
        if (!isIntersecting) continue;
        watcher.unobserve(target);
        call('shots.thumb', target.shot).then((src) => { $('img', target).src = src || url(target.shot); }, () => {});
      }
    }, { root: body, rootMargin: '300px' });
    body.replaceChildren(el('div', { class: 'pics' }, list.map((s, i) => {
      const n = el('button', { class: 'pic', style: `animation-delay:${Math.min(i, 12) * 25}ms`, onclick: () => open(list, i) }, el('img', { alt: '' }), el('span', {}, document.createTextNode(`${date(s.time)} · ${from(s)}`)));
      n.shot = s;
      watcher.observe(n);
      return n;
    })));
    return null;
  }

  function open(list, i) {
    const s = list[i];
    const go2 = (d) => open(list, (i + d + list.length) % list.length);
    const box = modal({
      title: `${date(s.time)} · ${from(s)}`, wide: true, body: el('img', { class: 'full', src: url(s), alt: '' }),
      foot: [btn('Удалить', guard(async () => { await call('shots.trash', s); closeModal(); toast('Скриншот перемещён в корзину.'); render(); }), 'bad'), btn('Показать в папке', guard(() => call('shots.show', s))),
        ...(list.length > 1 ? [btn('Назад', () => go2(-1)), btn('Далее', () => go2(1))] : []), btn('Закрыть', closeModal, 'pri')],
    });
    box.tabIndex = -1;
    box.addEventListener('keydown', (e) => { if (e.key === 'ArrowLeft') go2(-1); if (e.key === 'ArrowRight') go2(1); });
    box.focus();
  }

  function drawWorlds(body, list) {
    body.replaceChildren(...(list.length ? list.map((w) => {
      const info = [from(w), size(w.size), w.time && t(`играли ${date(w.time)}`), w.copies.length && t(`копий: ${w.copies.length}`)].filter(Boolean).join(' · ');
      const b = btn('Сделать копию', guard(async () => {
        b.disabled = true; b.textContent = t('Копирую…');
        try { await call('worlds.backup', { source: w.source, world: w.world }); toast(`Копия мира «${w.name}» сохранена.`); } finally { b.disabled = false; b.textContent = t('Сделать копию'); }
        load(body);
      }), 'pri');
      return el('div', { class: 'world' }, el('div', { class: 'in' }, el('b', {}, document.createTextNode(w.name)), el('small', {}, document.createTextNode(info)), !w.exists && el('small', {}, 'Мир удалён, остались копии')), w.copies.length > 0 && btn('Восстановить', () => restore(w, body)), w.exists && b);
    }) : [el('div', { class: 'empty' }, 'Миров пока нет. Создай мир в игре, и он появится здесь.')]));
  }

  function restore(w, body) {
    const when = (c) => { const [d, h] = c.split('_'); return `${d.split('-').reverse().join('.')} ${h.split('-').slice(0, 2).join(':')}`; };
    modal({
      title: `Копии мира «${w.name}»`,
      body: el('div', {}, el('p', {}, 'Копия вернётся отдельным миром рядом с нынешним. Ничего не перезапишется.'), w.copies.map((c) => el('div', { class: 'mod' }, el('div', {}, el('b', {}, when(c))), btn('Восстановить', guard(async () => {
        closeModal();
        const name = await call('worlds.restore', { source: w.source, world: w.world, copy: c });
        toast(`Мир восстановлен: «${name}».`);
        load(body);
      }), 'pri')))),
      foot: [btn('Закрыть', closeModal)],
    });
  }

  window.renderGallery = render;
})();

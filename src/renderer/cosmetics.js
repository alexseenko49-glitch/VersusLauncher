'use strict';
// Вкладка «Косметика»: живое превью и гардероб.
(() => {
  const SLOT_NAMES = [['back', 'Спина'], ['head', 'Голова'], ['pet', 'Спутники'], ['aura', 'Аура']];
  const THUMB = { back: [Math.PI - 0.35, 0.15], head: [-0.5, 0.3], pet: [-0.6, 0.35], aura: [-0.4, 0.45] };
  const THUMB_YAW = { 'mini-ghast': 2.6, 'chess-knight': 1.1, bee: 0.7, keys: 0.3, 'mini-dragon': 2.5, 'versus-cape': Math.PI - 0.5 };
  const { items, player } = window.COSMETICS;
  const byId = Object.fromEntries(items.map((i) => [i.id, i]));
  const thumbs = {};
  let slot = 'back';
  let yaw = Math.PI - 0.55;
  let pitch = 0.16;
  let drag = null;
  let idle = 0;
  let canvas;
  let painting = null; // предмет, который сейчас перекрашиваем
  const MAX = 6;
  const HUES = [30, 60, 100, 140, 180, 210, 240, 280, 320];

  const title = (i) => i[cfg.lang];
  const supported = (v) => /^1\.\d+(\.\d+)?$/.test(v) && atLeast(v, '1.16.5') && !atLeast(v, '1.22');
  const slotIds = (s) => cfg.cosmetics.items[s] || [];
  const worn = () => SLOT_NAMES.flatMap(([s]) => slotIds(s)).map((id) => byId[id]).filter(Boolean);
  const change = (patch, more) => set({ ...more, cosmetics: { ...cfg.cosmetics, ...patch } });

  function thumb(i) {
    if (!thumbs[i.id]) {
      const c = document.createElement('canvas');
      c.width = c.height = 272;
      const [y, p] = THUMB[i.slot];
      window.Preview.draw(c, i.parts, 0.6, window.Preview.fit(i.parts, 0.6, { yaw: THUMB_YAW[i.id] ?? y, pitch: p }, 272));
      thumbs[i.id] = c.toDataURL();
    }
    return thumbs[i.id];
  }

  /** Надевает готовый набор и сам включает Fabric, если без него косметика не появится. */
  async function wear(items, hues = cfg.cosmetics.hues) {
    const first = !worn().length;
    const need = Object.values(items).some((x) => x.length) && supported(cfg.version) && cfg.loader !== 'fabric';
    if (need) toast('Включил Fabric: косметика работает через него.');
    await change({ enabled: true, items, hues }, need ? { loader: 'fabric', optifine: false } : {});
    if (first && phase.state === 'running') toast('Косметика появится после перезапуска игры.');
  }

  async function toggle(id) {
    const s = byId[id].slot;
    const now = slotIds(s);
    const on = now.includes(id);
    if (!on && now.length >= MAX) return toast(`Можно надеть до ${MAX} предметов из одной вкладки.`, 'error');
    if (on && painting === id) painting = null;
    // Поворачиваем фигурку той стороной, где видно обновку.
    if (!on) { yaw = s === 'back' ? Math.PI - 0.55 : -0.5; idle = 0; }
    return wear({ ...cfg.cosmetics.items, [s]: on ? now.filter((x) => x !== id) : [...now, id] });
  }

  function random() {
    const any = (list) => list[Math.floor(Math.random() * list.length)];
    const of = (s, n) => { const pool = items.filter((i) => i.slot === s).map((i) => i.id); return Array.from({ length: n }, () => pool.splice(Math.floor(Math.random() * pool.length), 1)[0]); };
    const set1 = { back: of('back', 1), head: of('head', 1), pet: of('pet', 1 + Math.floor(Math.random() * 3)), aura: of('aura', Math.random() < 0.7 ? 1 : 0) };
    const hues = {};
    for (const id of Object.values(set1).flat()) if (Math.random() < 0.35) hues[id] = any(HUES);
    painting = null;
    return wear(set1, hues);
  }

  function saveOutfit() {
    if (!worn().length) return toast('Сначала надень что-нибудь.', 'error');
    if (cfg.cosmetics.outfits.length >= 12) return toast('Можно сохранить до 12 образов. Удали лишний.', 'error');
    const name = el('input', { type: 'text', maxLength: 24, placeholder: 'Например, Ледяной маг', 'aria-label': 'Название образа' });
    const err = el('div', { class: 'err' });
    const save = guard(async () => {
      const n = name.value.trim();
      if (!n) { err.textContent = t('Введи название образа.'); return; }
      const { items: worn1, hues, outfits } = cfg.cosmetics;
      closeModal();
      await change({ outfits: [...outfits.filter((o) => o.name !== n), { name: n, items: worn1, hues }] });
      toast(`Образ «${n}» сохранён.`);
    });
    name.addEventListener('keydown', (e) => { if (e.key === 'Enter') save(); });
    modal({ title: 'Сохранить образ', body: el('div', {}, el('label', { class: 'field' }, el('span', {}, 'Название образа'), name), err), foot: [btn('Отмена', closeModal), btn('Сохранить', save, 'pri')] });
    name.focus();
  }

  function outfitBar() {
    const { outfits, speed } = cfg.cosmetics;
    const sel = el('select', { 'aria-label': 'Скорость анимации', onchange: guard((e) => change({ speed: Number(e.target.value) })) }, [[0.5, 'Спокойно'], [1, 'Обычная скорость'], [2, 'Быстро']].map(([v, n]) => el('option', { value: v }, n)));
    sel.value = String(speed);
    const dice = btn('Случайный образ', guard(random));
    dice.insertAdjacentHTML('afterbegin', icon('dice'));
    return el('div', { class: 'outfits' }, dice, btn('Сохранить образ', saveOutfit), worn().length > 0 && btn('Снять всё', guard(() => { painting = null; return change({ items: {}, hues: {} }); })),
      outfits.map((o) => el('span', { class: 'set1' }, el('button', { onclick: guard(() => wear(o.items, o.hues)) }, document.createTextNode(o.name)), el('button', { 'aria-label': `Удалить образ «${o.name}»`, onclick: guard(() => change({ outfits: outfits.filter((x) => x !== o) })) }, '×'))), sel);
  }

  function paintPanel() {
    const i = byId[painting];
    if (!i || !worn().includes(i)) return null;
    const now = cfg.cosmetics.hues[i.id] || 0;
    // Главный цвет предмета: по нему видно, во что он перекрасится.
    const score = new Map();
    for (const p of i.parts) for (const b of p.boxes) score.set(b[6], (score.get(b[6]) || 0) + 1);
    const bright = (c) => { const v = [c >> 16 & 255, c >> 8 & 255, c & 255]; return (Math.max(...v) - Math.min(...v)) / 255 + Math.max(...v) / 512; };
    const main = [...score].sort((a, b) => b[1] * bright(b[0]) - a[1] * bright(a[0]))[0][0];
    const css = (c) => `#${c.toString(16).padStart(6, '0')}`;
    return el('div', { class: 'paint' }, el('p', {}, `Цвет: ${title(i)}`), el('div', {}, [0, ...HUES].map((h) => el('button', { class: h === now ? 'on' : '', style: `background:${css(h ? window.Preview.tint(main, h) : main)}`, 'aria-label': h ? `Оттенок ${h}` : 'Обычный цвет', onclick: guard(() => { const hues = { ...cfg.cosmetics.hues }; if (h) hues[i.id] = h; else delete hues[i.id]; return change({ hues }); }) }))));
  }

  function notice() {
    const c = cfg.cosmetics;
    const row = (text, label, fn, good) => el('div', { class: `notice${good ? ' good' : ''}` }, el('span', {}, text), label && btn(label, guard(fn)));
    if (!c.enabled) return row('Косметика выключена.', 'Включить', () => change({ enabled: true }));
    if (!supported(cfg.version)) return row(`Косметика работает в версиях 1.16.5–1.21.11, а выбрана ${cfg.version}.`, 'Выбрать 1.21.11', () => set({ version: '1.21.11', loader: 'fabric', optifine: false }));
    if (cfg.loader !== 'fabric') return row('Для косметики нужен Fabric.', 'Включить Fabric', () => set({ loader: 'fabric', optifine: false }));
    return worn().length ? row(`Готово: косметика появится в Minecraft ${cfg.version}. Нажми F5 в игре, чтобы увидеть себя.`, null, null, true) : null;
  }

  function render() {
    const root = $('#cosmetics');
    const old = $('.grid', root);
    const scroll = old && old.dataset.slot === slot ? old.scrollTop : 0;
    const same = !!old && old.dataset.slot === slot;
    if (!canvas) {
      canvas = el('canvas', { class: 'model' });
      const stage = el('div', { class: 'stage' }, canvas, el('div', { class: 'worn' }), el('div', { class: 'hint' }));
      stage.addEventListener('pointerdown', (e) => { if (e.target.closest('button,.paint,.worn .chip')) return; drag = [e.clientX, e.clientY, yaw, pitch]; stage.setPointerCapture(e.pointerId); });
      stage.addEventListener('pointermove', (e) => {
        if (!drag) return;
        yaw = drag[2] - (e.clientX - drag[0]) * 0.01;
        pitch = Math.max(-0.5, Math.min(0.9, drag[3] + (e.clientY - drag[1]) * 0.006));
      });
      for (const n of ['pointerup', 'pointercancel']) stage.addEventListener(n, () => { drag = null; idle = 0; });
      root.append(stage, el('div', { class: 'wardrobe' }));
    }
    $('.hint', root).textContent = t(worn().length ? 'Нажми на предмет, чтобы перекрасить' : 'Потяни, чтобы повернуть');
    $('.worn', root).replaceChildren(...worn().map((i) => {
      const hue = cfg.cosmetics.hues[i.id];
      return el('span', { class: `chip${painting === i.id ? ' on' : ''}` }, el('button', { 'aria-label': `Перекрасить: ${title(i)}`, onclick: () => { painting = painting === i.id ? null : i.id; render(); } }, hue && el('u', { style: `background:hsl(${hue} 75% 62%)` }), title(i)), el('button', { 'aria-label': `Снять: ${title(i)}`, onclick: guard(() => toggle(i.id)) }, '×'));
    }));
    $('.paint', root)?.remove();
    const panel = paintPanel();
    if (panel) $('.stage', root).append(panel);

    const w = $('.wardrobe', root);
    w.classList.toggle('off', !cfg.cosmetics.enabled);
    const grid = el('div', { class: 'grid', 'data-slot': slot }, items.filter((i) => i.slot === slot).map((i, n) => {
      const on = slotIds(slot).includes(i.id);
      return el('button', { class: `cos${on ? ' on' : ''}`, 'aria-pressed': String(on), 'data-id': i.id, style: same ? 'animation:none' : `animation-delay:${n * 35}ms`, onclick: guard(() => toggle(i.id)) }, el('img', { src: thumb(i), alt: '' }), el('b', {}, title(i)));
    }));
    w.replaceChildren(...[
      el('div', { class: 'top' }, el('h2', {}, 'Косметика'), el('button', { class: `sw${cfg.cosmetics.enabled ? ' on' : ''}`, role: 'switch', 'aria-checked': String(cfg.cosmetics.enabled), 'aria-label': 'Косметика', onclick: guard(() => change({ enabled: !cfg.cosmetics.enabled })) })),
      el('p', { class: 'lead' }, 'Укрась персонажа. Косметику видишь только ты, в том числе на серверах.'),
      notice(),
      outfitBar(),
      el('div', { class: 'tabs' }, SLOT_NAMES.map(([s, name]) => el('button', { class: s === slot ? 'on' : '', 'data-slot': s, onclick: () => { slot = s; render(); } }, slotIds(s).length ? `${t(name)} · ${slotIds(s).length}` : name))),
      grid].filter(Boolean));
    grid.scrollTop = scroll;
  }

  // Фигурка рисуется, только пока вкладка открыта.
  let last = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    if (page !== 'cosmetics' || !canvas || document.hidden) { last = now; return; }
    const dt = Math.min(0.1, (now - last) / 1000);
    if (dt < 0.02) return;
    last = now;
    const r = canvas.getBoundingClientRect();
    const w = Math.min(900, Math.round(r.width * 1.5)); const h = Math.round(w * r.height / r.width);
    if (!w || !h) return;
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    const still = !cfg.animations || !!SHOT;
    idle += dt;
    if (!drag && !still && idle > 3) yaw += dt * 0.35;
    const parts = [...player, ...(cfg.cosmetics.enabled ? window.Preview.wornParts(worn(), cfg.cosmetics.hues) : [])];
    window.Preview.draw(canvas, parts, still ? 0.6 : now / 1000 * cfg.cosmetics.speed, { yaw, pitch, scale: Math.min(w / 39, h / 45), cy: 5.5 });
  }
  requestAnimationFrame(frame);

  window.renderCosmetics = render;
  window.cosmeticThumb = (id) => (byId[id] ? thumb(byId[id]) : null);
})();

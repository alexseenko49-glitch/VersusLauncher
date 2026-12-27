'use strict';
// Вкладка «Косметика»: живое превью и гардероб.
(() => {
  const SLOT_NAMES = [['back', 'Спина'], ['head', 'Голова'], ['pet', 'Спутники'], ['aura', 'Аура']];
  const THUMB = { back: [Math.PI - 0.35, 0.15], head: [-0.5, 0.3], pet: [-0.6, 0.35], aura: [-0.4, 0.45] };
  const THUMB_YAW = { 'mini-ghast': 2.6, 'chess-knight': 1.1, bee: 0.7, 'mini-dragon': 2.5, 'versus-cape': Math.PI - 0.5 };
  const { items, player } = window.COSMETICS;
  const byId = Object.fromEntries(items.map((i) => [i.id, i]));
  const thumbs = {};
  let slot = 'back';
  let yaw = Math.PI - 0.55;
  let pitch = 0.16;
  let drag = null;
  let idle = 0;
  let canvas;

  const title = (i) => i[cfg.lang];
  const supported = (v) => /^1\.\d+(\.\d+)?$/.test(v) && atLeast(v, '1.16.5') && !atLeast(v, '1.22');
  const worn = () => SLOT_NAMES.map(([s]) => byId[cfg.cosmetics.items[s]]).filter(Boolean);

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

  async function pick(id) {
    const items2 = { ...cfg.cosmetics.items, [slot]: id };
    const patch = { cosmetics: { enabled: true, items: items2 } };
    const first = id && !worn().length;
    if (id && supported(cfg.version) && cfg.loader !== 'fabric') {
      Object.assign(patch, { loader: 'fabric', optifine: false });
      toast('Включил Fabric: косметика работает через него.');
    }
    // Поворачиваем фигурку той стороной, где видно обновку.
    if (id) { yaw = slot === 'back' ? Math.PI - 0.55 : -0.5; idle = 0; }
    await set(patch);
    if (first && phase.state === 'running') toast('Косметика появится после перезапуска игры.');
  }

  function notice() {
    const c = cfg.cosmetics;
    const row = (text, label, fn, good) => el('div', { class: `notice${good ? ' good' : ''}` }, el('span', {}, text), label && btn(label, guard(fn)));
    if (!c.enabled) return row('Косметика выключена.', 'Включить', () => set({ cosmetics: { ...c, enabled: true } }));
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
      stage.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; drag = [e.clientX, e.clientY, yaw, pitch]; stage.setPointerCapture(e.pointerId); });
      stage.addEventListener('pointermove', (e) => {
        if (!drag) return;
        yaw = drag[2] - (e.clientX - drag[0]) * 0.01;
        pitch = Math.max(-0.5, Math.min(0.9, drag[3] + (e.clientY - drag[1]) * 0.006));
      });
      for (const n of ['pointerup', 'pointercancel']) stage.addEventListener(n, () => { drag = null; idle = 0; });
      root.append(stage, el('div', { class: 'wardrobe' }));
    }
    $('.hint', root).textContent = t('Потяни, чтобы повернуть');
    $('.worn', root).replaceChildren(...worn().map((i) => el('button', { 'aria-label': `Снять: ${title(i)}`, onclick: guard(() => { const n = { ...cfg.cosmetics.items }; n[i.slot] = null; return set({ cosmetics: { ...cfg.cosmetics, items: n } }); }) }, `${title(i)}  ×`)));

    const w = $('.wardrobe', root);
    w.classList.toggle('off', !cfg.cosmetics.enabled);
    const grid = el('div', { class: 'grid', 'data-slot': slot }, items.filter((i) => i.slot === slot).map((i, n) => {
      const on = cfg.cosmetics.items[slot] === i.id;
      return el('button', { class: `cos${on ? ' on' : ''}`, 'aria-pressed': String(on), 'data-id': i.id, style: same ? 'animation:none' : `animation-delay:${n * 35}ms`, onclick: guard(() => pick(on ? null : i.id)) }, el('img', { src: thumb(i), alt: '' }), el('b', {}, title(i)));
    }));
    w.replaceChildren(...[
      el('div', { class: 'top' }, el('h2', {}, 'Косметика'), el('button', { class: `sw${cfg.cosmetics.enabled ? ' on' : ''}`, role: 'switch', 'aria-checked': String(cfg.cosmetics.enabled), 'aria-label': 'Косметика', onclick: guard(() => set({ cosmetics: { ...cfg.cosmetics, enabled: !cfg.cosmetics.enabled } })) })),
      el('p', { class: 'lead' }, 'Укрась персонажа. Косметику видишь только ты, в том числе на серверах.'),
      notice(),
      el('div', { class: 'tabs' }, SLOT_NAMES.map(([s, name]) => el('button', { class: s === slot ? 'on' : '', onclick: () => { slot = s; render(); } }, name))),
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
    const parts = [...player, ...(cfg.cosmetics.enabled ? worn().flatMap((i) => i.parts) : [])];
    window.Preview.draw(canvas, parts, still ? 0.6 : now / 1000, { yaw, pitch, scale: Math.min(w / 39, h / 45), cy: 5.5 });
  }
  requestAnimationFrame(frame);

  window.renderCosmetics = render;
  window.cosmeticThumb = (id) => (byId[id] ? thumb(byId[id]) : null);
})();

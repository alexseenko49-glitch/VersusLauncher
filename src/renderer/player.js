'use strict';
// Плеер: песни играют, пока открыт лаунчер, в том числе когда он свёрнут или скрыт во время игры.
(() => {
  const audio = new Audio();
  audio.crossOrigin = 'anonymous';
  audio.preload = 'auto';
  let id = null; // песня в плеере; null — музыка полностью выключена
  let past = [];
  let failed = 0;
  let sent = 0;
  let saveTimer;
  let analyser = null;
  let ui = null;
  let seeking = false;

  const ICONS = {
    play: 'M3 1.5v13L14 8z', pause: 'M3 2h3.5v12H3zM9.5 2H13v12H9.5z', next: 'M11.7 2H14v12h-2.3zM2 2v12l8.7-6z', prev: 'M2 2h2.3v12H2zM14 2v12L5.3 8z',
    stop: 'M3.5 2 8 6.5 12.5 2 14 3.5 9.5 8l4.5 4.5-1.5 1.5L8 9.5 3.5 14 2 12.5 6.5 8 2 3.5z',
    shuffle: 'M11 1.5 15 5l-4 3.5V6.2H9.7L4.9 12H1V9.8h2.9L8.7 4H11zM1 4h3.9l1.7 2-1.4 1.7L3.9 6.2H1zM9.7 9.8H11V7.5L15 11l-4 3.5v-2.3H8.7L7.1 10.3l1.4-1.7z',
    repeat: 'M4 3h7V1l4 3-4 3V5H5v3H3V4a1 1 0 0 1 1-1zm8 10H5v2l-4-3 4-3v2h6V8h2v4a1 1 0 0 1-1 1z', sound: 'M2 5.5h2.5L8.5 2v12l-4-3.5H2zM10.5 5a4 4 0 0 1 0 6M12.5 3a7 7 0 0 1 0 10',
  };
  const svg = (n) => `<svg viewBox="0 0 16 16"><path d="${ICONS[n]}"/></svg>`;
  const control = (name, label, onclick, cls = '') => el('button', { class: `ctl ${cls}`, 'aria-label': label, title: t(label), onclick, html: svg(name) });
  const now = () => cfg.tracks.find((x) => x.id === id) || null;
  const time = (s) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '0:00');

  /** Обложка песни; без неё — свой градиент, всегда одинаковый для одной песни. */
  function cover(node, tr) {
    let h = 0;
    for (const c of tr?.id || '') h = (h * 31 + c.charCodeAt(0)) % 360;
    node.style.background = tr?.cover ? `url("versus-file://music/${tr.cover}") center/cover` : `linear-gradient(135deg,hsl(${h} 80% 62%),hsl(${(h + 70) % 360} 85% 48%))`;
    node.classList.toggle('blank', !tr?.cover);
    return node;
  }

  // ---------- управление ----------
  function start(track, remember = true) {
    if (!track) return stop();
    if (remember && id && id !== track.id) past = [...past.slice(-99), id];
    id = track.id;
    audio.src = `versus-file://music/${track.file}`;
    audio.volume = cfg.player.volume;
    audio.play().catch(() => {});
    if ('mediaSession' in navigator) navigator.mediaSession.metadata = new MediaMetadata({ title: track.title, artist: track.artist || 'VersusLauncher' });
    draw();
    return null;
  }

  function step(auto = false) {
    const list = cfg.tracks;
    if (!list.length) return stop();
    const { shuffle, repeat } = cfg.player;
    if (auto && repeat === 'one') { audio.currentTime = 0; audio.play().catch(() => {}); return null; }
    const i = list.findIndex((x) => x.id === id);
    if (shuffle && list.length > 1) { let n = i; while (n === i) n = Math.floor(Math.random() * list.length); return start(list[n]); }
    if (auto && repeat === 'off' && i === list.length - 1) { audio.pause(); audio.currentTime = 0; draw(); return null; }
    return start(list[(i + 1) % list.length]);
  }

  function back() {
    if (audio.currentTime > 4) { audio.currentTime = 0; return; }
    const prev = cfg.tracks.find((x) => x.id === past.at(-1));
    past = past.slice(0, -1);
    const i = cfg.tracks.findIndex((x) => x.id === id);
    start(prev || cfg.tracks[(i - 1 + cfg.tracks.length) % cfg.tracks.length], false);
  }

  function toggle() {
    if (!id) return start(cfg.player.shuffle ? cfg.tracks[Math.floor(Math.random() * cfg.tracks.length)] : cfg.tracks[0]);
    if (audio.paused) audio.play().catch(() => {}); else audio.pause();
    return null;
  }

  /** «Выключить песню полностью»: звук, мини-плеер, окно поверх игры и горячие клавиши исчезают. */
  function stop() {
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    id = null;
    past = [];
    if ('mediaSession' in navigator) { navigator.mediaSession.metadata = null; navigator.mediaSession.playbackState = 'none'; }
    draw();
  }

  const commands = { toggle, next: () => step(), prev: back, stop };
  window.versus.on('player', (c) => commands[c]?.());
  if ('mediaSession' in navigator) for (const [k, fn] of [['play', toggle], ['pause', toggle], ['nexttrack', () => step()], ['previoustrack', back], ['stop', stop]]) navigator.mediaSession.setActionHandler(k, fn);

  audio.addEventListener('ended', () => step(true));
  audio.addEventListener('playing', () => { failed = 0; listen(); });
  for (const e of ['play', 'pause', 'loadedmetadata']) audio.addEventListener(e, () => draw());
  audio.addEventListener('timeupdate', () => tick());
  audio.addEventListener('error', () => {
    if (!id || !audio.getAttribute('src')) return;
    toast(`Не получилось включить «${now()?.title}».`, 'error');
    if (++failed < Math.min(3, cfg.tracks.length)) step(); else { failed = 0; stop(); }
  });

  function options(patch) {
    cfg = { ...cfg, player: { ...cfg.player, ...patch } };
    audio.volume = cfg.player.volume;
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => guard(() => call('set', { player: cfg.player }))(), 350);
    draw();
  }

  // ---------- мини-плеер в боковой панели и состояние для окна поверх игры ----------
  function share() {
    const tr = now();
    sent = Date.now();
    call('music.state', tr && { title: tr.title, artist: tr.artist, cover: tr.cover, playing: !audio.paused, time: audio.currentTime, duration: audio.duration || 0 }).catch(() => {});
  }

  function draw() {
    const tr = now();
    const mini = $('#mini');
    document.body.classList.toggle('has-music', !!tr);
    if (tr) {
      mini.replaceChildren(
        el('button', { class: 'open', 'aria-label': 'Открыть плеер', onclick: () => go('player') }, cover(el('i', { class: 'art' }), tr), el('span', {}, el('b', {}, document.createTextNode(tr.title)), el('small', {}, document.createTextNode(tr.artist || t('Моя музыка'))))),
        el('div', { class: 'line' }, el('u')),
        el('div', { class: 'row1' }, control('prev', 'Назад', back), control(audio.paused ? 'play' : 'pause', 'Играть или пауза', toggle, 'main'), control('next', 'Дальше', () => step()), control('stop', 'Выключить песню полностью', stop, 'off')),
      );
    } else mini.replaceChildren();
    if ('mediaSession' in navigator && tr) navigator.mediaSession.playbackState = audio.paused ? 'paused' : 'playing';
    if (page === 'player') drawPage();
    tick(true);
    share();
  }

  function tick(quiet) {
    const k = audio.duration ? audio.currentTime / audio.duration : 0;
    const u = $('#mini .line u');
    if (u) u.style.width = `${k * 100}%`;
    if (ui?.seek && !seeking) { ui.seek.value = String(Math.round(k * 1000)); ui.seek.style.setProperty('--v', `${k * 100}%`); ui.at.textContent = time(audio.currentTime); ui.of.textContent = time(audio.duration); }
    if (!quiet && Date.now() - sent > 1000) share();
  }

  // ---------- страница ----------
  const add = async (paths) => {
    const r = await call(paths ? 'music.add' : 'music.pick', paths);
    cfg = r.config;
    if (r.added) { toast(`Песен добавлено: ${r.added}.`); if (!id) start(cfg.tracks[cfg.tracks.length - r.added]); }
    drawPage();
  };

  async function remove(tr) {
    if (tr.id === id) { if (cfg.tracks.length > 1) step(); else stop(); }
    past = past.filter((x) => x !== tr.id);
    cfg = await call('music.remove', tr.id);
    draw();
  }

  function drawPage() {
    const root = $('#player');
    const tr = now();
    const list = $('.songs', root);
    const y = list?.scrollTop || 0;
    const { volume, shuffle, repeat, overlay } = cfg.player;
    const seek = el('input', { type: 'range', min: '0', max: '1000', value: '0', class: 'bar1', 'aria-label': 'Перемотка', disabled: !tr });
    seek.addEventListener('input', () => { seeking = true; seek.style.setProperty('--v', `${seek.value / 10}%`); ui.at.textContent = time(seek.value / 1000 * audio.duration); });
    seek.addEventListener('change', () => { seeking = false; if (audio.duration) audio.currentTime = seek.value / 1000 * audio.duration; });
    const vol = el('input', { type: 'range', min: '0', max: '100', value: String(Math.round(volume * 100)), class: 'bar1 vol', 'aria-label': 'Громкость', style: `--v:${volume * 100}%` });
    vol.addEventListener('input', () => { vol.style.setProperty('--v', `${vol.value}%`); audio.volume = vol.value / 100; });
    vol.addEventListener('change', () => options({ volume: vol.value / 100 }));
    ui = { seek, at: el('span', {}, '0:00'), of: el('span', {}, '0:00'), wave: ui?.wave || el('canvas', { class: 'wave', width: 640, height: 90 }) };
    const songs = el('div', { class: 'songs' }, cfg.tracks.length ? cfg.tracks.map((x, i) => el('div', { class: `song${x.id === id ? ' on' : ''}` },
      el('button', { class: 'pick', 'aria-label': `Включить: ${x.title}`, onclick: () => (x.id === id ? toggle() : start(x)) }, el('em', {}, x.id === id ? el('i', { class: `eq${audio.paused ? ' still' : ''}`, html: '<u></u><u></u><u></u>' }) : String(i + 1)), cover(el('i', { class: 'art' }), x), el('span', {}, el('b', {}, document.createTextNode(x.title)), el('small', {}, document.createTextNode(x.artist || t('Моя музыка'))))),
      control('stop', 'Убрать из плеера', guard(() => remove(x)), 'off'))) : el('div', { class: 'empty' }, 'Здесь пока тихо. Перетащи сюда mp3-файлы или нажми «Добавить музыку».'));
    const side = el('div', { class: 'list' }, el('div', { class: 'top' }, el('h2', {}, 'Моя музыка'), btn('Добавить музыку', guard(() => add()), 'pri')), songs);
    root.replaceChildren(
      el('div', { class: 'now' }, cover(el('div', { class: `disc${tr && !audio.paused ? ' spin' : ''}` }), tr || { id: 'x' }), el('h3', {}, tr ? document.createTextNode(tr.title) : 'Ничего не играет'), el('p', {}, tr ? document.createTextNode(tr.artist || t('Моя музыка')) : 'Выбери песню справа'),
        ui.wave, seek, el('div', { class: 'times' }, ui.at, ui.of),
        el('div', { class: 'ctls' }, control('shuffle', 'Вперемешку', () => options({ shuffle: !shuffle }), shuffle ? 'lit' : ''), control('prev', 'Назад', back), control(tr && !audio.paused ? 'pause' : 'play', 'Играть или пауза', toggle, 'main'), control('next', 'Дальше', () => step()),
          el('span', { class: 'rep' }, control('repeat', repeat === 'one' ? 'Повтор одной песни' : repeat === 'all' ? 'Повтор всего списка' : 'Без повтора', () => options({ repeat: { off: 'all', all: 'one', one: 'off' }[repeat] }), repeat === 'off' ? '' : 'lit'), repeat === 'one' && el('sup', {}, '1'))),
        el('div', { class: 'volume' }, el('i', { html: svg('sound') }), vol),
        el('button', { class: 'btn p kill', disabled: !tr, onclick: stop }, 'Выключить песню полностью'),
        el('div', { class: 'over' }, el('div', {}, el('b', {}, 'Мини-плеер поверх игры'), el('small', {}, 'Ctrl+Alt+P — пауза, Ctrl+Alt+← и → — песни, Ctrl+Alt+S — выключить')), el('button', { class: `sw${overlay ? ' on' : ''}`, role: 'switch', 'aria-checked': String(overlay), 'aria-label': 'Мини-плеер поверх игры', onclick: () => options({ overlay: !overlay }) }))),
      side,
    );
    side.addEventListener('dragover', (e) => { e.preventDefault(); side.classList.add('over1'); });
    side.addEventListener('dragleave', (e) => { if (!side.contains(e.relatedTarget)) side.classList.remove('over1'); });
    side.addEventListener('drop', guard((e) => { e.preventDefault(); side.classList.remove('over1'); return add([...e.dataTransfer.files].map((f) => window.versus.pathOf(f)).filter(Boolean)); }));
    songs.scrollTop = y;
    tick(true);
  }

  // ---------- волна ----------
  /** Слушаем копию звука: сам звук идёт напрямую и не зависит от рисования. */
  function listen() {
    try {
      const stream = audio.captureStream();
      if (!stream.getAudioTracks().length) return;
      const ctx = analyser?.context || new AudioContext();
      analyser ||= ctx.createAnalyser();
      analyser.fftSize = 128;
      analyser.src?.disconnect();
      analyser.src = ctx.createMediaStreamSource(stream);
      analyser.src.connect(analyser);
    } catch { analyser = null; }
  }
  const bins = new Uint8Array(64);
  function wave() {
    requestAnimationFrame(wave);
    if (page !== 'player' || !ui?.wave || document.hidden) return;
    const c = ui.wave;
    const g = c.getContext('2d');
    g.clearRect(0, 0, c.width, c.height);
    if (analyser && !audio.paused) analyser.getByteFrequencyData(bins); else for (let i = 0; i < 64; i++) bins[i] *= 0.9;
    const n = 40;
    const w = c.width / n;
    const grad = g.createLinearGradient(0, 0, c.width, 0);
    grad.addColorStop(0, '#7c5cff'); grad.addColorStop(1, '#f07bff');
    g.fillStyle = grad;
    for (let i = 0; i < n; i++) { const h = Math.max(4, bins[Math.floor(i * 1.2)] / 255 * c.height); g.beginPath(); g.roundRect(i * w + 3, (c.height - h) / 2, w - 6, h, 4); g.fill(); }
  }
  requestAnimationFrame(wave);

  window.renderPlayer = drawPage;
  window.redrawPlayer = draw;
  window.music = { start: (x) => start(cfg.tracks.find((y) => y.id === x)), audio, commands, current: () => id };
})();

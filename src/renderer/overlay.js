'use strict';
const id = (x) => document.getElementById(x);
document.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => window.overlay.run(b.dataset.c)));
window.overlay.onState((s) => {
  id('title').textContent = s.title;
  id('artist').textContent = s.artist || 'VersusLauncher';
  id('bar').style.width = `${s.duration ? Math.min(100, s.time / s.duration * 100) : 0}%`;
  id('pp').setAttribute('d', s.playing ? 'M3 2h3.500v12H3zM9.500 2H13v12H9.500z' : 'M3 1.500v13L14 8z');
  id('cover').style.backgroundImage = s.cover ? `url("versus-file://music/${s.cover}")` : '';
  id('cover').firstElementChild.style.display = s.cover ? 'none' : '';
  document.querySelector('[data-c=stop]').title = s.lang === 'en' ? 'Turn the song off completely' : 'Выключить песню полностью';
});

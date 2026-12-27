'use strict';
// Генерирует фигуры косметики: одни и те же данные для мода и для превью в лаунчере.
// Координаты модели игрока в пикселях: шея в нуле, Y вниз, спина в сторону +Z, ступни на Y=24.
const fs = require('fs');
const path = require('path');

let seed = 11;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const num = (hex) => parseInt(hex.slice(1), 16);
const shade = (hex, k) => {
  const n = num(hex);
  const f = (s) => Math.max(0, Math.min(255, Math.round((n >> s & 255) * k)));
  return `#${((1 << 24) | f(16) << 16 | f(8) << 8 | f(0)).toString(16).slice(1)}`;
};
const r2 = (v) => Math.round(v * 1000) / 1000;

// ---- операции анимации: [тип, ось, база, амплитуда, скорость, фаза, вращение/с] ----
const op = (type, axis, base, amp = 0, speed = 0, phase = 0, rate = 0) => [type, axis, base, amp, speed, phase, rate].map(r2);
const tx = (...a) => op(0, 0, ...a); const ty = (...a) => op(0, 1, ...a); const tz = (...a) => op(0, 2, ...a);
const rx = (...a) => op(1, 0, ...a); const ry = (...a) => op(1, 1, ...a); const rz = (...a) => op(1, 2, ...a);
const sx = (...a) => op(2, 0, ...a); const sy = (...a) => op(2, 1, ...a); const sc = (...a) => op(2, 3, ...a);
const at = (x, y, z) => [tx(x), ty(y), tz(z)];
const spin = (axis, rate, phase = 0) => op(1, axis, phase, 0, 0, 0, rate);

// ---- геометрия ----
/** Коробка: угол, размер, цвет. */
const box = (x, y, z, w, h, d, c, glow = 0, faces = 63) => [r2(x), r2(y), r2(z), r2(x + w), r2(y + h), r2(z + d), num(c), faces, glow];
/** Объём из кубиков: fn(x,y,z) → цвет или null; внутренние грани не создаются. */
function voxels(w, h, d, s, o, fn, glow = 0) {
  const g = (x, y, z) => (x < 0 || y < 0 || z < 0 || x >= w || y >= h || z >= d ? null : cells[(z * h + y) * w + x]);
  const cells = [];
  for (let z = 0; z < d; z++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) cells.push(fn(x, y, z) || null);
  const out = [];
  for (let z = 0; z < d; z++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const c = g(x, y, z);
    if (!c) continue;
    const f = [g(x - 1, y, z), g(x + 1, y, z), g(x, y - 1, z), g(x, y + 1, z), g(x, y, z - 1), g(x, y, z + 1)].reduce((m, n, i) => (n ? m : m | 1 << i), 0);
    if (f) out.push(box(o[0] + x * s, o[1] + y * s, o[2] + z * s, s, s, s, c, glow, f));
  }
  return out;
}
/** Плоский рисунок из строк с палитрой. */
const art = (rows, pal, s, o, glow = 0) => voxels(Math.max(...rows.map((r) => r.length)), rows.length, 1, s, o, (x, y) => pal[rows[y][x]], glow);
const isBox = (b) => typeof b[0] === 'number';
const flatBoxes = (list) => list.flatMap((b) => (isBox(b) ? [b] : flatBoxes(b)));
const part = (attach, ops, ...boxes) => ({ attach, ops: ops.flatMap((o) => (Array.isArray(o[0]) ? o : [o])), boxes: flatBoxes(boxes) });
const noise = (c, k = 0.06) => shade(c, 1 - k + rnd() * k * 2);

const items = [];
const add = (id, slot, ru, en, parts) => items.push({ id, slot, ru, en, parts });

/** Пара крыльев: одно рисуем, второе — отражение. */
function wings(boxes, { y = 1.5, z = 2.3, open = 0.55, flap = 0.22, speed = 2.6, tilt = 0.08 } = {}) {
  return [1, -1].map((m) => part('body', [ty(y), tz(z), sx(m), tx(0.6), ry(-open, flap, speed), rz(-tilt, 0.05, speed, 0.8)], boxes));
}
function wingShape(w, h, s, depth, fn) {
  return voxels(w, h, depth, s, [0, -h * s * 0.42, 0], fn);
}

// ================= СПИНА =================
{
  const top = (x) => (x < 7 ? 8 - x * 1.15 : (x - 7) * 0.42);
  const bot = (x) => 13 + 11 * Math.sin(Math.PI * (x + 3) / 23) - (x % 3 === 2 ? 1.7 : 0) - Math.max(0, x - 14) * 0.9;
  const feathers = (cols) => wingShape(20, 26, 0.8, 2, (x, y, z) => {
    const d = y - top(x);
    if (d < 0 || y > bot(x) || (z === 1 && d > 7 - (x % 2))) return null;
    const edge = x % 3 === 2 && d > 4;
    return shade(d < 3 ? cols[0] : d < 8 ? cols[1] : cols[2], (edge ? 0.9 : 1) * (0.98 + rnd() * 0.03));
  });
  add('angel-wings', 'back', 'Белые крылья', 'Angel wings', wings(feathers(['#ffffff', '#f3f5fc', '#e0e5f3'])));
  add('raven-wings', 'back', 'Крылья ворона', 'Raven wings', wings(feathers(['#3c3a52', '#2b2a3d', '#1e1d2c']), { speed: 2.2 }));

  const bat = wingShape(21, 22, 0.85, 1, (x, y) => {
    const t = x < 6 ? 6 - x : (x - 6) * 0.3;
    const b = 17 - 4.5 * Math.abs(Math.sin(x * Math.PI / 6.4)) - x * 0.25;
    if (y < t || y > b) return null;
    if (y - t < 1.6) return noise('#2a1220');
    const bone = [6, 13, 19].some((c) => Math.abs(x - c) < 0.6);
    return bone ? noise('#3b1626') : noise(y > b - 2 ? '#7d1730' : '#a81f3b');
  });
  add('demon-wings', 'back', 'Крылья демона', 'Demon wings', wings(bat, { open: 0.45, flap: 0.3, speed: 2.2 }));

  const inEl = (x, y, cx, cy, a, b) => ((x - cx) / a) ** 2 + ((y - cy) / b) ** 2;
  const fly = wingShape(17, 22, 0.8, 1, (x, y) => {
    const u = inEl(x, y, 8.2, 6.5, 8.6, 6.6); const l = inEl(x, y, 5.8, 15.5, 6, 5.6);
    const v = Math.min(u, l);
    if (v > 1) return null;
    if (v > 0.74) return noise('#1b1524');
    if (inEl(x, y, 11, 5, 1.8, 1.8) < 1 || inEl(x, y, 7, 17, 1.5, 1.5) < 1) return '#fff3c9';
    return noise(v > 0.42 ? '#e8661b' : u < l ? '#ffa62b' : '#ffc648');
  });
  add('butterfly-wings', 'back', 'Крылья бабочки', 'Butterfly wings', wings(fly, { open: 0.5, flap: 0.45, speed: 4 }));

  const shard = (len, w, c) => voxels(w, len, 1, 0.8, [-w * 0.4, 0, 0], (x, y) => {
    const m = (w - 1) / 2; const k = y < len * 0.65 ? y / (len * 0.65) : (len - 1 - y) / (len * 0.35);
    return Math.abs(x - m) <= k * m + 0.35 ? shade(c, x < m ? 1.12 : x > m ? 0.82 : 1) : null;
  }, 1);
  const cryst = [];
  [[2.55, 17, 5, '#b98cff'], [2.05, 19, 5, '#9a5cff'], [1.5, 15, 5, '#7b45e6'], [0.95, 11, 3, '#c9a6ff']].forEach(([a, l, w, c], i) => {
    for (const m of [1, -1]) cryst.push(part('body', [ty(4), tz(2.6 + i * 0.25), sx(m), tx(0.5), ry(-0.4, 0.16, 2, i * 0.3), rz(-a, 0.05, 2, i), ty(2.4, 0.4, 2, i * 0.7)], shard(l, w, c)));
  });
  add('crystal-wings', 'back', 'Кристальные крылья', 'Crystal wings', cryst);
}
{
  const V = ['..........', '..........', '..........', '.a......b.', '.aa....bb.', '.aa....bb.', '..aa..bb..', '..aa..bb..', '...aabb...', '...aabb...', '....cb....', '....cb....', '..........', '..........', '..........', '..........'];
  add('versus-cape', 'back', 'Плащ Versus', 'Versus cape', [part('body', [tz(2.1), rx(0.16, 0.06, 1.7)], voxels(10, 16, 1, 1, [-5, 0, 0], (x, y) => ({ a: '#8b4dff', b: '#a266ff', c: '#6532b8' }[V[y][x]] || (x % 9 === 0 || y === 15 ? '#3a2470' : noise('#1b1830', 0.1)))))]);
}
{
  const c = '#8a5a34';
  add('backpack', 'back', 'Рюкзак путешественника', 'Explorer backpack', [part('body', [],
    voxels(8, 9, 4, 1, [-4, 1, 2], (x, y, z) => (y < 3 ? noise('#a8703f') : z === 3 && y === 3 ? '#6b4326' : z === 3 && (x === 1 || x === 6) ? '#6b4326' : noise(c))),
    voxels(6, 3, 1, 1, [-3, 6, 6], (x, y) => (y === 0 ? '#6b4326' : (x === 2 || x === 3) && y === 1 ? '#f0c04a' : noise('#9a6539'))),
    voxels(10, 3, 3, 1, [-5, -2, 2.5], (x) => (x === 2 || x === 7 ? '#6b4326' : noise(x < 1 || x > 8 ? '#b03a3a' : '#c94b4b'))),
    box(-3.6, 0, -2.3, 1.2, 9, 0.4, '#6b4326'), box(2.4, 0, -2.3, 1.2, 9, 0.4, '#6b4326'))]);

  const sword = (hi, mid, lo) => [
    ...voxels(3, 13, 1, 1, [-1.5, -9, 0], (x, y) => (y === 0 && x !== 1 ? null : [hi, mid, lo][x])),
    box(-3.5, 4, -0.3, 7, 1.4, 1.6, '#3c3355'), box(-0.7, 5.4, 0, 1.4, 4, 1, '#7a4b2a'), box(-1, 9.4, -0.2, 2, 1.6, 1.4, '#f0c04a')];
  add('crossed-swords', 'back', 'Скрещённые мечи', 'Crossed swords', [
    part('body', [...at(0, 5, 2.2), rz(0.72)], sword('#c9fbf4', '#5fe0d2', '#2fa99f')),
    part('body', [...at(0, 5, 3.5), rz(-0.72)], sword('#ffe9a8', '#f5c542', '#c38f1d'))]);

  const jet = [part('body', [], box(-1, 3, 2, 2, 5, 1.5, '#4a4a5c'), ...[-4.4, 1.2].flatMap((x) => [
    voxels(4, 9, 4, 0.8, [x, 1.5, 2.2], (i, y, k) => ((i % 3 === 0 && k % 3 === 0) ? null : y === 4 ? '#9a5cff' : noise(y < 2 ? '#d94545' : '#b9bccb'))),
    [box(x + 0.6, 8.7, 2.8, 2, 1.4, 2, '#3a3a48')]]).flat())];
  for (const [i, x] of [-2.8, 2.8].entries()) {
    jet.push(part('body', [...at(x, 10, 3.8), sy(1, 0.28, 17, i * 2)], box(-0.8, 0, -0.8, 1.6, 3.2, 1.6, '#ffb52e', 1), box(-0.45, 0.2, -0.45, 0.9, 4.8, 0.9, '#fff1a8', 1)));
  }
  add('jetpack', 'back', 'Реактивный ранец', 'Jetpack', jet);
}

// ================= ГОЛОВА =================
/** Кольцо из кубиков. */
const ring = (n, r, s, y, c, glow = 0) => voxels(n, 1, n, s, [-n * s / 2, y, -n * s / 2], (x, _y, z) => {
  const d = Math.hypot(x - (n - 1) / 2, z - (n - 1) / 2);
  return Math.abs(d - r) < 0.62 ? (typeof c === 'function' ? c(x, z) : noise(c, 0.04)) : null;
}, glow);
{
  const gold = '#f7c93c';
  add('crown', 'head', 'Королевская корона', 'Royal crown', [part('head', [], voxels(10, 5, 10, 0.92, [-4.6, -11.6, -4.6], (x, y, z) => {
    const e = x === 0 || z === 0 || x === 9 || z === 9;
    if (!e) return null;
    const p = x === 0 || x === 9 ? z : x;
    if (y < 3 && ![0, 9].includes(p) && !(p === 4 || p === 5) && !(y === 2 && (p === 3 || p === 6 || p === 1 || p === 8))) return null;
    if (y === 0 && (p === 4 || p === 5)) return '#ff4d6d';
    if (y === 3 && (p === 2 || p === 7)) return '#4dd0ff';
    return noise(y === 4 ? '#d9a522' : gold, 0.05);
  }))]);
  add('halo', 'head', 'Нимб', 'Halo', [part('head', [ty(-12, 0.45, 1.8), rx(-0.12), spin(1, 0.6)], ring(12, 5, 0.85, 0, '#fff0a0', 1))]);
  add('horns', 'head', 'Рога демона', 'Demon horns', [1, -1].map((m) => part('head', [sx(m)],
    box(2.2, -9.6, -2.6, 2.6, 2.2, 2.6, '#5a1424'), box(3.6, -11.6, -2.3, 2.2, 2.6, 2.1, '#7d1c30'), box(4.4, -13.6, -2, 1.6, 2.4, 1.5, '#a8293f'), box(4.2, -15, -1.8, 1, 1.6, 1, '#d4465c'))));
  const hat = '#4a2a9c';
  add('wizard-hat', 'head', 'Шляпа волшебника', 'Wizard hat', [
    part('head', [], voxels(12, 1, 12, 1, [-6, -9, -6], (x, _y, z) => (Math.hypot(x - 5.5, z - 5.5) < 6.2 ? noise(hat) : null)),
      voxels(8, 3, 8, 1, [-4, -12, -4], (x, y, z) => ((x % 7 === 0 && z % 7 === 0) ? null : y === 2 ? '#f0c04a' : (x * 3 + z * 5 + y) % 13 === 0 ? '#ffe27a' : noise(hat)))),
    part('head', [ty(-12), rx(-0.14), tz(0.4)], voxels(6, 3, 6, 1, [-3, -3, -3], (x, y, z) => ((x * 5 + z * 3 + y) % 11 === 0 ? '#ffe27a' : noise(hat)))),
    part('head', [ty(-15), rx(-0.42, 0.06, 1.6), tz(1.1)], box(-2, -2.8, -2, 4, 3.2, 4, '#432590'), box(-1, -5, -0.6, 2, 2.4, 2, '#3a1f80'), box(-0.8, -6.2, -0.4, 1.6, 1.6, 1.6, '#ffe27a', 1))]);
  const ear = ['...a...', '..aaa..', '..aba..', '.aabaa.', '.abbba.', 'aabbbaa'];
  add('cat-ears', 'head', 'Кошачьи ушки', 'Cat ears', [1, -1].map((m) => part('head', [sx(m), ...at(2.9, -8, -0.8), rz(0.16, 0.07, 3.1, m)], art(ear, { a: '#2c2838', b: '#ff9ac1' }, 0.65, [-2.3, -3.9, 0]), art(ear, { a: '#23202d', b: '#23202d' }, 0.65, [-2.3, -3.9, 0.65]))));
  add('headphones', 'head', 'Наушники', 'Headphones', [part('head', [], box(-4.9, -9.4, -1, 9.8, 1.2, 2, '#2b2938'), ...[-1, 1].map((m) => [
    box(m < 0 ? -5.4 : 4.3, -9, -0.8, 1.1, 5, 1.6, '#2b2938'), box(m < 0 ? -5.9 : 4.2, -6, -2, 1.7, 4, 4, '#3a3750'), box(m < 0 ? -6.2 : 5.9, -5.2, -1.2, 0.3, 2.4, 2.4, '#a266ff', 1)]).flat())]);
  add('santa-hat', 'head', 'Новогодний колпак', 'Santa hat', [
    part('head', [], voxels(10, 2, 10, 0.92, [-4.6, -9.4, -4.6], () => noise('#f4f4f8', 0.04)), voxels(8, 2, 8, 1, [-4, -11.2, -4], () => noise('#d42a3a'))),
    part('head', [ty(-11), rz(0.3, 0.05, 1.5), tx(0.5)], voxels(6, 3, 6, 1, [-3, -3, -3], () => noise('#cc2536')), box(0, -5, -1.6, 3.4, 2.6, 3.2, '#b81f30')),
    part('head', [ty(-11), rz(0.3, 0.05, 1.5), tx(4.2), ty(-4.6, 0.3, 3)], voxels(3, 3, 3, 0.9, [-1.3, -0.5, -1.3], () => noise('#ffffff', 0.03)))]);
}

// ================= СПУТНИКИ =================
const orbit = (n, i, r, y, rate, bob = 1.2) => [ty(y, bob, 1.7, i * 2.1), spin(1, rate, Math.PI * 2 * i / n), tx(r)];
{
  const chests = [];
  const wood = '#b5792f';
  const kinds = [[wood, '#5b3a17', '#e8e8ee'], ['#3a2b52', '#1d1630', '#6cf0c2'], ['#b5792f', '#a32330', '#f7d24a']];
  kinds.forEach(([c, d, lock], i) => {
    const o = [...orbit(3, i, 12, 3 + i * 1.5, 0.75), ry(Math.PI / 2, 0.2, 1.3, i), sc(0.82)];
    chests.push(part('world', o,
      voxels(7, 4, 7, 0.7, [-2.45, 0, -2.45], (x, y, z) => ((x % 6 === 0 && z % 6 === 0) || y === 3 || (y === 0 && (x % 6 === 0 || z % 6 === 0)) ? noise(d) : y === 0 ? '#ffd76a' : noise(c)))));
    chests.push(part('world', [...o, tz(2.45), rx(-0.38, 0.36, 1.5, i * 1.9)],
      voxels(7, 3, 7, 0.7, [-2.45, -2.1, -4.9], (x, y, z) => ((x % 6 === 0 && z % 6 === 0) || y === 0 && (x % 6 === 0 || z % 6 === 0) ? noise(d) : noise(c))),
      box(-0.5, -0.8, -5.4, 1, 1.6, 0.5, lock)));
  });
  add('mini-chests', 'pet', 'Летающие сундучки', 'Flying mini chests', chests);

  const FACE = ['.......', '.......', '.k...k.', '.k...k.', '..kkk..', '.......', '.......'];
  const g = [...orbit(1, 0, 11, -3, 0.45, 1.8), ry(-Math.PI / 2 + 0.3)];
  const ghast = [part('world', g, voxels(7, 7, 7, 0.8, [-2.8, -2.8, -2.8], (x, y, z) => (z === 0 && FACE[y][x] === 'k' ? '#5c5664' : z === 0 && y === 4 && (x === 1 || x === 5) ? '#ffc0cf' : noise('#f2f0f5', 0.04))))];
  for (let i = 0; i < 9; i++) ghast.push(part('world', [...g, ...at(-2 + (i % 3) * 2, 2.8, -2 + Math.floor(i / 3) * 2), rx(0, 0.35, 2.6, i * 1.3)], box(-0.4, 0, -0.4, 0.8, 2 + (i * 7 % 3), 0.8, '#dcd8e2')));
  add('mini-ghast', 'pet', 'Мини-гаст', 'Mini ghast', ghast);

  const b = [...orbit(1, 0, 11, -1, 1, 1.6), ry(Math.PI, 0.1, 3)];
  add('bee', 'pet', 'Пчёлка', 'Little bee', [
    part('world', b, voxels(5, 5, 7, 0.75, [-1.9, -1.9, -2.6], (x, y, z) => (z === 0 ? ((x === 0 || x === 4) && (y === 1 || y === 2) ? '#2b1c1c' : noise('#f2c14a', 0.04)) : [2, 4, 6].includes(z) ? noise('#4a2f1f') : noise('#f0b93a'))), box(-0.25, -0.25, 2.6, 0.5, 0.5, 1, '#2b1c1c'), box(-1.3, -2.8, -3.2, 0.4, 1, 0.8, '#2b1c1c'), box(0.9, -2.8, -3.2, 0.4, 1, 0.8, '#2b1c1c')),
    ...[1, -1].map((m) => part('world', [...b, sx(m), ...at(0.7, -1.9, -0.8), rz(-0.35, 0.55, 28)], box(0, -0.2, 0, 3.6, 0.25, 2.6, '#dff3ff')))]);

  const dr = [...orbit(1, 0, 13, -4, 0.8, 1.5), ry(Math.PI)];
  const dk = '#2a2438';
  const wing = voxels(9, 1, 7, 0.75, [0, 0, 0], (x, _y, z) => (z > 6 - Math.abs(Math.sin(x * 0.9)) * 2 - x * 0.25 ? null : z === 0 || x % 4 === 0 ? '#3a3350' : noise('#6a45c4')));
  add('mini-dragon', 'pet', 'Дракончик Края', 'Tiny ender dragon', [
    part('world', dr, voxels(4, 4, 8, 0.8, [-1.6, -1.6, -3], (x, y) => (y === 0 && (x === 1 || x === 2) ? '#5a5272' : noise(dk, 0.1))), box(-1.2, -2.2, -5.8, 2.4, 2.2, 2.8, dk), box(-0.9, -1.2, -7.2, 1.8, 1.1, 1.6, '#383050'), box(-1.25, -1.7, -5.9, 0.7, 0.6, 0.2, '#e07bff', 1), box(0.55, -1.7, -5.9, 0.7, 0.6, 0.2, '#e07bff', 1), box(-1.1, -3, -4, 0.5, 1, 0.8, '#8c84a6'), box(0.6, -3, -4, 0.5, 1, 0.8, '#8c84a6')),
    part('world', [...dr, tz(3.2), ry(0, 0.3, 3)], box(-0.7, -0.9, 0, 1.4, 1.4, 3, dk), box(-0.45, -0.6, 3, 0.9, 0.9, 2.6, '#383050')),
    ...[1, -1].map((m) => part('world', [...dr, sx(m), ...at(1.4, -1.4, -2.4), rz(-0.2, 0.65, 7)], wing))]);

  // Шахматный конь: профиль смотрит в сторону -X, затем поворачивается по ходу полёта.
  const KNIGHT = ['....a.a...', '...aaaam..', '..aaaaaam.', '.aaeaaaamm', 'aaaaaaaamm', 'anaaaaaamm', 'aa..aaaamm', '...aaaaamm', '..aaaaaam.', '..aaaaaam.'];
  const ivory = '#f3e6c8';
  const k = [...orbit(1, 0, 12, 0, 0.7, 1.8), ry(-Math.PI / 2), rz(0, 0.12, 1.7)];
  add('chess-knight', 'pet', 'Шахматный конь', 'Chess knight', [part('world', k,
    voxels(10, 14, 8, 0.6, [-3, -4.2, -2.4], (x, y, z) => {
      if (y >= 10) {
        const r = [3.1, 2.6, 4.1, 4.4][y - 10];
        return Math.hypot(x - 4.5, z - 3.5) <= r ? noise(y === 10 || y === 13 ? '#d8b777' : ivory, 0.03) : null;
      }
      const c = KNIGHT[y][x];
      const side = z === 2 || z === 5;
      if (z < 2 || z > 5 || c === '.' || !c) return null;
      if (y === 0 && !side) return null; // между ушами пусто
      if (c === 'm') return side ? null : noise('#b98d4c');
      if (c === 'e') return side ? '#2a2033' : ivory;
      return c === 'n' && side ? '#8a6a3c' : noise(ivory, 0.03);
    }))]);

  add('slime', 'pet', 'Слайм на плече', 'Shoulder slime', [
    part('body', [...at(6, -2, 0), sy(1, 0.13, 4), sx(1, 0.08, 4, Math.PI)], voxels(5, 5, 5, 0.8, [-2, -4, -2], (x, y, z) => (z === 0 && y === 2 && (x === 1 || x === 3) ? '#1e3a18' : z === 0 && y === 3 && x === 2 ? '#2f5a26' : noise((x % 4 === 0) + (y % 4 === 0) + (z % 4 === 0) > 1 ? '#5da84a' : '#7fd267'))))]);
}

// ================= АУРА =================
{
  const HEART = ['.aa.aa.', 'abaaaaa', 'aaaaaaa', '.aaaaa.', '..aaa..', '...a...'];
  add('hearts', 'aura', 'Сердечки', 'Hearts', Array.from({ length: 5 }, (_, i) => part('world', [ty(10 + (i % 3) * 4, 4, 0.9, i * 1.7), spin(1, 0.55, i * Math.PI * 0.4), tx(10 + i % 2 * 2), ry(Math.PI / 2, 0.5, 1.5, i), sc(0.8, 0.12, 5, i)], art(HEART, { a: i % 2 ? '#ff6d9d' : '#ff3d62', b: '#ffd3df' }, 0.6, [-2.1, -1.8, -0.3], 1))));
  const FLAKE = ['...a...', '.a.a.a.', '..aaa..', 'aaabaaa', '..aaa..', '.a.a.a.', '...a...'];
  add('snowflakes', 'aura', 'Снежинки', 'Snowflakes', Array.from({ length: 8 }, (_, i) => part('world', [ty(8 + (i * 5 % 16) - 4, 3, 0.7, i * 2.3), spin(1, 0.35 + (i % 2) * 0.12, i * Math.PI / 4), tx(9 + i % 3 * 2.2), ry(0.4, 0.6, 1.1, i), spin(2, 0.9, i)], art(FLAKE, { a: '#d4f1ff', b: '#ffffff' }, i % 2 ? 0.5 : 0.38, [-1.6, -1.6, -0.2], 1))));
  const rune = (n, r, c1, c2) => ring(n, r, 0.95, 0, (x, z) => ((x * 7 + z * 13) % 5 === 0 ? c2 : c1), 1);
  add('magic-circle', 'aura', 'Магический круг', 'Magic circle', [
    part('world', [ty(23.4, 0.25, 2), spin(1, 0.7), sy(0.3)], rune(25, 11.6, '#8b4dff', '#e6d4ff')),
    part('world', [ty(23.2, 0.25, 2), spin(1, -1.1), sy(0.3)], rune(17, 7.6, '#b174ff', '#ffffff')),
    ...Array.from({ length: 4 }, (_, i) => part('world', [ty(20, 1.6, 1.6, i * 1.6), spin(1, 0.7, i * Math.PI / 2), tx(11), spin(1, 1.6), rz(0.785)], box(-0.7, -0.7, -0.7, 1.4, 1.4, 1.4, '#d9bcff', 1)))]);
  const STAR = ['...a...', '...a...', 'aabbbaa', '.abbba.', '.aabaa.', 'aa...aa'];
  add('stars', 'aura', 'Звёздная орбита', 'Star orbit', Array.from({ length: 6 }, (_, i) => part('world', [ty(9), rz(0.32 * (i % 2 ? 1 : -1)), spin(1, i % 2 ? 1.1 : -0.9, i * Math.PI / 3), tx(12), ry(Math.PI / 2), spin(2, 1.4, i)], art(STAR, { a: '#ffd24a', b: '#fff2b0' }, 0.5, [-1.75, -1.5, -0.25], 1))));
}

// ================= ДОБАВЛЕНО В 1.6.0 =================
{
  // Спина
  const flame = wingShape(20, 26, 0.8, 1, (x, y) => {
    const t = x < 7 ? 8 - x * 1.15 : (x - 7) * 0.3;
    const b = 14 + 9 * Math.sin(Math.PI * (x + 3) / 23) - (x % 4) * 1.8;
    if (y < t || y > b) return null;
    const k = (y - t) / (b - t);
    return noise(k < 0.22 ? '#fff0a0' : k < 0.48 ? '#ffc23d' : k < 0.75 ? '#ff7a1f' : '#e0341c', 0.05);
  }).map((b) => [...b.slice(0, 8), 1]);
  add('phoenix-wings', 'back', 'Крылья феникса', 'Phoenix wings', wings(flame, { speed: 3, flap: 0.28 }));
  const lobe = (x, y, cx, cy, a, b) => ((x - cx) / a) ** 2 + ((y - cy) / b) ** 2;
  const fairy = wingShape(16, 24, 0.75, 1, (x, y) => {
    const v = Math.min(lobe(x, y, 8, 7, 8, 7.2), lobe(x, y, 5, 17.5, 5.4, 6));
    return v > 1 ? null : v > 0.72 ? '#ffffff' : (x + y) % 5 === 0 ? '#ffd9f5' : noise(y < 12 ? '#9fe8ff' : '#c8b6ff', 0.04);
  }).map((b) => [...b.slice(0, 8), 1]);
  add('fairy-wings', 'back', 'Крылья феи', 'Fairy wings', wings(fairy, { open: 0.4, flap: 0.5, speed: 9 }));
  const GTR = ['...kk...', '...kk...', '...nn...', '...nn...', '...nn...', '...nn...', '...nn...', '.rrnnrr.', 'rrrnnrrr', 'rrrddrrr', '.rrddrr.', 'rrrrrrrr', 'rrryyrrr', 'rrrrrrrr', '.rrrrrr.'];
  add('guitar', 'back', 'Гитара', 'Guitar', [part('body', [...at(0, 4.5, 2.2), rz(0.6)], voxels(8, 15, 2, 1, [-4, -8, 0], (x, y, z) => ({ k: '#2a1c14', n: z ? '#6b4326' : null, r: noise(z ? '#c8452f' : '#9c3222'), d: '#1c1210', y: '#f0c04a' }[GTR[y][x]] || null)))]);
  add('knight-shield', 'back', 'Рыцарский щит', 'Knight shield', [part('body', [], voxels(10, 13, 2, 1, [-5, -0.5, 2.1], (x, y, z) => {
    const w = y < 7 ? 5 : 5 - (y - 6) * 0.72;
    const d = Math.abs(x - 4.5);
    if (d > w) return null;
    if (!z) return '#5b3a22';
    if (d > w - 1 || y === 0) return noise('#c9ccd8');
    return d < 1 || (y > 3 && y < 6) ? '#f0c04a' : noise('#7440dd');
  }))]);

  // Голова
  add('top-hat', 'head', 'Цилиндр', 'Top hat', [part('head', [rz(0.06)], voxels(12, 1, 12, 1, [-6, -9, -6], (x, _y, z) => (Math.hypot(x - 5.5, z - 5.5) < 6.1 ? noise('#23202d') : null)), voxels(8, 7, 8, 0.95, [-3.8, -15.6, -3.8], (x, y, z) => ((x % 7 === 0 && z % 7 === 0) ? null : y >= 5 ? '#8b4dff' : noise('#282533'))))]);
  add('propeller-cap', 'head', 'Кепка с пропеллером', 'Propeller cap', [
    part('head', [], voxels(9, 3, 9, 1, [-4.5, -10.6, -4.5], (x, y, z) => (y === 0 && (x % 8 === 0 || z % 8 === 0) ? null : noise((x < 4.5) === (z < 4.5) ? '#e8413c' : '#3c7be8', 0.04))), box(-3, -8.6, -7.2, 6, 0.8, 3, '#f5c832'), box(-0.4, -12.6, -0.4, 0.8, 2, 0.8, '#d8dae6')),
    part('head', [ty(-12.9), spin(1, 14)], box(-5, 0, -0.7, 10, 0.4, 1.4, '#f5c832'), box(-0.8, -0.3, -0.8, 1.6, 0.9, 1.6, '#e8413c'))]);
  const petals = ['#ff7eb6', '#fff1f7', '#ffd24a', '#a98bff', '#ff9a5c', '#7fd6ff'];
  add('flower-crown', 'head', 'Венок из цветов', 'Flower crown', [part('head', [], voxels(10, 1, 10, 0.94, [-4.7, -8.2, -4.7], (x, _y, z) => (x % 9 === 0 || z % 9 === 0 ? noise('#4f8f38', 0.12) : null)), ...Array.from({ length: 12 }, (_, i) => {
    const a = i * Math.PI / 6; const m = Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a)));
    const x = Math.cos(a) / m * 4.7; const z = Math.sin(a) / m * 4.7; const c = petals[i % 6];
    return [box(x - 1.1, -8.9, z - 0.4, 2.2, 0.9, 0.8, c), box(x - 0.4, -8.9, z - 1.1, 0.8, 0.9, 2.2, c), box(x - 0.45, -9.2, z - 0.45, 0.9, 0.5, 0.9, '#ffe27a')];
  }).flat())]);
  add('antlers', 'head', 'Оленьи рога', 'Deer antlers', [1, -1].map((m) => part('head', [sx(m), rz(0.12)], box(2, -11, -0.6, 1.2, 3.2, 1.2, '#7a5233'), box(2.4, -14, -0.6, 1.1, 3.2, 1.1, '#8a6040'), box(3.2, -12.4, -0.5, 3, 1, 1, '#8a6040'), box(5.3, -14.8, -0.5, 1, 2.8, 1, '#9b714e'), box(2.9, -16.6, -0.5, 1, 2.8, 1, '#9b714e'), box(0.9, -14.4, -0.5, 1.7, 0.9, 0.9, '#9b714e'))).concat([part('head', [sc(1, 0.07, 3)], box(-0.8, -3.6, -5.3, 1.6, 1.5, 1.4, '#ff3b30', 1))]));
  add('sunglasses', 'head', 'Крутые очки', 'Cool sunglasses', [part('head', [], box(-4.3, -5.3, -4.6, 8.6, 0.7, 0.6, '#15141c'), box(-3.7, -4.8, -4.6, 3.1, 1.9, 0.6, '#1e1c2a'), box(0.6, -4.8, -4.6, 3.1, 1.9, 0.6, '#1e1c2a'), box(-3.3, -4.6, -4.7, 1, 0.5, 0.1, '#b78bff', 1), box(1, -4.6, -4.7, 1, 0.5, 0.1, '#b78bff', 1), box(-4.5, -5.2, -4.4, 0.4, 0.7, 5.4, '#15141c'), box(4.1, -5.2, -4.4, 0.4, 0.7, 5.4, '#15141c'))]);
  add('viking-helmet', 'head', 'Шлем викинга', 'Viking helmet', [part('head', [], voxels(10, 5, 10, 0.92, [-4.6, -10.4, -4.6], (x, y, z) => {
    const e = (x % 9 === 0) + (z % 9 === 0);
    if (y === 0 && e) return null;
    return y === 4 ? noise('#c9973a') : x === 4 || x === 5 ? '#d9b04a' : noise('#9a9fb0');
  }), box(-0.7, -6.2, -5, 1.4, 2.6, 0.6, '#c9973a')), ...[1, -1].map((m) => part('head', [sx(m)], box(4.4, -9.4, -1.3, 2.4, 2.4, 2.4, '#efe6d0'), box(6.2, -11.4, -1.1, 1.9, 3, 2, '#e2d6b8'), box(6.6, -13.6, -0.8, 1.3, 2.6, 1.4, '#cfc09c')))]);

  // Спутники
  const gh = [...orbit(1, 0, 11.5, 0, 0.55, 2), ry(Math.PI, 0.25, 1.2)];
  add('ghost', 'pet', 'Привидение', 'Friendly ghost', [part('world', gh, voxels(7, 9, 6, 0.7, [-2.45, -3.2, -2.1], (x, y, z) => {
    if (y === 0 && (x % 6 === 0 || z % 5 === 0)) return null;
    if (y === 8 && (x + z) % 2) return null;
    if (z === 0 && (x === 2 || x === 4) && (y === 3 || y === 4)) return '#2b2540';
    if (z === 0 && x === 3 && y === 6) return '#5b5278';
    return z === 0 && y === 5 && (x === 1 || x === 5) ? '#ffc4dc' : noise('#eef1ff', 0.03);
  }).map((b) => [...b.slice(0, 8), 1])), ...[1, -1].map((m) => part('world', [...gh, sx(m), ...at(2.4, 0, -0.4), rz(-0.3, 0.35, 3)], box(0, -0.6, -0.6, 2, 1.2, 1.2, '#dfe4fb', 1)))]);
  const CR = ['........', '.kk..kk.', '.kk..kk.', '...kk...', '..kkkk..', '..kkkk..', '..k..k..', '........'];
  const cr = [...orbit(1, 0, 11.5, 6, 0.65, 1), ry(Math.PI)];
  const grn = () => noise(rnd() < 0.3 ? '#4d9e3f' : '#66c053', 0.08);
  add('mini-creeper', 'pet', 'Мини-крипер', 'Mini creeper', [part('world', cr, voxels(8, 8, 8, 0.55, [-2.2, -5.4, -2.2], (x, y, z) => (z === 0 && CR[y][x] === 'k' ? '#14210f' : grn())), voxels(4, 6, 3, 0.55, [-1.1, -1, -0.8], grn)),
    ...[[-1, -1], [1, -1], [-1, 1], [1, 1]].map(([x, z], i) => part('world', [...cr, ...at(x * 0.65, 2.3, z * 0.95), rx(0, 0.35, 5, i % 3 ? Math.PI : 0)], box(-0.55, 0, -0.6, 1.1, 1.6, 1.2, '#4d9e3f')))]);
  const uf = [...orbit(1, 0, 13, -7, 0.6, 1.4), rz(0, 0.16, 2.1), spin(1, 1.6)];
  add('ufo', 'pet', 'Летающая тарелка', 'Flying saucer', [part('world', uf, voxels(13, 3, 13, 0.62, [-4.03, -0.6, -4.03], (x, y, z) => {
    const d = Math.hypot(x - 6, z - 6);
    return d > (y === 1 ? 6.3 : 4.4) ? null : noise(y === 1 ? '#b9bfd6' : '#8d93ad', 0.04);
  }), voxels(6, 4, 6, 0.62, [-1.86, -3, -1.86], (x, y, z) => (Math.hypot(x - 2.5, z - 2.5, (3 - y) * 0.8) > 3.1 ? null : '#8df0e0')).map((b) => [...b.slice(0, 8), 1]),
    ...Array.from({ length: 8 }, (_, i) => box(Math.cos(i * Math.PI / 4) * 3.5 - 0.35, 0.9, Math.sin(i * Math.PI / 4) * 3.5 - 0.35, 0.7, 0.5, 0.7, i % 2 ? '#ffd24a' : '#ff5d8f', 1)))]);
  const bk = [...orbit(1, 0, 11, 1, 0.5, 1.6), ry(-Math.PI / 2), rx(-0.5)];
  add('magic-book', 'pet', 'Волшебная книга', 'Magic book', [part('world', bk, box(-0.4, -2.6, 0, 0.8, 5.2, 0.7, '#4a2a9c')),
    ...[1, -1].map((m) => part('world', [...bk, sx(m), rz(0), ry(0.28, 0.22, 2.4)], box(0.2, -2.6, 0.1, 3.8, 5.2, 0.5, '#5b36b8'), box(0.2, -2.3, -0.5, 3.4, 4.6, 0.6, '#f4ecd6'), ...[0, 1, 2, 3].map((i) => box(0.7, -1.6 + i, -0.6, 2.3 - (i % 2) * 0.6, 0.35, 0.1, '#9a5cff', 1)))),
    ...[0, 1, 2].map((i) => part('world', [...bk, tz(-1.8, 0.7, 2, i * 2), ty(-1 + i, 0.9, 1.5, i * 1.7), tx((i - 1) * 1.8), spin(2, 1.2, i)], box(-0.35, -0.35, -0.35, 0.7, 0.7, 0.7, '#d9bcff', 1)))]);
  const rk = [ty(0, 3, 1.1), spin(1, 1.3), tx(12), rx(-Math.PI / 2 - 0.1, 0.12, 1.1, 1.57)];
  add('rocket', 'pet', 'Ракета', 'Tiny rocket', [part('world', rk, voxels(4, 8, 4, 0.75, [-1.5, -3, -1.5], (x, y, z) => ((x % 3 === 0 && z % 3 === 0) ? null : y === 3 && z === 0 ? '#7fd6ff' : y > 6 ? '#d94545' : noise('#eceef6', 0.03))), box(-1.1, -4, -1.1, 2.2, 1.1, 2.2, '#e8413c'), box(-0.6, -5, -0.6, 1.2, 1.1, 1.2, '#d13630'), box(-2.6, 1.3, -0.3, 1.2, 2.2, 0.6, '#e8413c'), box(1.4, 1.3, -0.3, 1.2, 2.2, 0.6, '#e8413c'), box(-0.3, 1.3, -2.6, 0.6, 2.2, 1.2, '#e8413c'), box(-0.3, 1.3, 1.4, 0.6, 2.2, 1.2, '#e8413c')),
    part('world', [...rk, ty(3), sy(1, 0.35, 21)], box(-0.9, 0, -0.9, 1.8, 2.4, 1.8, '#ff8a1f', 1), box(-0.5, 0.2, -0.5, 1, 3.8, 1, '#fff1a8', 1))]);
  const ct = [...orbit(1, 0, 11.5, 4, 0.6, 1.1), ry(Math.PI)];
  const fur = () => noise(rnd() < 0.25 ? '#d98232' : '#f09a45', 0.05);
  add('cat', 'pet', 'Летающий котик', 'Flying kitty', [part('world', ct, voxels(6, 5, 5, 0.65, [-1.95, -3.6, -3.6], (x, y, z) => (z === 0 && y === 2 && (x === 1 || x === 4) ? '#2f7d3f' : z === 0 && y === 3 && (x === 2 || x === 3) ? '#ff9ab5' : z === 0 && y === 4 ? '#fff3e2' : fur())), box(-1.9, -4.7, -2.8, 1.1, 1.2, 0.7, '#d98232'), box(0.8, -4.7, -2.8, 1.1, 1.2, 0.7, '#d98232'), voxels(4, 4, 7, 0.65, [-1.3, -1.6, -1], (_x, y) => (y === 3 ? '#fff3e2' : fur()))),
    ...[[-1, -0.4], [1, -0.4], [-1, 2.6], [1, 2.6]].map(([x, z], i) => part('world', [...ct, ...at(x * 0.8, 0.9, z), rx(0, 0.6, 5, i % 3 ? Math.PI : 0)], box(-0.45, 0, -0.45, 0.9, 1.9, 0.9, i % 2 ? '#f09a45' : '#fff3e2'))),
    part('world', [...ct, ...at(0, -1.2, 3.4), rx(0.7, 0.2, 3), ry(0, 0.5, 2.5)], box(-0.4, -0.4, 0, 0.8, 0.8, 3.6, '#d98232'), box(-0.4, -0.4, 3.4, 0.8, 0.8, 1, '#fff3e2'))]);

  // Аура
  add('fireflies', 'aura', 'Светлячки', 'Fireflies', Array.from({ length: 12 }, (_, i) => part('world', [ty(4 + (i * 7 % 19) - 4, 3, 0.8 + (i % 3) * 0.25, i * 1.9), spin(1, (i % 2 ? 1 : -1) * (0.3 + (i % 4) * 0.12), i * 2.4), tx(8 + (i % 4) * 1.9, 1.5, 1.3, i), sc(0.7, 0.4, 3 + (i % 3), i)], box(-0.45, -0.45, -0.45, 0.9, 0.9, 0.9, i % 3 ? '#e6ff7a' : '#fff6b0', 1))));
  const N1 = ['...aa', '...aa', '...a.', '...a.', '.aaa.', 'aaaa.', '.aa..']; const N2 = ['.aaaaaa', '.a....a', '.a....a', '.a....a', 'aa...aa', 'aa...aa'];
  add('music-notes', 'aura', 'Музыка', 'Music notes', Array.from({ length: 6 }, (_, i) => part('world', [ty(6 + (i % 3) * 4, 3.4, 1.3, i * 1.3), spin(1, 0.6, i * Math.PI / 3), tx(10.5 + (i % 2) * 1.8), ry(Math.PI / 2, 0.4, 1.7, i), rz(0, 0.25, 2.6, i)], art(i % 2 ? N1 : N2, { a: ['#6fe0ff', '#ff7eb6', '#ffd24a', '#a98bff', '#7fe08a', '#ff9a5c'][i] }, 0.55, [-1.6, -1.8, -0.3], 1))));
  add('bubbles', 'aura', 'Пузыри', 'Bubbles', Array.from({ length: 9 }, (_, i) => part('world', [ty(8 + (i * 5 % 15) - 5, 3.5, 0.7, i * 2.1), spin(1, 0.28 + (i % 3) * 0.1, i * 0.7), tx(8.5 + (i % 3) * 2), sc(0.55 + (i % 3) * 0.22, 0.05, 3, i)], voxels(6, 6, 6, 0.5, [-1.5, -1.5, -1.5], (x, y, z) => {
    const e = [x, y, z].filter((v) => v === 0 || v === 5).length;
    return e === 2 ? (x + y < 4 ? '#ffffff' : '#9fdcff') : null;
  }).map((b) => [...b.slice(0, 8), 1]))));
  const planet = (r, y, rate, ph, size, c, extra = []) => part('world', [ty(y), rz(0.18), spin(1, rate, ph), tx(r), spin(1, 1.2)], voxels(size, size, size, 0.6, [-size * 0.3, -size * 0.3, -size * 0.3], (x, yy, z) => (Math.hypot(x - (size - 1) / 2, yy - (size - 1) / 2, z - (size - 1) / 2) > size / 2 ? null : noise(c[yy % c.length], 0.05))), ...extra);
  add('planets', 'aura', 'Солнечная система', 'Solar system', [planet(8.5, 8, 1.3, 0, 3, ['#b9a18a']), planet(10.5, 8, 0.95, 2, 4, ['#3c7be8', '#4fa04a', '#3c7be8']), planet(12.8, 8, 0.7, 4, 4, ['#d1603a', '#b84e2c']), planet(15.6, 8, 0.45, 1, 6, ['#d9a86c', '#f0d4a4', '#c98a54']), planet(18.6, 8, 0.32, 3.4, 5, ['#e8cf94', '#d9b974'], [ring(13, 5.6, 0.55, 0, '#cbb48a')])]);
  const LEAF = ['..a..', '.aba.', 'aabaa', '.aba.', '..b..']; const LC = [['#e0662a', '#a8431a'], ['#f0a832', '#b87318'], ['#c9402c', '#8c2618'], ['#8fae3c', '#5f7a24']];
  add('autumn-leaves', 'aura', 'Осенние листья', 'Autumn leaves', Array.from({ length: 10 }, (_, i) => part('world', [ty(6 + (i * 7 % 17) - 4, 3.2, 0.8, i * 1.6), spin(1, 0.5 + (i % 3) * 0.1, i * 0.63), tx(9 + (i % 4) * 1.4), rx(0.3, 0.9, 1.4, i), spin(2, 0.7, i)], art(LEAF, { a: LC[i % 4][0], b: LC[i % 4][1] }, 0.5, [-1.25, -1.25, -0.2]))));
  const BW = ['.aa..', 'aaaa.', 'abaab', '.aaaa', '.aa..'];
  add('butterflies', 'aura', 'Бабочки', 'Butterflies', Array.from({ length: 5 }, (_, i) => {
    const o = [ty(6 + (i % 3) * 5, 2.6, 1.1, i * 1.8), spin(1, 0.55 + (i % 2) * 0.15, i * Math.PI * 0.4), tx(10 + (i % 2) * 2), rx(Math.PI / 2 - 0.5)];
    const c = [['#ff8a3c', '#2b1c1c'], ['#6fc3ff', '#1d2b52'], ['#ff7eb6', '#5b1d3c'], ['#ffd24a', '#5b4210'], ['#b98cff', '#2f1d5b']][i];
    return [part('world', o, box(-0.2, -1.2, -0.2, 0.4, 2.4, 0.4, c[1])), ...[1, -1].map((m) => part('world', [...o, sx(m), ry(-0.5, 0.75, 13, i)], art(BW, { a: c[0], b: c[1] }, 0.5, [0.1, -1.25, 0])))];
  }).flat());
}

// ================= КЛЮЧИ (1.6.1) =================
{
  // y — жёлтый, d — тень по краю, k — злые глаза и ухмылка (рисуются с обеих сторон).
  const KEY = ['....yyy....', '...yy.yy...', '...y...y...', '...yy.yy...', '..yyyyyyy..', '.yyyyyyyyy.', 'yykyyyyykyy', 'yykkyyykkyy', 'yyykkykkyyy', 'yyyyyyyyyyy', 'ykyyyyyyyky', 'yykkkkkkkyy', '.yyykkkyyy.', '..yyyyyyy..', '....yyy....', '....yyy....', '....yyy....', '....yyyyy..', '....yyyyy..', '....yyy....', '....yyyyyy.', '....yyyyyy.', '....yyy....'];
  const at2 = (x, y) => KEY[y]?.[x] || '.';
  const keyShape = voxels(11, 23, 4, 0.36, [-1.98, -4.1, -0.72], (x, y, z) => {
    const c = at2(x, y);
    const out = z === 0 || z === 3;
    if (c === '.' || (out && (y < 4 || y > 13))) return null;
    const edge = [at2(x - 1, y), at2(x + 1, y), at2(x, y - 1), at2(x, y + 1)].includes('.');
    if (out && edge) return null; // скруглённые края головы
    if (c === 'k' && out) return '#3a2a08';
    return noise(edge ? '#e8b400' : y < 9 ? '#ffd91f' : '#fccb12', 0.04);
  });
  add('keys', 'pet', 'Хитрые ключи', 'Sly keys', [0, 1, 2].map((i) => part('world', [...orbit(3, i, 11.5, 2 + i * 1.5, 0.7, 1.5), ry(-Math.PI / 2, 0.55, 1.4, i * 2), rz(0, 0.16, 2.2, i * 1.7)], keyShape)));
}

// ================= ФИГУРКА ДЛЯ ПРЕВЬЮ =================
const FACE = ['hhhhhhhh', 'hhhhhhhh', 'hssssssh', 'ssssssss', 'swessews', 'sssnnsss', 'ssmmmmss', 'ssmmmmss'];
const P = { h: '#4a2e18', s: '#dc9270', w: '#ffffff', e: '#5a3fa0', n: '#bd6b4e', m: '#7a4530' };
const limb = (x, y, w, h, fn) => voxels(w, h, 4, 1, [x, y, -2], fn);
const player = [part('head', [], voxels(8, 8, 8, 1, [-4, -8, -4], (x, y, z) => (z === 0 ? noise(P[FACE[y][x]], 0.03) : y < 2 || z > 5 || (y < 4 && z > 2) ? noise(P.h, 0.1) : noise(P.s, 0.03)))),
  part('body', [], limb(-4, 0, 8, 12, (x, y, z) => (y === 0 && z === 0 && (x === 3 || x === 4) ? P.s : noise('#12a5b5', 0.05)))),
  ...[-8, 4].map((x) => part('body', [], limb(x, 0, 4, 12, (_x, y) => (y < 5 ? noise('#12a5b5', 0.05) : noise(P.s, 0.03))))),
  ...[-4, 0].map((x) => part('body', [], limb(x, 12, 4, 12, (_x, y) => (y > 9 ? noise('#5d5d6b') : noise('#46379c', 0.05)))))];

const root = path.join(__dirname, '..');
const strip = ({ id, slot, parts }) => ({ id, slot, parts });
fs.writeFileSync(path.join(root, 'mod/common/resources/versus/cosmetics.json'), JSON.stringify({ items: items.map(strip) }));
fs.writeFileSync(path.join(root, 'src/renderer/cosmetics-data.js'), `'use strict';\n// Создано scripts/make-cosmetics.js — вручную не править.\nwindow.COSMETICS = ${JSON.stringify({ items, player })};\n`);
fs.writeFileSync(path.join(root, 'src/core/cosmetics-ids.json'), `${JSON.stringify(Object.fromEntries(items.map((i) => [i.id, i.slot])), null, 2)}\n`);
console.log(items.length, 'предметов;', items.map((i) => `${i.id}:${i.parts.reduce((s, p) => s + p.boxes.length, 0)}`).join(' '));

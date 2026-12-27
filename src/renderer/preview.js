'use strict';
// Небольшой программный 3D-рендер для превью: видеокарта не нужна, результат одинаков везде.
// Матрицы и операции анимации повторяют mod/common/java/versus/cosmetics/Cosmetics.java.
(() => {
  const FACES = [[0, 1, 2, 0, 1, 5, 0, 4, 5, 0, 4, 2], [3, 1, 5, 3, 1, 2, 3, 4, 2, 3, 4, 5], [0, 1, 2, 3, 1, 2, 3, 1, 5, 0, 1, 5], [0, 4, 5, 3, 4, 5, 3, 4, 2, 0, 4, 2], [3, 1, 2, 0, 1, 2, 0, 4, 2, 3, 4, 2], [0, 1, 5, 3, 1, 5, 3, 4, 5, 0, 4, 5]];
  const NORMALS = [[-1, 0, 0], [1, 0, 0], [0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1]];
  const LIGHT = [0.35, -0.75, -0.55];

  function translate(m, x, y, z) { for (let r = 0; r < 12; r += 4) m[r + 3] += m[r] * x + m[r + 1] * y + m[r + 2] * z; }
  function rotate(m, axis, a) {
    const s = Math.sin(a); const c = Math.cos(a); const i = (axis + 1) % 3; const j = (axis + 2) % 3;
    for (let r = 0; r < 12; r += 4) { const p = m[r + i]; const q = m[r + j]; m[r + i] = p * c + q * s; m[r + j] = q * c - p * s; }
  }
  function apply(m, o, t) {
    const v = o[2] + o[3] * Math.sin(o[4] * t + o[5]) + o[6] * t;
    if (o[0] === 0) translate(m, o[1] === 0 ? v : 0, o[1] === 1 ? v : 0, o[1] === 2 ? v : 0);
    else if (o[0] === 1) rotate(m, o[1], v);
    else for (let r = 0; r < 12; r += 4) for (let k = 0; k < 3; k++) if (o[1] === 3 || o[1] === k) m[r + k] *= v;
  }

  /** Рисует части на canvas. view: {yaw, pitch, scale (px на единицу), cx, cy — центр сцены в единицах модели} */
  function draw(canvas, parts, t, view) {
    const w = canvas.width; const h = canvas.height;
    let b = canvas.buf;
    if (!b || b.w !== w || b.h !== h) {
      const ctx = canvas.getContext('2d');
      const img = ctx.createImageData(w, h);
      b = canvas.buf = { w, h, ctx, img, px: new Uint32Array(img.data.buffer), z: new Float32Array(w * h) };
    }
    b.px.fill(0); b.z.fill(1e9);
    const { px, z: zb } = b;
    const q = new Float64Array(12);
    for (const part of parts) {
      // Лицом к зрителю игрок смотрит в -Z, поэтому камера стоит там же.
      const m = [view.scale, 0, 0, w / 2 - (view.ox || 0) * view.scale, 0, view.scale, 0, h / 2 - (view.oy || 0) * view.scale, 0, 0, view.scale, 0];
      rotate(m, 0, view.pitch); rotate(m, 1, view.yaw); translate(m, 0, -(view.cy || 0), 0);
      const base = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
      for (const o of part.ops) { apply(m, o, t); apply(base, o, t); }
      for (const f of [0, 1, 2, 3, 4, 5]) {
        const n = NORMALS[f];
        const rot = (k) => base[k] * n[0] + base[k + 1] * n[1] + base[k + 2] * n[2];
        const nx = rot(0); const ny = rot(4); const nz = rot(8);
        const len = Math.hypot(nx, ny, nz) || 1;
        const lit = 0.68 + 0.36 * Math.abs((nx * LIGHT[0] + ny * LIGHT[1] + nz * LIGHT[2]) / len) - (ny / len > 0.5 ? 0.2 : 0);
        for (const x of part.boxes) {
          if (!(x[7] & 1 << f)) continue;
          const F = FACES[f];
          for (let v = 0; v < 4; v++) {
            const a = x[F[v * 3]]; const c = x[F[v * 3 + 1]]; const d = x[F[v * 3 + 2]];
            for (let r = 0; r < 3; r++) q[v * 3 + r] = m[r * 4] * a + m[r * 4 + 1] * c + m[r * 4 + 2] * d + m[r * 4 + 3];
          }
          const k = x[8] ? 1.04 : lit;
          const ch = (s) => Math.min(255, (x[6] >> s & 255) * k) | 0;
          const color = 0xff000000 | ch(0) << 16 | ch(8) << 8 | ch(16);
          tri(px, zb, w, h, q, 0, 3, 6, color);
          tri(px, zb, w, h, q, 0, 6, 9, color);
        }
      }
    }
    b.ctx.putImageData(b.img, 0, 0);
  }

  function tri(px, zb, w, h, q, a, b, c, color) {
    const ax = q[a]; const ay = q[a + 1]; const bx = q[b]; const by = q[b + 1]; const cx = q[c]; const cy = q[c + 1];
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(area) < 1e-6) return;
    const x0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)); const x1 = Math.min(w - 1, Math.floor(Math.max(ax, bx, cx) - 0.5));
    const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)); const y1 = Math.min(h - 1, Math.floor(Math.max(ay, by, cy) - 0.5));
    const i = 1 / area; const e = -1e-4;
    for (let y = y0; y <= y1; y++) {
      const py = y + 0.5;
      for (let x = x0; x <= x1; x++) {
        const pxx = x + 0.5;
        const v = ((pxx - ax) * (cy - ay) - (cx - ax) * (py - ay)) * i;
        const u = ((bx - ax) * (py - ay) - (pxx - ax) * (by - ay)) * i;
        if (v < e || u < e || u + v > 1 - e) continue;
        const z = q[a + 2] + v * (q[b + 2] - q[a + 2]) + u * (q[c + 2] - q[a + 2]);
        const p = y * w + x;
        if (z < zb[p]) { zb[p] = z; px[p] = color; }
      }
    }
  }

  /** Подбирает масштаб, чтобы предмет целиком поместился в миниатюру. */
  function fit(parts, t, { yaw, pitch }, size) {
    let x0 = 1e9; let x1 = -1e9; let y0 = 1e9; let y1 = -1e9;
    for (const part of parts) {
      const m = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
      rotate(m, 0, pitch); rotate(m, 1, yaw);
      for (const o of part.ops) apply(m, o, t);
      for (const b of part.boxes) for (let c = 0; c < 8; c++) {
        const p = [b[c & 1 ? 3 : 0], b[c & 2 ? 4 : 1], b[c & 4 ? 5 : 2]];
        const x = m[0] * p[0] + m[1] * p[1] + m[2] * p[2] + m[3]; const y = m[4] * p[0] + m[5] * p[1] + m[6] * p[2] + m[7];
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
      }
    }
    return { yaw, pitch, scale: size * 0.86 / Math.max(x1 - x0, y1 - y0), ox: (x0 + x1) / 2, oy: (y0 + y1) / 2 };
  }

  /** Сдвигает оттенок; белое и серое сначала подкрашивает. */
  function tint(rgb, hue) {
    const [r, g, b] = [rgb >> 16 & 255, rgb >> 8 & 255, rgb & 255].map((v) => v / 255);
    const max = Math.max(r, g, b); const d = max - Math.min(r, g, b);
    let s = max ? d / max : 0;
    let h = !d ? 0 : max === r ? (g - b) / d : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
    if (s < 0.3) { h = hue / 60; s = 0.5; } else h += hue / 60;
    h = (h % 6 + 6) % 6;
    return [5, 3, 1].reduce((out, n) => { const k = (n + h) % 6; return out << 8 | Math.round((max - max * s * Math.max(0, Math.min(1, k, 4 - k))) * 255); }, 0);
  }

  const cache = new Map();
  /** Части всех надетых предметов: с перекраской и разведёнными по высоте спутниками. */
  function wornParts(items, hues = {}) {
    const pets = items.filter((i) => i.slot === 'pet');
    return items.flatMap((i) => {
      const hue = hues[i.id] || 0;
      const key = `${i.id}/${hue}`;
      if (!cache.has(key)) cache.set(key, hue ? i.parts.map((p) => ({ ...p, boxes: p.boxes.map((b) => [...b.slice(0, 6), tint(b[6], hue), b[7], b[8]]) })) : i.parts);
      const n = pets.indexOf(i);
      if (n < 0 || pets.length < 2) return cache.get(key);
      const place = [[0, 1, [0, -9, 8][n % 3], 0, 0, 0, 0], [1, 1, Math.PI * 2 * n / pets.length, 0, 0, 0, 0]];
      return cache.get(key).map((p) => (p.attach === 'world' ? { ...p, ops: [...place, ...p.ops] } : p));
    });
  }

  window.Preview = { draw, fit, tint, wornParts };
})();

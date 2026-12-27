'use strict';
// Рисует пиксельные иконки (блок травы, голова) и логотип в SVG.
const fs = require('fs');
const path = require('path');
const out = path.join(__dirname, '../src/renderer/assets');
let s = 7;
const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
const pick = (a) => a[Math.floor(rnd() * a.length)];
const N = 8;
const G = ['#74b03e', '#7ab743', '#6da83a', '#80bd49', '#76b340'];
const GL = ['#5a9130', '#639c35', '#52862c'];
const D = ['#8f5d39', '#835333', '#9a6641', '#784a2d'];
const DR = ['#7a4a2b', '#6d4126', '#845232', '#613820'];
let p = '';
const cell = (o, u, v, i, j, c) => {
  const pt = (a, b) => `${(o[0] + u[0] * a + v[0] * b).toFixed(2)},${(o[1] + u[1] * a + v[1] * b).toFixed(2)}`;
  p += `<path fill="${c}" stroke="${c}" stroke-width=".6" d="M${pt(i, j)}L${pt(i + 1, j)}L${pt(i + 1, j + 1)}L${pt(i, j + 1)}z"/>`;
};
const X = 28 / N; const Y = 15 / N; const Z = 33 / N;
for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
  cell([32, 1], [X, Y], [-X, Y], i, j, pick(G));
  const edge = j < 2 || (j === 2 && rnd() > 0.5);
  cell([4, 16], [X, Y], [0, Z], i, j, edge ? pick(GL) : pick(D));
  cell([32, 31], [X, -Y], [0, Z], i, j, edge ? pick(GL) : pick(DR));
}
fs.writeFileSync(path.join(out, 'block.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 65">${p}</svg>`);

const C = { h: '#3a2413', H: '#4a2e18', s: '#dc9270', S: '#e29c7b', d: '#cf8663', w: '#f4f2f7', e: '#5a3fa0', n: '#bd6b4e', m: '#c67a62' };
const face = ['hHhhHhhh', 'hhHhhhHh', 'HsSSsSsH', 'sSsSSsSs', 'swesdewS', 'sSdnndSs', 'dsmmmmsd', 'dsSssSsd'];
fs.writeFileSync(path.join(out, 'steve.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8" shape-rendering="crispEdges">${face.map((r, y) => [...r].map((c, x) => `<path fill="${C[c]}" d="M${x} ${y}h1v1h-1z"/>`).join('')).join('')}</svg>`);

const defs = '<defs><linearGradient id="a" x1="0" y1="0" x2=".6" y2="1"><stop stop-color="#8b4dff"/><stop offset=".55" stop-color="#9a5cff"/><stop offset="1" stop-color="#7a3cf0"/></linearGradient><linearGradient id="b" x1="1" y1="0" x2="0" y2="1"><stop stop-color="#a266ff"/><stop offset="1" stop-color="#b174ff"/></linearGradient><linearGradient id="c" x1="1" y1="0" x2="0" y2="1"><stop stop-color="#5b2fa3"/><stop offset="1" stop-color="#6d3bd0"/></linearGradient></defs>';
const mark = '<g stroke-linejoin="round"><path d="M72 1h24L68 56q-1.500 2-3 0l-4-8 9-21-14 2z" fill="url(#b)" stroke="url(#b)" stroke-width="1.500"/><path d="M55 29l15-2.500L58 52l-9-11z" fill="url(#c)"/><path d="M1 1h24l32 56H32z" fill="url(#a)" stroke="url(#a)" stroke-width="1.500"/><path d="M48.500 42L57 57H38z" fill="#6532b8"/></g>';
fs.writeFileSync(path.join(out, 'logo.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 97 58">${defs}${mark}</svg>`);
fs.writeFileSync(path.join(__dirname, '../build/icon.svg'), `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256">${defs}<rect x="8" y="8" width="240" height="240" rx="52" fill="#171723" stroke="#4e2b9d" stroke-width="4"/><g transform="translate(35 72) scale(1.920)">${mark}</g></svg>`);

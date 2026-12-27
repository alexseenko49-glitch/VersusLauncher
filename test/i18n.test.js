'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { translate } = require('../src/shared/i18n');

const src = path.join(__dirname, '../src');
const RU = /[а-яё]/i;
const files = ['core', 'main', 'renderer'].flatMap((d) => fs.readdirSync(path.join(src, d)).filter((f) => f.endsWith('.js') && !/^(texts|cosmetics-data)\.js$/.test(f)).map((f) => path.join(src, d, f)));

/** Все русские строки из кода; подстановки ${…} заменяем на «X». */
function strings(code) {
  code = code.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '');
  const out = [];
  for (const m of code.matchAll(/'((?:[^'\\\n]|\\.)*)'/g)) out.push(m[1]);
  for (const m of code.matchAll(/`((?:[^`\\]|\\.)*)`/g)) {
    let s = m[1]; let prev;
    do { prev = s; s = s.replace(/\$\{[^{}]*\}/g, 'X').replace(/\{[^{}$]*\}/g, (x) => (prev.includes(`\${${x}`) ? x : 'X')); } while (s !== prev);
    out.push(s.replace(/\\n/g, '\n'));
  }
  return out.filter((s) => RU.test(s));
}

test('каждая русская строка интерфейса имеет перевод', () => {
  const missing = [];
  for (const f of files) for (const s of strings(fs.readFileSync(f, 'utf8'))) if (s !== 'Русский' && RU.test(translate(s, 'en'))) missing.push(`${path.basename(f)}: ${s}`);
  const html = fs.readFileSync(path.join(src, 'renderer/index.html'), 'utf8');
  for (const m of html.matchAll(/>([^<>]*[а-яё][^<>]*)<|aria-label="([^"]+)"/gi)) { const s = (m[1] || m[2]).trim(); if (RU.test(translate(s, 'en'))) missing.push(`index.html: ${s}`); }
  assert.deepEqual(missing, []);
});

test('подстановки и чужой текст', () => {
  assert.equal(translate('Скачиваю файлы игры: 5 из 10 МБ', 'en'), 'Downloading game files: 5 of 10 MB');
  assert.equal(translate('245 из 480 МБ · 5.2 МБ/с · осталось 2 мин', 'en'), '245 of 480 MB · 5.2 MB/s · 2 min left');
  assert.equal(translate('Вася', 'en'), 'Вася');
  assert.equal(translate('Главная', 'ru'), 'Главная');
});

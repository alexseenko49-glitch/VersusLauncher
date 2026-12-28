'use strict';
// Чтение одного файла из zip без загрузки всего архива: ресурспаки и клиент игры бывают огромными.
const fsp = require('fs').promises;
const zlib = require('zlib');

/** range(from, to) → Buffer с байтами [from, to]. Возвращает null, если такого файла в архиве нет. */
async function readEntry(range, size, name) {
  const tail = await range(Math.max(0, size - 65557), size - 1);
  const end = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  if (end < 0) throw new Error('Архив повреждён.');
  const dirSize = tail.readUInt32LE(end + 12);
  const dirAt = tail.readUInt32LE(end + 16);
  const dir = await range(dirAt, dirAt + dirSize - 1);
  for (let p = 0; p + 46 <= dir.length;) {
    const n = dir.readUInt16LE(p + 28);
    if (dir.toString('utf8', p + 46, p + 46 + n) === name) {
      const at = dir.readUInt32LE(p + 42);
      const packed = dir.readUInt32LE(p + 20);
      const head = await range(at, at + 29);
      const from = at + 30 + head.readUInt16LE(26) + head.readUInt16LE(28);
      const data = await range(from, from + packed - 1);
      return dir.readUInt16LE(p + 10) === 8 ? zlib.inflateRawSync(data) : data;
    }
    p += 46 + n + dir.readUInt16LE(p + 30) + dir.readUInt16LE(p + 32);
  }
  return null;
}

async function readFileEntry(file, name) {
  const fh = await fsp.open(file, 'r');
  try {
    const { size } = await fh.stat();
    return await readEntry(async (from, to) => { const b = Buffer.alloc(Math.max(0, to - from + 1)); await fh.read(b, 0, b.length, from); return b; }, size, name);
  } finally { await fh.close(); }
}

module.exports = { readEntry, readFileEntry };

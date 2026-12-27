'use strict';
// Сетевые помощники: JSON-запросы и загрузка файлов с проверкой SHA-1.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { pipeline } = require('stream/promises');

const tls = require('net');

// Медленный или «половинчатый» IPv6 не должен съедать время: даём каждой попытке адреса больше 250 мс.
tls.setDefaultAutoSelectFamilyAttemptTimeout?.(1500);

// Способы скачивания по порядку. Первый рабочий запоминаем, при сбоях пробуем следующий.
let transports = [(...a) => globalThis.fetch(...a)];
let preferred = 0;
const setFetch = (...list) => { transports = list; preferred = 0; };

const STALL_MS = 40000; // столько ждём новых данных от уже начатой загрузки
const GIVE_UP_MS = 180000; // сдаёмся, только если вообще ничего не приходит три минуты
const SEGMENT = 4 * 1024 * 1024;
const sleep = (ms, signal) => new Promise((r) => {
  const done = () => { clearTimeout(t); signal?.removeEventListener('abort', done); r(); };
  const t = setTimeout(done, ms);
  signal?.addEventListener('abort', done);
});

function abortError() {
  const e = new Error('Отменено');
  e.name = 'AbortError';
  return e;
}
const throwIfAborted = (signal) => { if (signal?.aborted) throw abortError(); };
const hostOf = (url) => new URL(url).host;

async function request(url, opts = {}) {
  const { signal, tries = 5, ...rest } = opts;
  let last;
  for (let i = 0; i < tries; i++) {
    throwIfAborted(signal);
    const way = (preferred + i) % transports.length;
    try {
      const timeout = AbortSignal.timeout(60000);
      const res = await transports[way](url, { ...rest, signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
      // Тело читаем здесь же: обрыв посреди ответа — тоже повод повторить.
      const body = await res.arrayBuffer();
      if (res.ok) { preferred = way; return new Response(body, { status: res.status, headers: res.headers }); }
      last = new Error(`HTTP ${res.status}: ${url}`);
      last.status = res.status;
      if (res.status < 500 && ![403, 408, 429].includes(res.status)) break;
    } catch (e) {
      throwIfAborted(signal);
      last = new Error(`Нет связи с ${hostOf(url)} (${e.cause?.code || e.message})`);
    }
    if (i < tries - 1) await sleep(500 * 2 ** i, signal);
  }
  throw last;
}
const getJson = async (url, opts) => (await request(url, opts)).json();
const getText = async (url, opts) => (await request(url, opts)).text();

async function sha1File(file) {
  const h = crypto.createHash('sha1');
  await pipeline(fs.createReadStream(file), h);
  return h.digest('hex');
}

/** Файл уже на месте? Размер проверяем всегда, хеш — если размер неизвестен или попросили. */
async function isValid(file, { sha1, size } = {}, deep = false) {
  let st;
  try { st = await fsp.stat(file); } catch { return false; }
  if (!st.isFile() || st.size === 0 && size !== 0) return false;
  if (size != null && st.size !== size) return false;
  if (sha1 && (deep || size == null)) return (await sha1File(file)) === sha1;
  return true;
}

/** Антивирус в Windows любит на секунду занять новый файл — переименование повторяем. */
async function moveFile(from, to) {
  for (let i = 0; ; i++) {
    try { return await fsp.rename(from, to); } catch (e) {
      if (i >= 8 || !['EPERM', 'EBUSY', 'EACCES'].includes(e.code)) throw e;
      await sleep(150 * (i + 1));
    }
  }
}

/** Общее состояние одной большой загрузки: счётчики, скорость и решение «пора ли сдаться». */
class Session {
  constructor({ signal, onProgress, total = 0, filesTotal = 0 }) {
    Object.assign(this, { signal, onProgress, total, filesTotal, done: 0, files: 0, lastByte: Date.now(), samples: [] });
  }

  bytes(n) { this.done += n; this.lastByte = Date.now(); }

  report() {
    const now = Date.now();
    this.samples.push([now, this.done]);
    while (this.samples.length > 2 && now - this.samples[0][0] > 8000) this.samples.shift();
    const [t0, d0] = this.samples[0];
    const speed = now - t0 > 900 ? Math.max(0, (this.done - d0) / ((now - t0) / 1000)) : 0;
    this.onProgress?.({ done: Math.min(this.done, this.total || Infinity), total: this.total, files: this.files, filesTotal: this.filesTotal, speed, waiting: now - this.lastByte > 6000 });
  }
}

/**
 * Скачивает отрезок [start, end] в открытый файл. После обрыва продолжает с того же байта,
 * поэтому прогресс никогда не идёт назад. end = null — размер заранее неизвестен.
 */
async function fetchRange(url, fh, start, end, ses) {
  const { signal } = ses;
  let pos = start;
  let fails = 0;
  let notFound = 0;
  let last;
  for (let attempt = 0; ; attempt++) {
    throwIfAborted(signal);
    const way = (preferred + fails) % transports.length;
    const before = pos;
    const stall = new AbortController();
    let timer;
    const arm = () => { clearTimeout(timer); timer = setTimeout(() => stall.abort(), STALL_MS); };
    try {
      arm();
      const ranged = pos > 0 || (end != null && start > 0) || ses.ranged;
      const res = await transports[way](url, {
        signal: signal ? AbortSignal.any([signal, stall.signal]) : stall.signal,
        ...(ranged && { headers: { Range: `bytes=${pos}-${end ?? ''}` }, cache: 'no-store' }),
      });
      if (!res.ok) {
        await res.body?.cancel().catch(() => {});
        throw Object.assign(new Error(`HTTP ${res.status}: ${url}`), { status: res.status });
      }
      // Сервер проигнорировал Range и шлёт файл целиком: лишнее начало пропускаем.
      let skip = ranged && res.status === 200 ? pos : 0;
      const reader = res.body.getReader();
      try {
        for (;;) {
          const { done, value } = await reader.read();
          if (done) break;
          arm();
          let buf = value;
          if (skip) { const n = Math.min(skip, buf.length); skip -= n; buf = buf.subarray(n); ses.lastByte = Date.now(); }
          if (end != null && buf.length > end + 1 - pos) buf = buf.subarray(0, end + 1 - pos);
          if (!buf.length) { if (end != null && pos > end) break; continue; }
          await fh.write(buf, 0, buf.length, pos);
          pos += buf.length;
          ses.bytes(buf.length);
          if (end != null && pos > end) break;
        }
      } finally { reader.cancel().catch(() => {}); }
      if (end != null && pos <= end) throw new Error('Соединение оборвалось');
      preferred = way;
      return pos;
    } catch (e) {
      throwIfAborted(signal);
      last = e;
    } finally { clearTimeout(timer); }
    if (last.code === 'ENOSPC') throw new Error('На диске закончилось место. Освободи его и нажми «Играть» снова.');
    if (last.status === 404 && ++notFound >= 3) throw last;
    fails = pos > before ? 0 : fails + 1; // что-то пришло — связь есть, терпение обновляется
    if (fails >= 5 && Date.now() - ses.lastByte > GIVE_UP_MS) {
      throw last.status ? new Error(`Сервер ${hostOf(url)} не отвечает (код ${last.status}). Скачанное сохранено — попробуй позже.`) : new Error(`Нет связи с ${hostOf(url)}. Скачанное сохранено — проверь интернет и попробуй снова.`);
    }
    await sleep(Math.min(12000, 300 * 2 ** Math.min(fails, 6)) * (0.6 + Math.random() * 0.8), signal);
  }
}

/** Недокачанный файл: сам .part и список готовых кусков рядом, чтобы продолжить даже после перезапуска. */
class Partial {
  constructor(f) {
    this.f = f;
    this.tmp = `${f.path}.part`;
    this.map = `${f.path}.part.json`;
    this.big = f.size > SEGMENT * 2;
    this.segments = [];
    this.left = 0;
  }

  async open(ses) {
    await fsp.mkdir(path.dirname(this.tmp), { recursive: true });
    this.ready = new Set();
    if (this.big) {
      try {
        const m = JSON.parse(await fsp.readFile(this.map, 'utf8'));
        if (m.sha1 === this.f.sha1 && m.size === this.f.size && (await fsp.stat(this.tmp)).size === m.size) this.ready = new Set(m.ready);
      } catch { /* начинаем файл заново */ }
    }
    this.fh = await fsp.open(this.tmp, this.ready.size ? 'r+' : 'w');
    if (this.big && !this.ready.size) await this.fh.truncate(this.f.size);
    this.segments = [];
    if (this.big) {
      for (let a = 0; a < this.f.size; a += SEGMENT) {
        const b = Math.min(this.f.size, a + SEGMENT) - 1;
        if (this.ready.has(a)) ses.done += b - a + 1; else this.segments.push([a, b]);
      }
    } else this.segments.push([0, this.f.size != null ? this.f.size - 1 : null]);
    this.left = this.segments.length;
  }

  /** Куски заканчиваются одновременно, поэтому список пишем строго по очереди и подменяем целиком. */
  segmentDone(a) {
    this.left--;
    if (!this.big) return null;
    this.ready.add(a);
    this.saving = (this.saving || Promise.resolve()).then(async () => {
      await this.fh?.sync(); // сначала данные на диске, потом запись о них
      await fsp.writeFile(`${this.map}.tmp`, JSON.stringify({ sha1: this.f.sha1, size: this.f.size, ready: [...this.ready] }));
      await moveFile(`${this.map}.tmp`, this.map);
    }).catch(() => {});
    return this.saving;
  }

  async close() { await this.saving; await this.fh?.close().catch(() => {}); this.fh = null; }

  async finish() {
    await this.close();
    const { path: dest, sha1, executable } = this.f;
    if (sha1 && (await sha1File(this.tmp)) !== sha1) {
      await this.discard();
      throw Object.assign(new Error(`Файл повреждён при загрузке: ${path.basename(dest)}`), { corrupt: true });
    }
    await fsp.rm(dest, { force: true }).catch(() => {});
    await moveFile(this.tmp, dest);
    if (this.big) await fsp.rm(this.map, { force: true });
    if (executable && process.platform !== 'win32') await fsp.chmod(dest, 0o755);
  }

  async discard() {
    await this.close();
    await fsp.rm(this.tmp, { force: true }).catch(() => {});
    await fsp.rm(this.map, { force: true }).catch(() => {});
  }
}

/** Один файл (установщик, мод, json). */
async function download(url, dest, { sha1, size, signal, onBytes } = {}) {
  const ses = new Session({ signal });
  if (onBytes) { const add = ses.bytes.bind(ses); ses.bytes = (n) => { add(n); onBytes(n); }; }
  await getFiles([{ url, path: dest, sha1, size }], ses, 4);
}

/** Качает файлы: большие — кусками параллельно, мелкие — пачкой. Сбой одного файла не останавливает остальные. */
async function getFiles(files, ses, limit) {
  const queue = [];
  const parts = files.map((f) => new Partial(f));
  // Большие файлы начинаем первыми, чтобы в конце не ждать один длинный хвост.
  parts.sort((a, b) => (b.f.size || 0) - (a.f.size || 0));
  for (const p of parts) {
    if (p.big) for (let i = 0; i < Math.ceil(p.f.size / SEGMENT); i++) queue.push([p, i]); else queue.push([p, 0]);
  }
  // Большие файлы упираются в ширину канала, мелкие — в задержку сервера. Поэтому качаем их
  // одновременно двумя группами: мелких сразу много, иначе тысячи звуков тянутся в самом конце.
  const big = queue.filter(([p]) => p.big);
  const small = queue.filter(([p]) => !p.big);
  const errors = [];
  const opened = new Map();
  const work = async (order) => {
    while (order.length) {
      throwIfAborted(ses.signal);
      if (errors.length && Date.now() - ses.lastByte > GIVE_UP_MS) return;
      const [p] = order.shift();
      try {
        if (!opened.has(p)) opened.set(p, p.open(ses));
        await opened.get(p);
        const seg = p.segments.shift(); // пусто, если кусок скачан ещё в прошлый раз
        if (seg) {
          await fetchRange(p.f.url, p.fh, seg[0], seg[1], p.big ? Object.assign(Object.create(ses), { ranged: true, bytes: (n) => ses.bytes(n) }) : ses);
          await p.segmentDone(seg[0]);
        }
      } catch (e) {
        throwIfAborted(ses.signal);
        errors.push(e);
        p.failed = true;
      }
      if (!p.left && !p.failed && !p.finished) {
        p.finished = true;
        try { await p.finish(); ses.files++; } catch (e) {
          if (!e.corrupt || (p.f.retries = (p.f.retries || 0) + 1) > 3) errors.push(e);
          else {
            // Пришёл испорченный файл: качаем его заново отдельно, не трогая счётчик общего прогресса.
            const quiet = Object.assign(Object.create(ses), { bytes: () => { ses.lastByte = Date.now(); }, done: 0 });
            await getFiles([p.f], quiet, 4).then(() => { ses.files++; }, (e2) => { throwIfAborted(ses.signal); errors.push(e2); });
          }
        }
      }
    }
  };
  try {
    const res = await Promise.allSettled([
      ...Array.from({ length: Math.min(Math.ceil(limit / 6), big.length) }, () => work(big)),
      ...Array.from({ length: Math.min(limit, small.length) }, () => work(small)),
    ]);
    throwIfAborted(ses.signal);
    const bad = res.find((r) => r.status === 'rejected');
    if (bad) throw bad.reason;
    if (errors.length) throw errors[0];
  } finally {
    for (const p of parts) if (p.fh) { await p.close(); if (!p.big) await p.discard(); }
  }
}

/** Параллельный обход; при первой ошибке новые задачи не запускаются. */
async function pool(items, limit, fn) {
  let i = 0;
  let failed = false;
  const run = async () => {
    while (!failed && i < items.length) {
      const item = items[i++];
      try { await fn(item); } catch (e) { failed = true; throw e; }
    }
  };
  const results = await Promise.allSettled(Array.from({ length: Math.min(limit, items.length) }, run));
  const bad = results.find((r) => r.status === 'rejected');
  if (bad) throw bad.reason;
}

/** Скачать набор файлов {url,path,sha1,size}, пропуская готовые. */
async function downloadAll(files, { signal, onProgress, limit = 48, deep = false } = {}) {
  const unique = [...new Map(files.map((f) => [f.path, f])).values()];
  const todo = [];
  await pool(unique, 32, async (f) => {
    throwIfAborted(signal);
    if (!(await isValid(f.path, f, deep))) todo.push(f);
  });
  if (!todo.length) return 0;
  const ses = new Session({ signal, onProgress, total: todo.reduce((s, f) => s + (f.size || 0), 0), filesTotal: todo.length });
  ses.report();
  const tick = setInterval(() => ses.report(), 250);
  try { await getFiles(todo, ses, limit); } finally { clearInterval(tick); }
  ses.report();
  return todo.length;
}

module.exports = { setFetch, request, getJson, getText, download, downloadAll, pool, isValid, throwIfAborted, abortError };

'use strict';
// Сетевые помощники: JSON-запросы и загрузка файлов с проверкой SHA-1.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { Readable, Transform } = require('stream');
const { pipeline } = require('stream/promises');

let fetchImpl = (...a) => globalThis.fetch(...a);
const setFetch = (f) => { fetchImpl = f; };

const STALL_MS = 30000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function abortError() {
  const e = new Error('Отменено');
  e.name = 'AbortError';
  return e;
}
const throwIfAborted = (signal) => { if (signal?.aborted) throw abortError(); };

async function request(url, opts = {}) {
  const { signal, tries = 3, ...rest } = opts;
  let last;
  for (let i = 0; i < tries; i++) {
    throwIfAborted(signal);
    try {
      const timeout = AbortSignal.timeout(STALL_MS);
      const res = await fetchImpl(url, { ...rest, signal: signal ? AbortSignal.any([signal, timeout]) : timeout });
      if (res.ok) return res;
      last = new Error(`HTTP ${res.status}: ${url}`);
      last.status = res.status;
      if (res.status < 500 && res.status !== 429) break;
    } catch (e) {
      throwIfAborted(signal);
      last = new Error(`Нет связи с ${new URL(url).host} (${e.cause?.code || e.message})`);
    }
    await sleep(400 * (i + 1));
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

async function download(url, dest, { sha1, size, signal, onBytes } = {}) {
  await fsp.mkdir(path.dirname(dest), { recursive: true });
  const tmp = `${dest}.${crypto.randomBytes(4).toString('hex')}.part`;
  let last;
  for (let i = 0; i < 4; i++) {
    throwIfAborted(signal);
    let got = 0;
    const stall = new AbortController();
    let timer;
    const arm = () => { clearTimeout(timer); timer = setTimeout(() => stall.abort(), STALL_MS); };
    try {
      arm();
      const res = await fetchImpl(url, { signal: signal ? AbortSignal.any([signal, stall.signal]) : stall.signal });
      if (!res.ok) {
        const e = new Error(`HTTP ${res.status}: ${url}`);
        e.fatal = res.status === 404 || res.status === 403;
        throw e;
      }
      const hash = crypto.createHash('sha1');
      const meter = new Transform({
        transform(chunk, _e, cb) {
          arm();
          got += chunk.length;
          hash.update(chunk);
          onBytes?.(chunk.length);
          cb(null, chunk);
        },
      });
      await pipeline(Readable.fromWeb(res.body), meter, fs.createWriteStream(tmp));
      if (sha1 && hash.digest('hex') !== sha1) throw new Error(`Файл повреждён при загрузке: ${path.basename(dest)}`);
      await fsp.rename(tmp, dest);
      return;
    } catch (e) {
      onBytes?.(-got);
      await fsp.rm(tmp, { force: true });
      throwIfAborted(signal);
      last = stall.signal.aborted ? new Error(`Сервер не отвечает: ${new URL(url).host}`) : e;
      if (e.fatal) break;
      await sleep(500 * (i + 1));
    } finally {
      clearTimeout(timer);
    }
  }
  throw last;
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
async function downloadAll(files, { signal, onProgress, limit = 24, deep = false } = {}) {
  const unique = [...new Map(files.map((f) => [f.path, f])).values()];
  const todo = [];
  await pool(unique, 32, async (f) => {
    throwIfAborted(signal);
    if (!(await isValid(f.path, f, deep))) todo.push(f);
  });
  const total = todo.reduce((s, f) => s + (f.size || 0), 0);
  let done = 0;
  let count = 0;
  const report = () => onProgress?.({ done, total, files: count, filesTotal: todo.length });
  report();
  await pool(todo, limit, async (f) => {
    await download(f.url, f.path, { ...f, signal, onBytes: (n) => { done += n; report(); } });
    if (f.executable && process.platform !== 'win32') await fsp.chmod(f.path, 0o755);
    count++;
    report();
  });
  return todo.length;
}

module.exports = { setFetch, request, getJson, getText, download, downloadAll, pool, isValid, throwIfAborted, abortError };

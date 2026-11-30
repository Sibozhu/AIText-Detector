// Model files in the browser's private storage (OPFS). Runs in the worker.
// First use: download the published files from Hugging Face or ModelScope (whichever answers faster,
// switching and resuming if one stalls), verify their SHA-256, convert to the two runtime files, and
// delete the 1.2 GB download. Later uses read the two runtime files directly.
import { Sha256 } from "./sha256.js";
import { parseSafetensors, buildEmbeddings, buildWeights, sourceBytes } from "./convert.js";

const DIR = "model-laya3-v1";
const STATE = "state.json";
const PROBE_BYTES = 256 * 1024, PROBE_MS = 8000, CONNECT_MS = 20000, STALL_MS = 20000, MAX_FAILS = 8;
const RUNTIME = { emb: "token_embeddings_fp16.bin", weights: "weights_fp16.bin", tok: "tokenizer.json", tokCfg: "tokenizer_config.json" };

const flat = (p) => p.replaceAll("/", "__");
const dir = async () => (await navigator.storage.getDirectory()).getDirectoryHandle(DIR, { create: true });
async function readJson(d, name) { try { return JSON.parse(await (await (await d.getFileHandle(name)).getFile()).text()); } catch { return null; } }
async function writeJson(d, name, obj) {
  const h = await (await d.getFileHandle(name, { create: true })).createSyncAccessHandle();
  try { const b = new TextEncoder().encode(JSON.stringify(obj)); h.truncate(0); h.write(b, { at: 0 }); h.flush(); } finally { h.close(); }
}
async function remove(d, name) { try { await d.removeEntry(name); } catch { /* not there */ } }

// True when the runtime files are in place for this manifest. Cheap; also callable from the side panel page.
export async function isPrepared(manifest) {
  try {
    const d = await dir(), st = await readJson(d, STATE);
    if (st?.prepared !== manifest.weights.sha256) return false;
    for (const [name, bytes] of [[RUNTIME.emb, manifest.embeddings.bytes], [RUNTIME.weights, manifest.weights.bytes]]) {
      if ((await (await d.getFileHandle(name)).getFile()).size !== bytes) return false;
    }
    return true;
  } catch { return false; }
}

export async function removeAll() { try { await (await navigator.storage.getDirectory()).removeEntry(DIR, { recursive: true }); } catch { /* nothing stored */ } }

async function fetchRange(url, from, to, signal) {
  const headers = from || to != null ? { Range: `bytes=${from}-${to ?? ""}` } : {};
  return fetch(url, { headers, signal, cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", redirect: "follow" });
}

// Time each source on the first 256 KB of the big file; fastest first, unreachable ones last.
async function rankSources(sources, path, log) {
  const timed = await Promise.all(sources.map(async (s) => {
    const ac = new AbortController(), timer = setTimeout(() => ac.abort(), PROBE_MS), t0 = performance.now();
    try {
      const res = await fetchRange(s.base + path, 0, PROBE_BYTES - 1, ac.signal);
      if (res.status !== 206 && res.status !== 200) throw new Error(`HTTP ${res.status}`);
      const reader = res.body.getReader(); let n = 0;
      while (n < PROBE_BYTES) { const { done, value } = await reader.read(); if (done) break; n += value.length; }
      ac.abort();
      if (n < PROBE_BYTES) throw new Error("响应不完整");
      return { s, ms: performance.now() - t0 };
    } catch (e) { return { s, ms: Infinity, err: e?.name === "AbortError" ? "超时" : String(e?.message ?? e) }; } finally { clearTimeout(timer); }
  }));
  log(timed.map((t) => `${t.s.name}:${Number.isFinite(t.ms) ? `${Math.round(t.ms)} 毫秒` : `连不上(${t.err})`}`).join(";"));
  return timed.sort((a, b) => a.ms - b.ms).map((t) => t.s);
}

// Download one file into `<name>.part`, resuming from whatever is already there, then verify its hash.
async function download(d, file, order, onProgress, isCancelled) {
  const name = flat(file.path), part = name + ".part";
  const fh = await d.getFileHandle(part, { create: true });
  const h = await fh.createSyncAccessHandle();
  try {
    let off = h.getSize();
    if (off > file.size) { h.truncate(0); off = 0; }
    let fails = 0, si = 0, lastErr = "";
    while (off < file.size) {
      if (isCancelled()) throw Object.assign(new Error("已取消下载"), { cancelled: true });
      if (fails >= MAX_FAILS) throw new Error(`下载 ${file.path} 失败:${lastErr}`);
      const src = order[si % order.length];
      const ac = new AbortController();
      let timer = setTimeout(() => ac.abort(), CONNECT_MS);
      const before = off, t0 = performance.now();
      try {
        const res = await fetchRange(src.base + file.path, off, null, ac.signal);
        if (res.status === 200 && off > 0) { h.truncate(0); off = 0; } // the server ignored the range: start over
        else if (res.status !== 206 && res.status !== 200) throw new Error(`HTTP ${res.status}`);
        const reader = res.body.getReader();
        for (;;) {
          clearTimeout(timer); timer = setTimeout(() => ac.abort(), STALL_MS);
          const { done, value } = await reader.read();
          if (done) break;
          if (off + value.length > file.size) throw new Error("文件比预期的长");
          h.write(value, { at: off }); off += value.length;
          onProgress({ file, done: off, source: src, speed: (off - before) / Math.max(0.2, (performance.now() - t0) / 1000) });
          if (isCancelled()) { ac.abort(); break; }
        }
        h.flush();
        if (off < file.size && !isCancelled()) throw new Error("连接中断");
      } catch (e) {
        if (isCancelled()) continue;
        lastErr = `${src.name}:${e?.name === "AbortError" ? "超时没有数据" : String(e?.message ?? e)}`;
        h.flush();
        // Progress made on this source resets the failure count; either way the next attempt uses the other source.
        fails = off > before ? 0 : fails + 1; si++;
        onProgress({ file, done: off, source: order[si % order.length], speed: 0, note: `${lastErr},换用 ${order[si % order.length].name} 续传` });
      } finally { clearTimeout(timer); }
    }
    onProgress({ file, done: off, verifying: true });
    const sha = new Sha256(), buf = new Uint8Array(4 << 20);
    for (let o = 0; o < file.size; o += buf.length) {
      const n = h.read(buf, { at: o });
      sha.update(n === buf.length ? buf : buf.subarray(0, n));
    }
    if (sha.hex() !== file.sha256) { h.truncate(0); throw new Error(`${file.path} 下载后校验不通过,已丢弃`); }
  } finally { h.close(); }
  // Verified: give it its final name.
  await remove(d, name);
  await fh.move(name);
}

async function readAll(d, name) {
  const h = await (await d.getFileHandle(name)).createSyncAccessHandle();
  try {
    const size = h.getSize(), out = new Uint8Array(size);
    for (let o = 0; o < size;) { const n = h.read(out.subarray(o, Math.min(size, o + (64 << 20))), { at: o }); if (!n) throw new Error(`读取 ${name} 失败`); o += n; }
    return out;
  } finally { h.close(); }
}

async function convert(d, manifest, status) {
  const srcName = flat(manifest.files[0].path);
  const src = await (await d.getFileHandle(srcName)).createSyncAccessHandle();
  try {
    const read = (o, n) => { const b = new Uint8Array(n); let got = 0; while (got < n) { const k = src.read(b.subarray(got), { at: o + got }); if (!k) throw new Error("模型文件读取不完整"); got += k; } return b; };
    const st = parseSafetensors(read);
    const total = sourceBytes(st, manifest); let done = 0;
    const tick = (n) => { done += n; status({ stage: "convert", progress: done / total, text: `转换为运行格式… ${Math.round((100 * done) / total)}%` }); };
    for (const [name, build, spec] of [[RUNTIME.emb, buildEmbeddings, manifest.embeddings], [RUNTIME.weights, buildWeights, manifest.weights]]) {
      const out = await (await d.getFileHandle(name, { create: true })).createSyncAccessHandle();
      try { out.truncate(0); let at = 0; build(read, st, spec, (b) => { out.write(b, { at }); at += b.length; }, tick); out.flush(); } finally { out.close(); }
    }
  } finally { src.close(); }
}

// Makes sure the runtime files exist (downloading and converting if allowed) and returns their bytes.
export async function loadModel(manifest, { allowDownload, prefer, sources, status, isCancelled = () => false }) {
  const d = await dir();
  if (!(await isPrepared(manifest))) {
    if (!allowDownload) throw Object.assign(new Error("检测模型还没有下载"), { code: "need-model" });
    try { await navigator.storage.persist?.(); } catch { /* best effort */ }
    const all = sources ?? manifest.sources;
    let order = all;
    const chosen = all.find((s) => s.id === prefer);
    if (chosen) order = [chosen, ...all.filter((s) => s !== chosen)];
    else {
      status({ stage: "probe", text: "测试下载源…" });
      let note = ""; order = await rankSources(all, manifest.files[0].path, (t) => { note = t; });
      status({ stage: "probe", text: "开始下载…", note: `下载源测速:${note}` });
    }
    const totalBytes = manifest.files.reduce((a, f) => a + f.size, 0);
    let base = 0;
    for (const file of manifest.files) {
      const name = flat(file.path);
      let have = 0; try { have = (await (await d.getFileHandle(name)).getFile()).size; } catch { have = -1; }
      if (have !== file.size) {
        await download(d, file, order, (p) => {
          const mb = (x) => (x / 1e6).toFixed(0);
          status({ stage: "download", progress: (base + p.done) / totalBytes,
            text: p.verifying ? `校验 ${file.path}…` : `下载模型 ${mb(base + p.done)} / ${mb(totalBytes)} MB · ${p.source.name}` + (p.speed ? ` · ${(p.speed / 1e6).toFixed(1)} MB/s` : ""), note: p.note });
        }, isCancelled);
      }
      base += file.size;
    }
    await convert(d, manifest, status);
    for (const [from, to] of [[flat(manifest.files[1].path), RUNTIME.tok], [flat(manifest.files[2].path), RUNTIME.tokCfg]]) { await remove(d, to); await (await d.getFileHandle(from)).move(to); }
    await writeJson(d, STATE, { prepared: manifest.weights.sha256, at: Date.now() });
    await remove(d, flat(manifest.files[0].path)); // the 1.2 GB download is no longer needed
  }
  status({ stage: "embeddings", text: "读取词表向量…" });
  const emb = await readAll(d, RUNTIME.emb);
  status({ stage: "model", text: "读取模型权重…" });
  const weights = await readAll(d, RUNTIME.weights);
  const text = async (name) => new TextDecoder().decode(await readAll(d, name));
  return { emb, weights, tokenizerJson: JSON.parse(await text(RUNTIME.tok)), tokenizerConfig: JSON.parse(await text(RUNTIME.tokCfg)) };
}

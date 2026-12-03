// The detection model on this computer. The desktop app keeps it as plain files in its own data folder, each
// checked against the SHA-256 in model_manifest.json, and serves them to the widget page.
//
// Nothing is downloaded while a copy already exists on this computer: the 人乎 browser extension keeps the
// same files in the browser profile it was installed in (Chrome, Edge, Brave, …), and the Hugging Face and
// ModelScope tools keep them in their caches. A copy found there is cloned (copy-on-write on APFS, so it
// takes no extra space), checked, and used. Only when none is found is the model downloaded, with the same
// sources, resuming and checks as the extension.
const fs = require("node:fs");
const fsp = fs.promises;
const os = require("node:os");
const path = require("node:path");
const crypto = require("node:crypto");
const { pipeline } = require("node:stream/promises");
const { Readable, Transform } = require("node:stream");

const STATE = "state.json";
const name = (file) => path.posix.basename(file.path);

async function sha256(file, onBytes) {
  const hash = crypto.createHash("sha256");
  for await (const chunk of fs.createReadStream(file, { highWaterMark: 4 << 20 })) { hash.update(chunk); onBytes?.(chunk.length); }
  return hash.digest("hex");
}
const statOf = async (p) => { try { return await fsp.stat(p); } catch { return null; } };
const readJson = async (p) => { try { return JSON.parse(await fsp.readFile(p, "utf8")); } catch { return null; } };

// ---- where copies may already be ----------------------------------------------------
function browserRoots() {
  const home = os.homedir();
  const list = process.platform === "darwin"
    ? [["Chrome", "Google/Chrome"], ["Chrome Beta", "Google/Chrome Beta"], ["Chrome Canary", "Google/Chrome Canary"], ["Chrome for Testing", "Google/Chrome for Testing"],
      ["Chromium", "Chromium"], ["Edge", "Microsoft Edge"], ["Brave", "BraveSoftware/Brave-Browser"], ["Arc", "Arc/User Data"], ["Vivaldi", "Vivaldi"]].map(([n, p]) => [n, path.join(home, "Library/Application Support", p)])
    : process.platform === "win32"
    ? [["Chrome", "Google/Chrome/User Data"], ["Edge", "Microsoft/Edge/User Data"], ["Brave", "BraveSoftware/Brave-Browser/User Data"], ["Chromium", "Chromium/User Data"], ["Vivaldi", "Vivaldi/User Data"]]
      .map(([n, p]) => [n, path.join(process.env.LOCALAPPDATA ?? path.join(home, "AppData/Local"), p)])
    : [["Chrome", ".config/google-chrome"], ["Chromium", ".config/chromium"], ["Edge", ".config/microsoft-edge"], ["Brave", ".config/BraveSoftware/Brave-Browser"]].map(([n, p]) => [n, path.join(home, p)]);
  return list;
}
const firefoxProfiles = () => {
  const home = os.homedir();
  return process.platform === "darwin" ? path.join(home, "Library/Application Support/Firefox/Profiles")
    : process.platform === "win32" ? path.join(process.env.APPDATA ?? path.join(home, "AppData/Roaming"), "Mozilla/Firefox/Profiles") : path.join(home, ".mozilla/firefox");
};

// Files under `root`, at most `depth` folders down, whose size is one of `sizes`. Links are not followed.
async function filesBySize(root, sizes, depth) {
  const out = [];
  async function walk(dir, d) {
    let entries; try { entries = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
    for (const e of entries) {
      const p = path.join(dir, e.name);
      if (e.isDirectory()) { if (d > 0) await walk(p, d - 1); }
      else if (e.isFile()) { const st = await statOf(p); if (st && sizes.has(st.size)) out.push({ path: p, size: st.size, dir }); }
    }
  }
  await walk(root, depth);
  return out;
}

class ModelStore {
  constructor({ dir, manifest, sources, extraSearch = [], searchOnly = false }) {
    this.dir = dir; this.manifest = manifest; this.sources = sources ?? manifest.sources;
    this.extraSearch = extraSearch; this.searchOnly = searchOnly;
    this.cancelled = false;
  }

  // The manifest file a served name refers to, or null.
  file(served) { return this.manifest.files.find((f) => name(f) === served) ? path.join(this.dir, served) : null; }

  // ready: every file is here and was checked. bytes: what a download would still fetch.
  async status() {
    const st = (await readJson(path.join(this.dir, STATE)))?.files ?? {};
    const missing = [];
    for (const f of this.manifest.files) {
      const s = await statOf(path.join(this.dir, name(f))), rec = st[name(f)];
      if (!s || s.size !== f.size || rec?.sha256 !== f.sha256 || rec.size !== s.size || rec.mtimeMs !== s.mtimeMs) missing.push(f);
    }
    return { ready: !missing.length, missing, bytes: missing.reduce((a, f) => a + f.size, 0), update: missing.length > 0 && Object.keys(st).length > 0 };
  }

  // Complete copies already on this computer, the likeliest first: [{ label, files: { name: absolute path } }].
  async find(folders = null) {
    const sizes = new Set(this.manifest.files.map((f) => f.size));
    const found = [];
    // A set of files of the right sizes, preferring ones that sit together in one folder.
    const assemble = (hits, label) => {
      const byDir = new Map();
      for (const h of hits) { if (!byDir.has(h.dir)) byDir.set(h.dir, []); byDir.get(h.dir).push(h); }
      const big = [...this.manifest.files].sort((a, b) => b.size - a.size)[0];
      for (const [, group] of byDir) {
        if (!group.some((h) => h.size === big.size)) continue;
        const files = {};
        for (const f of this.manifest.files) {
          const hit = group.find((h) => h.size === f.size) ?? hits.find((h) => h.size === f.size);
          if (!hit) return;
          files[name(f)] = hit.path;
        }
        found.push({ label, files });
        return;
      }
    };
    // The layout the model hubs use: the manifest's own relative paths under one folder.
    const byLayout = async (dir, label) => {
      const files = {};
      for (const f of this.manifest.files) {
        const p = path.join(dir, ...f.path.split("/")), s = await statOf(p);
        if (!s || s.size !== f.size) return false;
        files[name(f)] = p;
      }
      found.push({ label, files });
      return true;
    };
    const look = async (dir, label, depth) => { if (!(await byLayout(dir, label))) assemble(await filesBySize(dir, sizes, depth), label); };

    for (const dir of folders ?? this.extraSearch) await look(dir, folders ? "所选的文件夹" : dir, 4);
    if (folders || this.searchOnly) return found;

    // The browser extension's private storage, in every profile of every Chromium browser.
    for (const [browser, root] of browserRoots()) {
      if (!(await statOf(root))) continue;
      const names = (await readJson(path.join(root, "Local State")))?.profile?.info_cache ?? {};
      let profiles = []; try { profiles = (await fsp.readdir(root)).filter((p) => p === "Default" || /^Profile \d+$/.test(p)); } catch { /* unreadable */ }
      for (const p of profiles) {
        const who = names[p]?.name ? `${names[p].name}` : p;
        for (const sub of ["File System", "WebStorage"]) assemble(await filesBySize(path.join(root, p, sub), sizes, 6), `${browser}「${who}」里的人乎扩展`);
      }
    }
    try {
      for (const p of await fsp.readdir(firefoxProfiles())) assemble(await filesBySize(path.join(firefoxProfiles(), p, "storage/default"), sizes, 6), "Firefox 里的人乎扩展");
    } catch { /* no Firefox */ }
    // Hugging Face and ModelScope caches.
    const hf = process.env.HF_HUB_CACHE ?? path.join(process.env.HF_HOME ?? path.join(os.homedir(), ".cache/huggingface"), "hub");
    const repo = this.manifest.sources.find((s) => s.id === "hf")?.base.match(/huggingface\.co\/([^/]+)\/([^/]+)\//);
    if (repo) {
      const snaps = path.join(hf, `models--${repo[1]}--${repo[2]}`, "snapshots");
      try { for (const s of await fsp.readdir(snaps)) await byLayout(path.join(snaps, s), "Hugging Face 缓存"); } catch { /* not cached */ }
    }
    const ms = process.env.MODELSCOPE_CACHE ?? path.join(os.homedir(), ".cache/modelscope/hub");
    const msRepo = this.manifest.sources.find((s) => s.id === "ms")?.base.match(/modelscope\.cn\/models\/([^/]+)\/([^/]+)\//);
    if (msRepo) for (const d of [path.join(ms, msRepo[1], msRepo[2]), path.join(ms, "models", msRepo[1], msRepo[2])]) await byLayout(d, "魔搭缓存");
    return found;
  }

  // Clones a found copy in and checks it. onProgress({ text, progress }).
  async importFrom(copy, onProgress) {
    await fsp.mkdir(this.dir, { recursive: true });
    const total = this.manifest.files.reduce((a, f) => a + f.size, 0);
    let done = 0;
    for (const f of this.manifest.files) {
      const dst = path.join(this.dir, name(f)), tmp = dst + ".import";
      onProgress({ text: `从${copy.label}导入 ${name(f)}…`, progress: done / total });
      // Copy-on-write where the disk supports it (APFS, ReFS), a plain copy elsewhere.
      await fsp.copyFile(copy.files[name(f)], tmp, fs.constants.COPYFILE_FICLONE);
      const sum = await sha256(tmp, (n) => { done += n; onProgress({ text: `校验 ${name(f)}…`, progress: done / total }); });
      if (sum !== f.sha256) { await fsp.rm(tmp, { force: true }); throw new Error(`${copy.label}里的 ${name(f)} 与模型清单不符`); }
      await fsp.rename(tmp, dst);
      await this.record(f);
    }
  }

  async record(f) {
    const p = path.join(this.dir, STATE), st = (await readJson(p)) ?? { files: {} };
    const s = await fsp.stat(path.join(this.dir, name(f)));
    st.files[name(f)] = { sha256: f.sha256, size: s.size, mtimeMs: s.mtimeMs };
    await fsp.writeFile(p, JSON.stringify(st, null, 1));
  }

  // Downloads what is missing, from the fastest source (or `prefer`), resuming partial files. Same limits as the extension.
  async download({ prefer, fetch }, onProgress) {
    this.cancelled = false;
    await fsp.mkdir(this.dir, { recursive: true });
    const { missing: need } = await this.status();
    if (!need.length) return;
    let order = this.sources;
    const chosen = order.find((s) => s.id === prefer);
    if (chosen) order = [chosen, ...order.filter((s) => s !== chosen)];
    else {
      onProgress({ text: "测试下载源…" });
      const timed = await Promise.all(order.map(async (s) => {
        const ac = new AbortController(), t0 = Date.now(), timer = setTimeout(() => ac.abort(), 8000);
        try { const r = await fetch(s.base + need[0].path, { headers: { Range: "bytes=0-262143" }, signal: ac.signal }); await r.arrayBuffer(); if (!r.ok) throw new Error(); return { s, ms: Date.now() - t0 }; }
        catch { return { s, ms: Infinity }; } finally { clearTimeout(timer); }
      }));
      order = timed.sort((a, b) => a.ms - b.ms).map((t) => t.s);
    }
    const total = need.reduce((a, f) => a + f.size, 0);
    let base = 0;
    for (const f of need) {
      const dst = path.join(this.dir, name(f)), part = dst + ".part";
      let fails = 0, si = 0, last = "";
      for (;;) {
        if (this.cancelled) throw Object.assign(new Error("已暂停"), { code: "cancelled" });
        const have = (await statOf(part))?.size ?? 0;
        if (have > f.size) await fsp.rm(part, { force: true });
        if (have === f.size) break;
        if (fails >= 8) throw new Error(`下载 ${f.path} 失败：${last}`);
        const src = order[si % order.length], ac = new AbortController();
        let timer = setTimeout(() => ac.abort(), 20000), got = have, t0 = Date.now();
        this.abort = () => ac.abort();
        try {
          const res = await fetch(src.base + f.path, { headers: have ? { Range: `bytes=${have}-` } : {}, signal: ac.signal });
          if (res.status === 200 && have) { await fsp.rm(part, { force: true }); got = 0; } // the server ignored the range
          else if (res.status !== 206 && res.status !== 200) throw new Error(`HTTP ${res.status}`);
          const counter = new Transform({ transform: (chunk, _e, cb) => {
            clearTimeout(timer); timer = setTimeout(() => ac.abort(), 20000);
            got += chunk.length;
            onProgress({ text: `下载模型 ${Math.round((base + got) / 1e6)} / ${Math.round(total / 1e6)} MB · ${src.name} · ${((got - have) / 1e6 / Math.max(0.2, (Date.now() - t0) / 1000)).toFixed(1)} MB/s`, progress: (base + got) / total });
            cb(null, chunk);
          } });
          await pipeline(Readable.fromWeb(res.body), counter, fs.createWriteStream(part, { flags: got ? "a" : "w" }));
          fails = 0;
        } catch (e) {
          if (this.cancelled) continue;
          last = `${src.name}:${e?.name === "AbortError" ? "超时没有数据" : e?.message ?? e}`;
          fails = got > have ? 0 : fails + 1; si++;
          onProgress({ text: `${last}，换用 ${order[si % order.length].name} 续传`, progress: (base + got) / total });
        } finally { clearTimeout(timer); }
      }
      onProgress({ text: `校验 ${f.path}…`, progress: (base + f.size) / total });
      if ((await sha256(part)) !== f.sha256) { await fsp.rm(part, { force: true }); throw new Error(`${f.path} 下载后校验不通过，已丢弃`); }
      await fsp.rename(part, dst);
      await this.record(f);
      base += f.size;
    }
  }
  cancel() { this.cancelled = true; this.abort?.(); }

  async remove() { await fsp.rm(this.dir, { recursive: true, force: true }); }
}

module.exports = { ModelStore };

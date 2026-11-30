// Validate the reviewed allowlist and build the index that the extension and the website use.
//
//   node scripts/allowlist.mjs check                  every entry: format, dates, duplicates
//   node scripts/allowlist.mjs check --online \       a pull request: also check ownership files and
//        --pr-author <login> --added "<files>" \      that new entries were filed by the PR's author
//        --modified "<files>"
//   node scripts/allowlist.mjs index <out.json>       write the compact index
//
// No dependencies, so the pull-request check runs without npm ci.
import { readFileSync, readdirSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { basename, dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { AUTHOR_TYPES, CONTENT_TYPES, OWNERSHIP_METHODS, REASONS, TYPES, entryKey, indexEntry, normalizeUrl } from "../src/allowlist.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
// ALLOWLIST_DIR points the scripts (and the extension build) at another folder, e.g. allowlist/examples for a demo.
export const ENTRIES_DIR = process.env.ALLOWLIST_DIR ? resolve(process.env.ALLOWLIST_DIR) : join(ROOT, "allowlist", "entries");

const ID = /^[a-z0-9][a-z0-9._-]{1,99}$/;
const LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38}$/;
const ZHIHU_ID = /^\d{1,20}$/;
const ZHIHU_TOKEN = /^[A-Za-z0-9._-]{1,64}$/;
const KEYS = new Set(["$schema", "id", "type", "target", "title", "reason", "evidence", "submitted_by", "submitted_at", "covers_until", "ownership", "note", "revoked"]);
// Hosts where many people publish. A whole-site entry there would cover strangers' writing, so it must
// name the author's own section (a path), and ownership is shown on a profile page, not a host-wide file.
const ZHIHU_HOSTS = new Set(["zhihu.com", "zhuanlan.zhihu.com", "m.zhihu.com"]);
const SHARED_HOSTS = new Set(["mp.weixin.qq.com", "weixin.qq.com", "weibo.com", "weibo.cn", "douban.com", "jianshu.com", "blog.csdn.net", "csdn.net",
  "juejin.cn", "bilibili.com", "xiaohongshu.com", "toutiao.com", "baijiahao.baidu.com", "sohu.com", "163.com", "qq.com", "segmentfault.com",
  "cnblogs.com", "medium.com", "substack.com", "github.com", "x.com", "twitter.com", "reddit.com", "quora.com", "linkedin.com", "facebook.com", "wikipedia.org"]);

const isHttp = (s) => typeof s === "string" && normalizeUrl(s) !== null;
const hostOf = (s) => new URL(normalizeUrl(s)).hostname;
function isDay(s) {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}
// Tomorrow in UTC: a date written in a time zone ahead of UTC is not "in the future".
const tomorrow = () => new Date(Date.now() + 86400e3).toISOString().slice(0, 10);
const text = (s, max) => typeof s === "string" && s.trim().length > 0 && s.length <= max;

// Problems with one entry, as messages a contributor can act on. `file` is only used to check the id.
export function validateEntry(e, file = null) {
  const err = [];
  if (!e || typeof e !== "object" || Array.isArray(e)) return ["文件内容必须是一个 JSON 对象"];
  for (const k of Object.keys(e)) if (!KEYS.has(k)) err.push(`不认识的字段 "${k}"`);
  if (!ID.test(e.id ?? "")) err.push(`id 只能用小写字母、数字、"."、"_" 和 "-",长度 2–100,以字母或数字开头`);
  else if (file && basename(file) !== `${e.id}.json`) err.push(`文件名必须是 ${e.id}.json`);
  if (!TYPES.includes(e.type)) err.push(`type 必须是 ${TYPES.join(" / ")} 之一`);
  const t = e.target;
  if (e.type === "zhihu-answer" || e.type === "zhihu-article") { if (!ZHIHU_ID.test(t ?? "")) err.push(`${e.type} 的 target 是数字 id,写成字符串,例如 "123456789"`); }
  else if (e.type === "zhihu-author") { if (!ZHIHU_TOKEN.test(t ?? "")) err.push(`zhihu-author 的 target 是个人主页网址 zhihu.com/people/ 后面那一段`); }
  else if (e.type === "url") { if (!isHttp(t)) err.push("url 的 target 必须是 http(s) 网址"); }
  else if (e.type === "site") {
    if (!isHttp(t)) err.push("site 的 target 必须是 http(s) 网址");
    else {
      const u = new URL(normalizeUrl(t));
      if (u.search) err.push("site 的 target 不能带查询参数(? 后面的部分)");
      if (ZHIHU_HOSTS.has(u.hostname)) err.push("知乎上的作者请用 zhihu-author 类型,不要用 site");
      else if (SHARED_HOSTS.has(u.hostname) && u.pathname === "/") err.push(`${u.hostname} 上有很多作者,site 的 target 必须指向你自己的栏目(带路径),不能是整个网站`);
    }
  }
  if (!text(e.title, 200)) err.push("title 必填,不超过 200 字");
  if (!REASONS.includes(e.reason)) err.push(`reason 必须是 ${REASONS.join(" / ")} 之一`);
  if (!Array.isArray(e.evidence) || e.evidence.length < 1 || e.evidence.length > 10) err.push("evidence 至少 1 条、最多 10 条");
  else e.evidence.forEach((ev, i) => {
    if (!ev || typeof ev !== "object" || Array.isArray(ev)) { err.push(`evidence[${i}] 必须是 { "url": ..., "note": ... }`); return; }
    for (const k of Object.keys(ev)) if (k !== "url" && k !== "note") err.push(`evidence[${i}] 不认识的字段 "${k}"`);
    if (!isHttp(ev.url)) err.push(`evidence[${i}].url 必须是 http(s) 网址`);
    if (ev.note !== undefined && !text(ev.note, 300)) err.push(`evidence[${i}].note 不超过 300 字`);
  });
  if (!LOGIN.test(e.submitted_by ?? "")) err.push("submitted_by 必须是提交人的 GitHub 用户名");
  if (!isDay(e.submitted_at)) err.push("submitted_at 必须是 YYYY-MM-DD 格式的日期");
  else if (e.submitted_at > tomorrow()) err.push("submitted_at 不能是将来的日期");
  const authorLevel = AUTHOR_TYPES.includes(e.type);
  if (authorLevel) {
    if (!isDay(e.covers_until)) err.push(`${e.type} 必须写 covers_until(YYYY-MM-DD):核验覆盖这一天及以前发布的内容`);
    else if (isDay(e.submitted_at) && e.covers_until > e.submitted_at) err.push("covers_until 不能晚于 submitted_at:还没发布的内容无法核验");
  } else if (e.covers_until !== undefined) err.push("covers_until 只用于 zhihu-author 和 site");
  const o = e.ownership;
  if (o !== undefined) {
    if (!o || typeof o !== "object" || Array.isArray(o)) err.push('ownership 必须是 { "method": ..., "proof_url": ... }');
    else {
      for (const k of Object.keys(o)) if (k !== "method" && k !== "proof_url") err.push(`ownership 不认识的字段 "${k}"`);
      if (!OWNERSHIP_METHODS.includes(o.method)) err.push(`ownership.method 必须是 ${OWNERSHIP_METHODS.join(" / ")} 之一`);
      if (o.method === "profile" && !isHttp(o.proof_url)) err.push("ownership.method 为 profile 时,proof_url 必须是写有验证文字的页面网址");
      if (o.method === "well-known") {
        if (e.type !== "site") err.push("well-known 只能用于 site 类型");
        else if (isHttp(t) && SHARED_HOSTS.has(hostOf(t))) err.push(`${hostOf(t)} 不是你自己的域名,请改用 profile 方式证明身份`);
        if (o.proof_url !== undefined) err.push("well-known 方式不需要 proof_url");
      }
    }
  }
  if (authorLevel && o === undefined) err.push(`${e.type} 必须提供 ownership,证明提交人就是作者或站长`);
  if (e.reason === "author-verified" && o === undefined) err.push("reason 为 author-verified 时必须提供 ownership");
  if (e.note !== undefined && !text(e.note, 500)) err.push("note 不超过 500 字");
  if (e.revoked !== undefined) {
    const r = e.revoked;
    if (!r || typeof r !== "object" || !isDay(r.date) || !text(r.reason, 300) || Object.keys(r).some((k) => k !== "date" && k !== "reason")) {
      err.push('revoked 必须是 { "date": "YYYY-MM-DD", "reason": "撤销原因" }');
    }
  }
  return err;
}

// Every entry file, parsed. A file that is not valid JSON comes back with `error` set.
export function loadEntries(dir = ENTRIES_DIR) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir).filter((f) => f.endsWith(".json")).sort().map((f) => {
    const file = join(dir, f);
    try { return { file, entry: JSON.parse(readFileSync(file, "utf8")) }; } catch (e) { return { file, entry: null, error: `不是合法的 JSON:${e.message}` }; }
  });
}

// Problems across all entries: each entry's own, plus two live entries filed under the same key.
export function validateAll(items) {
  const problems = [];
  const seen = new Map();
  for (const { file, entry, error } of items) {
    if (error) { problems.push({ file, message: error }); continue; }
    for (const message of validateEntry(entry, file)) problems.push({ file, message });
    if (entry?.revoked) continue;
    const { key, prefix } = TYPES.includes(entry?.type) ? entryKey(entry) : {};
    const k = key ?? (prefix ? `site:${prefix}` : null);
    if (!k) continue;
    if (seen.has(k)) problems.push({ file, message: `和 ${relative(ROOT, seen.get(k))} 指向同一个内容(${k}),请修改已有记录` });
    else seen.set(k, file);
  }
  return problems;
}

// The compact index: live entries only, sorted by id, with the newest submission or revocation date.
export function buildIndex(items) {
  const entries = items.map((i) => i.entry).filter((e) => e && !e.revoked).sort((a, b) => (a.id < b.id ? -1 : 1)).map(indexEntry);
  const days = items.flatMap((i) => [i.entry?.submitted_at, i.entry?.revoked?.date]).filter(isDay).sort();
  return { format: 1, updated: days.at(-1) ?? null, count: entries.length, entries };
}

// Ownership of a site by a /.well-known file that names the submitter's GitHub account.
export async function checkWellKnown(e, fetchImpl = fetch) {
  const url = new URL("/.well-known/aitext-detector.txt", normalizeUrl(e.target)).href;
  let body;
  try {
    const res = await fetchImpl(url, { redirect: "follow", signal: AbortSignal.timeout(15000) });
    if (!res.ok) return `没能读取 ${url}(HTTP ${res.status})`;
    body = await res.text();
  } catch (err) { return `没能读取 ${url}:${err.message}`; }
  const login = e.submitted_by.toLowerCase();
  const named = body.split(/\r?\n/).map((l) => /^\s*github\s*[:=]\s*@?([A-Za-z0-9-]+)\s*$/i.exec(l)?.[1]?.toLowerCase()).filter(Boolean);
  return named.includes(login) ? null : `${url} 里没有 "github: ${e.submitted_by}" 这一行`;
}

async function main(argv) {
  const [cmd, ...rest] = argv;
  const opt = { online: false, prAuthor: null, added: [], modified: [] };
  for (let i = 0; i < rest.length; i++) {
    const a = rest[i];
    if (a === "--online") opt.online = true;
    else if (a === "--pr-author") opt.prAuthor = rest[++i] || null;
    else if (a === "--added" || a === "--modified") opt[a.slice(2)] = (rest[++i] ?? "").split(/\s+/).filter(Boolean).map((f) => resolve(ROOT, f));
    else if (cmd === "index" && !opt.out) opt.out = a;
    else throw new Error(`unknown argument ${a}`);
  }
  const items = loadEntries();
  if (cmd === "index") {
    if (!opt.out) throw new Error("usage: allowlist.mjs index <out.json>");
    mkdirSync(dirname(resolve(opt.out)), { recursive: true });
    writeFileSync(opt.out, JSON.stringify(buildIndex(items)));
    return 0;
  }
  if (cmd !== "check") throw new Error("usage: allowlist.mjs check|index");
  const gh = !!process.env.GITHUB_ACTIONS;
  const problems = validateAll(items), notices = [];
  const byFile = new Map(items.map((i) => [i.file, i.entry]));
  for (const file of opt.added) {
    const e = byFile.get(file);
    if (e && opt.prAuthor && e.submitted_by?.toLowerCase() !== opt.prAuthor.toLowerCase()) {
      problems.push({ file, message: `新记录的 submitted_by 应该是提交这个 PR 的账号 ${opt.prAuthor}` });
    }
  }
  for (const file of [...opt.added, ...opt.modified]) {
    const e = byFile.get(file);
    if (!e || e.revoked || validateEntry(e, file).length) continue;
    if (e.ownership?.method === "well-known") {
      if (opt.online) { const p = await checkWellKnown(e); if (p) problems.push({ file, message: p }); else notices.push({ file, message: "已通过 .well-known 文件确认站点归属" }); }
      else notices.push({ file, message: "加 --online 才会检查 .well-known 文件" });
    } else if (e.ownership?.method === "profile") {
      notices.push({ file, message: `需要维护者人工确认:${e.ownership.proof_url} 上写有 "aitext-detector:${e.submitted_by}"` });
    }
  }
  for (const { file, message } of notices) console.log(gh ? `::notice file=${relative(ROOT, file)}::${message}` : `note  ${relative(ROOT, file)}: ${message}`);
  for (const { file, message } of problems) console.log(gh ? `::error file=${relative(ROOT, file)}::${message}` : `error ${relative(ROOT, file)}: ${message}`);
  const live = items.filter((i) => i.entry && !i.entry.revoked).length;
  console.log(problems.length ? `${problems.length} 个问题,请修改后再提交。` : `核验名单格式正确:${items.length} 条记录,其中 ${live} 条生效。`);
  return problems.length ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).then((code) => process.exit(code), (e) => { console.error(e.message); process.exit(2); });
}

// Kept for tests: the enumerations the JSON Schema must agree with.
export const ENUMS = { TYPES, CONTENT_TYPES, AUTHOR_TYPES, REASONS, OWNERSHIP_METHODS };

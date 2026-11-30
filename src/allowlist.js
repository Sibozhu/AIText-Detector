// The reviewed allowlist: content that people showed to be human-written, matched locally in the browser.
// Shared by the extension (matching) and scripts/allowlist.mjs (validation and the published index).
// Nothing here talks to the network; the page being checked is never sent anywhere to be looked up.

// Entry types. Content entries name one piece of writing; author entries cover an author's or a site's
// writing published on or before the entry's `covers_until` date.
export const CONTENT_TYPES = ["zhihu-answer", "zhihu-article", "url"];
export const AUTHOR_TYPES = ["zhihu-author", "site"];
export const TYPES = [...CONTENT_TYPES, ...AUTHOR_TYPES];
export const REASONS = ["published-before-llm", "author-verified", "manual-review"];
export const OWNERSHIP_METHODS = ["well-known", "profile"];
export const REASON_LABEL = {
  "published-before-llm": "发布于大语言模型普及之前",
  "author-verified": "作者本人申请并证明了身份",
  "manual-review": "维护者根据提交的证据人工审核",
};
export const TYPE_LABEL = { "zhihu-answer": "知乎回答", "zhihu-article": "知乎文章", url: "网页", "zhihu-author": "知乎作者", site: "网站" };

// Query parameters that only track how a link was shared; they never change which article a URL shows.
const TRACKING = /^(utm_[a-z_]+|spm|fbclid|gclid|msclkid|mc_cid|mc_eid|igshid|share_[a-z_]+|sharer_[a-z_]+|scene|srcid|chksm|clicktime|enterid|isappinstalled|from|ref|ref_src|vd_source|xsec_token|xsec_source)$/i;
// A WeChat article link is identified by these four parameters; the rest describe the reader's session.
const WEIXIN_KEEP = new Set(["__biz", "mid", "idx", "sn"]);

// One spelling per page: https, no "www.", no fragment, no trailing slash, no tracking parameters,
// remaining parameters sorted. Returns null for anything that is not an http(s) URL.
export function normalizeUrl(href) {
  let u;
  try { u = new URL(String(href).trim()); } catch { return null; }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  const host = u.hostname.toLowerCase().replace(/\.$/, "").replace(/^www\./, "");
  if (!host) return null;
  let path = u.pathname.replace(/\/{2,}/g, "/").replace(/%[0-9a-f]{2}/gi, (m) => m.toUpperCase());
  if (path.length > 1) path = path.replace(/\/+$/, "");
  const keep = host === "mp.weixin.qq.com" && path === "/s" ? (k) => WEIXIN_KEEP.has(k) : (k) => !TRACKING.test(k);
  const params = [...u.searchParams].filter(([k]) => keep(k))
    .sort(([a, av], [b, bv]) => (a < b ? -1 : a > b ? 1 : av < bv ? -1 : av > bv ? 1 : 0));
  const qs = params.length ? `?${new URLSearchParams(params)}` : "";
  return `https://${host}${u.port ? `:${u.port}` : ""}${path}${qs}`;
}

// The key a piece of content is filed under. Zhihu answers and articles use their ids, so every URL
// form of the same answer (question permalink, short answer link, mobile link) matches one entry.
export function contentKey(href) {
  const n = normalizeUrl(href);
  if (!n) return null;
  const u = new URL(n);
  if (u.hostname === "zhihu.com" || u.hostname === "m.zhihu.com") {
    const a = /^\/(?:question\/\d+\/)?answer\/(\d+)$/.exec(u.pathname);
    if (a) return `zhihu-answer:${a[1]}`;
  }
  if (u.hostname === "zhuanlan.zhihu.com") {
    const p = /^\/p\/(\d+)$/.exec(u.pathname);
    if (p) return `zhihu-article:${p[1]}`;
  }
  return `url:${n}`;
}

// The URL without its query string, for site prefixes.
const pathOf = (n) => n.replace(/\?.*$/, "");

// Where an entry is filed. Content and author entries get a lookup key; sites get a URL prefix.
export function entryKey(e) {
  if (e.type === "zhihu-answer" || e.type === "zhihu-article") return { key: `${e.type}:${e.target}` };
  if (e.type === "url") return { key: contentKey(e.target) };
  if (e.type === "zhihu-author") return { key: `zhihu-author:${e.target}` };
  if (e.type === "site") { const n = normalizeUrl(e.target); return { prefix: n && pathOf(n) }; }
  return {};
}

// "YYYY-MM-DD" from an ISO date, a date-time, or a Unix time in seconds or milliseconds.
export function dayOf(value) {
  if (value == null || value === "") return null;
  const s = String(value).trim();
  let t;
  if (/^\d{9,10}$/.test(s)) t = Number(s) * 1000;
  else if (/^\d{12,13}$/.test(s)) t = Number(s);
  else t = Date.parse(s);
  if (!Number.isFinite(t)) return null;
  return new Date(t).toISOString().slice(0, 10);
}

// The compact form the extension carries: what is needed to match and to explain a match.
export function indexEntry(e) {
  const where = entryKey(e);
  return {
    id: e.id, type: e.type, scope: CONTENT_TYPES.includes(e.type) ? "content" : "author", ...where,
    title: e.title, reason: e.reason, submitted_at: e.submitted_at, ...(e.covers_until ? { covers_until: e.covers_until } : {}),
  };
}

// Look up content in a published index. `key` is a content key ("zhihu-answer:123") when the caller
// already knows it; otherwise it is derived from `url`. Returns null, or:
//   mode "verified": this content is covered by a review, either directly or because its author/site
//                    was reviewed and it was published on or before the review's cut-off date;
//   mode "noted":    the author/site was reviewed, but this content is newer or its date is unknown,
//                    so it is still scored and the badge only mentions the review.
export function createMatcher(index) {
  const content = new Map(), authors = new Map(), sites = [];
  for (const e of index?.entries ?? []) {
    if (!e || e.revoked) continue;
    if (e.scope === "content" && e.key) content.set(e.key, e);
    else if (e.type === "zhihu-author" && e.key) authors.set(e.key, e);
    else if (e.type === "site" && e.prefix && normalizeUrl(e.prefix) === e.prefix) sites.push(e);
  }
  // Longest prefix first, so a reviewed section of a site wins over the whole site.
  sites.sort((a, b) => b.prefix.length - a.prefix.length);
  function siteOf(url) {
    const n = normalizeUrl(url);
    if (!n) return null;
    const p = pathOf(n);
    return sites.find((s) => p === s.prefix || p.startsWith(s.prefix.endsWith("/") ? s.prefix : `${s.prefix}/`)) ?? null;
  }
  return {
    size: content.size + authors.size + sites.length,
    updated: index?.updated ?? null,
    match({ key = null, url = null, author = null, published = null } = {}) {
      const ck = key ?? (url ? contentKey(url) : null);
      const hit = ck ? content.get(ck) : null;
      if (hit) return { entry: hit, mode: "verified" };
      const owner = (author ? authors.get(`zhihu-author:${author}`) : null) ?? (url ? siteOf(url) : null);
      if (!owner) return null;
      const day = dayOf(published);
      return { entry: owner, mode: day && owner.covers_until && day <= owner.covers_until ? "verified" : "noted", published: day };
    },
  };
}

// One line for a tooltip or the side panel.
export function describeMatch(m) {
  if (!m) return "";
  const e = m.entry, what = TYPE_LABEL[e.type] ?? e.type;
  const reason = REASON_LABEL[e.reason] ?? e.reason;
  if (m.mode === "verified" && e.scope === "content") return `这篇内容已人工核验为人写:${reason}(${e.submitted_at} 提交,记录 ${e.id})。`;
  if (m.mode === "verified") return `${what}「${e.title}」已人工核验,${e.covers_until} 及以前发布的内容视为人写;这篇发布于 ${m.published}(记录 ${e.id})。`;
  return `${what}「${e.title}」已人工核验,但核验只覆盖 ${e.covers_until} 及以前发布的内容${m.published ? `,这篇发布于 ${m.published}` : ",这篇的发布日期未知"},所以仍照常检测(记录 ${e.id})。`;
}

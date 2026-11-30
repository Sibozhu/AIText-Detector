// Injected into the page on demand. Returns the text to analyse; nothing leaves the browser.
import { Readability } from "@mozilla/readability";
import { ANSWER_CARDS, cardMeta, questionRoute } from "./zhihu_cards.js";

const BLOCK = "p,li,h1,h2,h3,h4,h5,h6,blockquote,pre,td,figcaption";

function linesFromLive(root) {
  // innerText follows rendered layout, so hidden nodes and scripts are skipped.
  return root.innerText.split(/\n+/).map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);
}

const GROUP = BLOCK + ",div,section,article,dd,dt,th,caption,body";
function linesFromDetached(root) {
  // Consecutive text nodes that share the nearest block-level ancestor form one paragraph, in document
  // order, so text sitting directly in a parent <li>, <blockquote> or <section> is kept and text on
  // either side of a child block is not glued together.
  const out = [];
  let host = null, cur = "";
  const w = root.ownerDocument.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    // A <br> separates words; without this English lines would be glued together.
    if (n.nodeType === 1) { if (n.tagName === "BR") cur += " "; continue; }
    const h = n.parentElement?.closest(GROUP) || root;
    if (h !== host) { out.push(cur); cur = ""; host = h; }
    cur += n.nodeValue;
  }
  out.push(cur);
  return out.map((t) => t.replace(/\s+/g, " ").trim()).filter(Boolean);
}

function mostVisible(nodes) {
  // The node with the largest visible area; if none is in view, the one closest to the viewport centre.
  let best = null, bestArea = 0, near = null, nearDist = Infinity;
  const vh = window.innerHeight;
  for (const n of nodes) {
    const r = n.getBoundingClientRect();
    if (!r.width && !r.height) continue; // not rendered
    const visible = Math.max(0, Math.min(r.bottom, vh) - Math.max(r.top, 0)) * Math.max(0, r.width);
    if (visible > bestArea) { best = n; bestArea = visible; }
    const dist = r.top > vh / 2 ? r.top - vh / 2 : r.bottom < vh / 2 ? vh / 2 - r.bottom : 0;
    if (dist < nearDist) { near = n; nearDist = dist; }
  }
  return best || near;
}

const ROOT_ATTR = "data-zh-ai-root";
function markRoot(el, kind = "") {
  document.querySelectorAll(`[${ROOT_ATTR}]`).forEach((e) => e.removeAttribute(ROOT_ATTR));
  (el && el.nodeType === 1 ? el : document.body).setAttribute(ROOT_ATTR, kind);
}

// When the page says it was published, and on zhihu who wrote it, for matching the reviewed allowlist.
function pageMeta(root) {
  const zhihu = root?.closest?.(".ContentItem") ?? document.querySelector(".Post-Main, .Post-Header");
  if (zhihu && /(^|\.)zhihu\.com$/.test(location.hostname)) return cardMeta(zhihu);
  const attr = (sel) => document.querySelector(sel)?.getAttribute("content") || null;
  let published = attr('meta[property="article:published_time"]') ?? attr('meta[itemprop="datePublished"]')
    ?? attr('meta[name="publishdate"]') ?? attr('meta[name="pubdate"]') ?? null;
  if (!published) {
    for (const s of document.querySelectorAll('script[type="application/ld+json"]')) {
      let d; try { d = JSON.parse(s.textContent); } catch { continue; }
      const found = [d, ...(Array.isArray(d) ? d : []), ...(Array.isArray(d?.["@graph"]) ? d["@graph"] : [])].find((o) => typeof o?.datePublished === "string");
      if (found) { published = found.datePublished; break; }
    }
  }
  if (!published && location.hostname === "mp.weixin.qq.com") {
    const m = /(\d{4})年(\d{1,2})月(\d{1,2})日/.exec(document.querySelector("#publish_time")?.textContent ?? "");
    if (m) published = `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  }
  return { author: null, published };
}

function extract() {
  const r = extractText();
  if (r.source === "selection" || r.list !== undefined) return r;
  return { ...r, ...pageMeta(document.querySelector(`[${ROOT_ATTR}]`)) };
}

function extractText() {
  const selection = window.getSelection?.();
  const sel = String(selection ?? "").trim();
  const base = { title: document.title, url: location.href };
  if (sel && selection.rangeCount) {
    const anc = selection.getRangeAt(0).commonAncestorContainer;
    markRoot(anc.nodeType === 1 ? anc : anc.parentElement, "sel");
    return { ...base, source: "selection", paragraphs: sel.split(/\n+/).map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean) };
  }
  const host = location.hostname;
  if (host === "mp.weixin.qq.com") {
    const el = document.querySelector("#js_content");
    if (el) {
      const title = document.querySelector("#activity-name")?.innerText.trim() || base.title;
      markRoot(el);
      return { ...base, title, source: "weixin", paragraphs: linesFromLive(el) };
    }
  }
  if (host === "zhihu.com" || host.endsWith(".zhihu.com")) {
    const route = questionRoute(location.pathname);
    if (route) {
      const answers = document.querySelectorAll(ANSWER_CARDS).length;
      if (route === "question" || answers > 1) return { ...base, source: "zhihu", list: answers, listKind: "question", paragraphs: [] };
    }
    // A list page (home feed, search, topic): many collapsed cards, each handled by the title badges instead.
    const listCards = document.querySelectorAll(".ContentItem.AnswerItem .ContentItem-title, .ContentItem.ArticleItem .ContentItem-title").length;
    if (listCards >= 2) return { ...base, source: "zhihu", list: listCards, paragraphs: [] };
    const nodes = [...document.querySelectorAll(".RichContent-inner, .Post-RichText, .RichText.ztext")];
    const el = mostVisible(nodes);
    if (el) markRoot(el);
    if (el) return { ...base, source: "zhihu", paragraphs: linesFromLive(el) };
  }
  try {
    const article = new Readability(document.cloneNode(true)).parse();
    if (article?.content) {
      const doc = new DOMParser().parseFromString(article.content, "text/html");
      const paragraphs = linesFromDetached(doc.body);
      if (paragraphs.join("").length >= 100) markRoot(document.body);
      if (paragraphs.join("").length >= 100) return { ...base, title: article.title || base.title, source: "readability", paragraphs };
    }
  } catch (e) { /* fall through */ }
  const arts = document.querySelectorAll("article");
  let root = document.querySelector("main, [role=main]") || (arts.length === 1 ? arts[0] : document.body);
  let paragraphs = linesFromLive(root);
  if (root !== document.body && !paragraphs.length) {
    root = document.body;
    paragraphs = linesFromLive(root);
  }
  markRoot(root);
  return { ...base, source: "page", paragraphs };
}

// ---- in-page highlighting -------------------------------------------------
const STYLE_ID = "zh-ai-detect-style";
const strip = (t) => t.replace(/\s+/g, "");

function ensureStyle() {
  if (document.getElementById(STYLE_ID)) return;
  const st = document.createElement("style");
  st.id = STYLE_ID;
  st.textContent = `
::highlight(zh-ai-weak) { background-color: rgba(255, 196, 0, 0.38); }
::highlight(zh-ai-strong) { background-color: rgba(230, 60, 45, 0.32); }
::highlight(zh-ai-flash) { background-color: rgba(31, 95, 191, 0.35); text-decoration: underline; }
.zh-ai-detect-flash { outline: 3px solid #1f5fbf !important; outline-offset: 2px; }`;
  (document.head || document.documentElement).append(st);
}

// For each paragraph text, find the smallest element inside the marked root that contains it.
// Repeated short lines (captions, repeated headings) match several elements; those are resolved
// by taking the candidate closest in document order to the chunk's longest paragraph.
function findElements(parts) {
  const root = document.querySelector(`[${ROOT_ATTR}]`) || document.body;
  const allowRoot = root !== document.body && root.getAttribute(ROOT_ATTR) === "sel";
  const all = [root, ...root.querySelectorAll("*")].filter((el) => el.tagName !== "SCRIPT" && el.tagName !== "STYLE");
  const order = new Map(all.map((el, i) => [el, i]));
  const cache = new Map();
  const text = (el) => { let t = cache.get(el); if (t === undefined) { t = strip(el.textContent); cache.set(el, t); } return t; };
  const candidates = (needle) => {
    let best = [], bestLen = Infinity;
    for (const el of all) {
      const t = text(el);
      if (!t.includes(needle)) continue;
      if (t.length < bestLen) { best = [el]; bestLen = t.length; } else if (t.length === bestLen) best.push(el);
    }
    return [best, bestLen];
  };
  const lookups = [];
  for (const part of parts) {
    const full = strip(part);
    if (full.length < 4) continue;
    // Prefer the element holding the whole paragraph; fall back to its opening words.
    let [cands, len] = candidates(full);
    if (!cands.length) [cands, len] = candidates(full.slice(0, 40));
    // Skip matches that are far larger than the paragraph: that is a container, not the paragraph.
    cands = cands.filter((el) => (el !== root || allowRoot) && len <= Math.max(full.length * 3, 200));
    if (cands.length) lookups.push({ full, cands });
  }
  if (!lookups.length) return [];
  const anchorLookup = lookups.reduce((a, b) => (b.full.length > a.full.length ? b : a));
  const anchor = order.get(anchorLookup.cands[0]);
  const found = [];
  for (const { cands } of lookups) {
    const el = cands.reduce((a, b) => (Math.abs(order.get(b) - anchor) < Math.abs(order.get(a) - anchor) ? b : a));
    if (!found.includes(el)) found.push(el);
  }
  return found;
}

// ---- sentence highlighting (CSS Custom Highlight API: the page's DOM is not modified) ----------
const HL_NAMES = { weak: "zh-ai-weak", strong: "zh-ai-strong" };
const SKIP_TEXT = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "TEXTAREA", "TEMPLATE"]);

// All text under the root with whitespace removed, plus where each text node starts in that string.
function textIndex(root) {
  const nodes = [], starts = [], shown = new Map();
  let text = "";
  const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    const par = n.parentElement;
    if (!par || SKIP_TEXT.has(par.tagName)) continue;
    // Skip text that is not rendered, to match the innerText-based extraction.
    let vis = shown.get(par);
    if (vis === undefined) { vis = par.checkVisibility ? par.checkVisibility() : true; shown.set(par, vis); }
    if (!vis) continue;
    const t = strip(n.nodeValue);
    if (!t) continue;
    nodes.push(n); starts.push(text.length); text += t;
  }
  return { nodes, starts, text };
}

// Position in the stripped string -> (text node, offset in the node's raw text).
function pointAt(index, pos, isEnd) {
  let lo = 0, hi = index.nodes.length - 1;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (index.starts[mid] <= pos) lo = mid; else hi = mid - 1; }
  // An end position that falls exactly on a node boundary belongs to the end of the previous node.
  if (isEnd && lo > 0 && index.starts[lo] === pos) lo--;
  const node = index.nodes[lo], raw = node.nodeValue;
  let need = pos - index.starts[lo], i = 0;
  for (; i < raw.length && need > 0; i++) if (!/\s/.test(raw[i])) need--;
  if (!isEnd) while (i < raw.length && /\s/.test(raw[i])) i++;
  return [node, i];
}

// Length-preserving case fold: CSS text-transform changes the case of extracted text but not of the text nodes.
const fold = (t) => t.replace(/\p{L}/gu, (c) => { const l = c.toLowerCase(); return l.length === c.length ? l : c; });
function occurrences(hay, needle, retry = true) {
  const out = [];
  for (let i = hay.indexOf(needle); i >= 0 && out.length < 50; i = hay.indexOf(needle, i + 1)) out.push(i);
  return out.length || !retry ? out : occurrences(fold(hay), fold(needle), false);
}

// Where the chunk sits in the page: the stripped-text position its anchor sentence maps to, minus the
// anchor's own stripped offset inside the chunk. Each sentence is then expected at base + its offset,
// which tells repeated sentences apart.
function resolver(index, anchor) {
  const hits = anchor?.text ? occurrences(index.text, strip(anchor.text)) : [];
  let base = hits.length ? hits[0] - anchor.off : null;
  return (text, off) => {
    const needle = strip(text);
    if (!needle) return null;
    const found = occurrences(index.text, needle);
    if (!found.length) return null;
    const want = base == null ? found[0] : base + off;
    const at = found.reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a));
    if (base == null) base = at - off;
    const range = document.createRange();
    range.setStart(...pointAt(index, at, false));
    range.setEnd(...pointAt(index, at + needle.length, true));
    return range;
  };
}

function rootsToSearch() {
  const root = document.querySelector(`[${ROOT_ATTR}]`) || document.body;
  return root === document.body ? [root] : [root, document.body];
}

// items: [{ text, level, off }] from one chunk; off = offset of the sentence in the chunk, counted
// without whitespace. anchor: { text, off } of the chunk's longest sentence. Returns { found, missed }.
function highlightSentences(items, anchor) {
  if (!globalThis.CSS?.highlights || typeof Highlight !== "function") return { found: 0, missed: items.length, unsupported: true };
  ensureStyle();
  let ranges = [];
  // If the marked root no longer holds the text (the page changed since extraction), try the whole page.
  for (const root of rootsToSearch()) {
    const resolve = resolver(textIndex(root), anchor);
    ranges = items.map((it) => { try { return resolve(it.text, it.off); } catch { return null; } });
    if (ranges.some(Boolean)) break;
  }
  let found = 0, missed = 0;
  const seen = new Set();
  ranges.forEach((range, k) => {
    if (!range || !range.getClientRects().length) { missed++; return; }
    const dupe = [...seen].some((r) => r.startContainer === range.startContainer && r.startOffset === range.startOffset && r.endContainer === range.endContainer && r.endOffset === range.endOffset);
    if (dupe) { missed++; return; }
    seen.add(range);
    const level = items[k].level, name = HL_NAMES[level] ?? HL_NAMES.weak;
    let hl = CSS.highlights.get(name);
    if (!hl) { hl = new Highlight(); hl.priority = level === "strong" ? 2 : 1; CSS.highlights.set(name, hl); }
    hl.add(range); found++;
  });
  return { found, missed };
}

function clearHighlights() {
  let n = 0;
  for (const name of Object.values(HL_NAMES)) { n += globalThis.CSS?.highlights?.get(name)?.size ?? 0; globalThis.CSS?.highlights?.delete(name); }
  return n;
}

function locate(parts) {
  ensureStyle();
  const el = findElements(parts)[0];
  if (!el) return false;
  el.scrollIntoView({ behavior: "smooth", block: "center" });
  el.classList.add("zh-ai-detect-flash");
  setTimeout(() => el.classList.remove("zh-ai-detect-flash"), 2500);
  return true;
}

// Scroll to one sentence and mark it briefly.
function locateSentence(item, anchor) {
  if (!globalThis.CSS?.highlights) return false;
  ensureStyle();
  let range = null;
  for (const root of rootsToSearch()) {
    try { range = resolver(textIndex(root), anchor)(item.text, item.off); } catch { range = null; }
    if (range) break;
  }
  if (!range || !range.getClientRects().length) return false;
  // Bring the enclosing element into any inner scroller first, then centre the sentence itself.
  range.startContainer.parentElement?.scrollIntoView({ block: "nearest" });
  const r = range.getBoundingClientRect();
  window.scrollBy({ top: r.top + r.height / 2 - window.innerHeight / 2, behavior: "smooth" });
  const hl = new Highlight(range); hl.priority = 3;
  CSS.highlights.set("zh-ai-flash", hl);
  setTimeout(() => { if (CSS.highlights.get("zh-ai-flash") === hl) CSS.highlights.delete("zh-ai-flash"); }, 2500);
  return true;
}

globalThis.__zhAiDetectPage = { extract, highlightSentences, clearHighlights, locate, locateSentence };

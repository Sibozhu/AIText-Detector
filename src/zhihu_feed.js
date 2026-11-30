// Score Zhihu cards as they come into view. Question pages show a badge below each answer's author row.
// The model runs in the extension's side panel; while the panel is closed the badges stay idle.
import { countTextChars, MIN_TEXT_CHARS, SHORT_TEXT_LABEL, shortTextMessage } from "./text_length.js";
import { ANSWER_CARDS, FEED_CARDS, cardIdentity, cardMeta, questionRoute } from "./zhihu_cards.js";

const MAX_CHARS = 2400; // only the beginning of long texts is scored, to keep browsing fast
const BLOCKS = new Set(["P", "LI", "H1", "H2", "H3", "H4", "H5", "H6", "BLOCKQUOTE", "PRE", "DIV", "UL", "OL", "FIGCAPTION", "TR", "HR", "SECTION"]);
const SKIP = new Set(["SCRIPT", "STYLE", "NOSCRIPT", "FIGURE", "IMG", "VIDEO", "SVG", "CODE", "PRE", "TABLE"]);

// Paragraphs of an HTML fragment, parsed inertly (nothing is loaded or executed).
function paragraphsOf(html) {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const out = []; let cur = "";
  const flush = () => { const t = cur.replace(/\s+/g, " ").trim(); if (t) out.push(t); cur = ""; };
  (function walk(node) {
    for (const c of node.childNodes) {
      if (c.nodeType === 3) cur += c.nodeValue;
      else if (c.nodeType === 1) {
        if (SKIP.has(c.tagName.toUpperCase()) || c.classList.contains("LinkCard") || c.classList.contains("video-box")) continue;
        if (c.tagName === "BR") { flush(); continue; }
        const block = BLOCKS.has(c.tagName);
        if (block) flush();
        walk(c);
        if (block) flush();
      }
    }
  })(doc.body);
  flush();
  return out;
}

function clip(paragraphs) {
  const out = []; let n = 0, total = 0;
  for (const p of paragraphs) {
    total += p.length;
    if (n >= MAX_CHARS) continue;
    const take = p.length <= MAX_CHARS - n + 200 ? p : p.slice(0, MAX_CHARS - n);
    out.push(take); n += take.length;
  }
  return { paragraphs: out, used: n, total };
}

const isExpanded = (card) => !card.querySelector(".RichContent.is-collapsed, .ContentItem-more");

// Ask the page helper for the full content, with the rendered answer or excerpt as a fallback.
function readCard(card) {
  let found = null;
  const on = (ev) => { try { found = JSON.parse(ev.detail); } catch { found = null; } };
  card.addEventListener("zhai:got", on, { once: true });
  card.dispatchEvent(new CustomEvent("zhai:get", { bubbles: true }));
  card.removeEventListener("zhai:got", on);
  if (found?.html) {
    return { ...clip(paragraphsOf(found.html)), scope: found.truncated ? "preview" : "full", via: found.via };
  }
  const rich = card.querySelector(".RichContent-inner .RichText") ?? card.querySelector('.RichContent-inner, [itemprop="text"], .RichText.ztext');
  if (!rich?.hasChildNodes()) return null;
  const expanded = isExpanded(card);
  const text = expanded ? rich.innerText : rich.innerText.replace(/阅读全文\s*$/, "").replace(/^[^:：\n]{1,20}[:：]\s*/, "");
  return { ...clip(text.split(/\n+/).map((t) => t.trim()).filter(Boolean)), scope: expanded ? "full" : "excerpt", via: "dom" };
}

const fallbackKeys = new WeakMap();
function keyOf(card) {
  const item = cardIdentity(card);
  if (item) return `${item.type}:${item.id}`;
  if (!questionRoute(location.pathname)) return null;
  if (!fallbackKeys.has(card)) fallbackKeys.set(card, `answer:${crypto.randomUUID()}`);
  return fallbackKeys.get(card);
}

// ---- badge ----
const BADGE = "zhai-badge";
const ANSWER_BADGE_ROW = "zhai-answer-badge-row";

function badgeHost(card) {
  if (questionRoute(location.pathname) && card.matches(ANSWER_CARDS)) {
    let row = card.querySelector(`:scope > .${ANSWER_BADGE_ROW}`);
    if (!row) {
      row = document.createElement("div");
      row.className = ANSWER_BADGE_ROW;
    }
    // Keep the badge outside the native author controls, including positioned follow buttons.
    const author = card.querySelector(":scope > .ContentItem-meta, :scope > .AuthorInfo, :scope > .AnswerItem-authorInfo");
    const before = author ? author.nextElementSibling : card.querySelector(':scope > .RichContent, :scope > .RichContent-inner, :scope > [itemprop="text"]') ?? card.firstElementChild;
    if (before !== row && (row.parentElement !== card || row.nextElementSibling !== before)) card.insertBefore(row, before);
    return row;
  }
  return card.querySelector(".ContentItem-title");
}

function pageCards() {
  if (questionRoute(location.pathname)) return document.querySelectorAll(ANSWER_CARDS);
  return [...document.querySelectorAll(FEED_CARDS)].filter((card) => card.querySelector(".ContentItem-title"));
}

function badgeOf(card) {
  const host = badgeHost(card);
  if (!host) return null;
  let b = card.querySelector(`.${BADGE}`);
  if (!b) {
    b = document.createElement("span"); b.className = BADGE; b.setAttribute("role", "img");
    const bar = document.createElement("span"); bar.className = "zhai-bar";
    const weak = document.createElement("i"); weak.className = "zhai-weak";
    const strong = document.createElement("i"); strong.className = "zhai-strong";
    bar.append(weak, strong);
    const num = document.createElement("span"); num.className = "zhai-num";
    b.append(bar, num);
  }
  if (b.parentElement !== host) {
    const previous = b.parentElement;
    host.prepend(b);
    if (previous?.classList.contains(ANSWER_BADGE_ROW)) previous.remove();
  }
  return b;
}

const SCOPE_NOTE = { full: "检测范围:全文", preview: "检测范围:试读部分(付费内容未展开)", excerpt: "检测范围:只有折叠时显示的摘要,没能读到全文" };
function paint(card, st) {
  const b = badgeOf(card);
  if (!b) return;
  const num = b.querySelector(".zhai-num"), weak = b.querySelector(".zhai-weak"), strong = b.querySelector(".zhai-strong");
  b.dataset.state = st.state; b.dataset.level = st.level ?? ""; b.dataset.scope = st.scope ?? ""; b.dataset.allow = st.allow?.mode ?? "";
  let pctWeak = 0, pctStrong = 0, label = "", tip = "";
  if (st.state === "done") {
    const r = st.result;
    pctStrong = (100 * r.strongChars) / Math.max(1, r.chars); pctWeak = (100 * (r.weakChars + r.strongChars)) / Math.max(1, r.chars);
    label = `${r.pct}% AI`;
    tip = `${r.sents} 句中 ${r.flagged} 句有 AI 信号(强信号 ${r.strong} 句),占已检测文字的 ${r.pct}%。\n整体分类分数 ${r.pAi.toFixed(2)}(阈值 ${r.aiThr.toFixed(2)},${r.pAi >= r.aiThr ? "判为 AI" : "判为人类"})。\n`
      + `${SCOPE_NOTE[st.scope]}${st.total > st.used ? `,只看了前 ${st.used} 字(共 ${st.total} 字)` : `,${st.used} 字`}。\n有 AI 信号不等于确定是 AI 写的。`
      + (st.allow ? `\n${st.allow.text}` : "");
  } else if (st.state === "verified") { label = "已核验"; tip = `${st.allow.text}\n核验名单:${st.allow.link}`; }
  else if (st.state === "queued") { label = "排队"; tip = "等待检测"; }
  else if (st.state === "running") { label = "检测中"; tip = "正在检测"; }
  else if (st.state === "idle" && port && enabled && st.paragraphs) { label = "排队"; tip = "等待检测:离屏幕中间近的先检测"; b.dataset.state = "queued"; }
  else if (st.state === "idle") { label = "未检测"; tip = idleTip ?? "打开扩展的侧边栏后会自动检测列表里的文章"; }
  else if (st.state === "skip") { label = st.label; tip = st.tip; }
  else if (st.state === "error") { label = "出错"; tip = st.tip ?? "检测失败"; }
  weak.style.width = `${pctWeak}%`; strong.style.width = `${pctStrong}%`;
  if (num.textContent !== label) num.textContent = label;
  b.title = tip; b.setAttribute("aria-label", `AI 检测:${label}。${tip}`);
}

// ---- scheduling ----
const states = new Map();  // key -> state; survives the page re-rendering a card
const cards = new Map();   // key -> Set of card elements currently showing that item
const waiting = [];        // keys whose text has not been sent yet, nearest-to-view last
let port = null, enabled = true, idleTip = null;

function setState(key, st) {
  states.set(key, st);
  for (const el of cards.get(key) ?? []) if (el.isConnected) paint(el, st);
  reportSoon();
}

// Counts for the side panel: how many cards were read in full, and how far scoring has got.
let reportTimer = null;
function report() {
  reportTimer = null;
  if (!port) return;
  const page = pageCards();
  const n = { cards: page.length, read: 0, full: 0, excerpt: 0, done: 0, verified: 0, skip: 0, wait: 0, error: 0, via: {} };
  for (const key of new Set(Array.from(page, (card) => card.dataset.zhaiKey))) {
    const st = states.get(key);
    if (!st) continue;
    n.read++; if (st.scope === "excerpt") n.excerpt++; else n.full++;
    if (st.state === "done") n.done++; else if (st.state === "verified") n.verified++; else if (st.state === "skip") n.skip++; else if (st.state === "error") n.error++; else n.wait++;
    if (st.via) n.via[st.via] = (n.via[st.via] ?? 0) + 1;
  }
  try { port.postMessage({ type: "stats", stats: n }); } catch { /* panel gone */ }
}
function reportSoon() { if (reportTimer == null) reportTimer = setTimeout(report, 400); }

function connect() {
  if (port || !chrome.runtime?.id) return;
  let p;
  try { p = chrome.runtime.connect({ name: "zhihu-feed" }); } catch { return; }
  port = p;
  p.onMessage.addListener((m) => {
    if (m.type === "hello" || m.type === "enabled") {
      enabled = m.enabled !== false; idleTip = m.tip ?? null;
      if (enabled) pump(); else idleAll();
      repaintIdle();
      reportSoon();
    }
    else if (m.type === "hold") { const st = states.get(m.key); if (st && (st.state === "queued" || st.state === "running")) { setState(m.key, { ...st, state: "idle" }); if (!waiting.includes(m.key)) waiting.push(m.key); } }
    else if (m.type === "running") { const st = states.get(m.key); if (st) setState(m.key, { ...st, state: "running", sentAt: Date.now() }); }
    else if (m.type === "allow") {
      // "verified": not scored at all; "noted": the author was reviewed, but this card is still scored.
      const st = states.get(m.key);
      if (st) { setState(m.key, { ...st, ...(m.mode === "verified" ? { state: "verified" } : {}), allow: { mode: m.mode, text: m.text, link: m.link } }); if (m.mode === "verified") pump(); }
    }
    else if (m.type === "result") { const st = states.get(m.key); if (st) setState(m.key, { ...st, state: "done", level: m.result.level, result: m.result }); pump(); }
    else if (m.type === "skip") { const st = states.get(m.key); if (st) setState(m.key, { ...st, state: "skip", label: m.label, tip: m.tip }); pump(); }
    else if (m.type === "error") { const st = states.get(m.key); if (st) setState(m.key, { ...st, state: "error", tip: m.message }); pump(); }
  });
  p.onDisconnect.addListener(() => { void chrome.runtime.lastError; if (port === p) { port = null; idleTip = null; idleAll(); repaintIdle(); } });
}

// Waiting cards read "排队" while the panel is connected and "未检测" otherwise: repaint them when that changes.
function repaintIdle() {
  for (const [key, st] of states) if (st.state === "idle") setState(key, st);
  for (const card of pageCards()) if (!states.has(card.dataset.zhaiKey) && card.querySelector(`.${BADGE}`)) paint(card, { state: "idle" });
}
// A request the panel never answered (it was reloaded, or the message was lost) must not block the two slots for ever.
const ANSWER_MS = 120000;
setInterval(() => {
  let freed = false; const now = Date.now();
  for (const [key, st] of states) if ((st.state === "queued" || st.state === "running") && now - (st.sentAt ?? now) > ANSWER_MS) {
    setState(key, { ...st, state: "idle" }); if (!waiting.includes(key)) waiting.push(key); freed = true;
  }
  if (freed || waiting.length) pump();
}, 5000);

// Unfinished items go back to idle (panel closed or feature switched off); finished ones keep their result.
function idleAll() {
  for (const [key, st] of states) if (st.state === "queued" || st.state === "running") { setState(key, { ...st, state: "idle" }); if (!waiting.includes(key)) waiting.push(key); }
}

// At most two texts are with the panel at a time; the next one is whichever waiting card is closest to the
// middle of the viewport, so fast scrolling does not leave the visible cards behind a long backlog.
const MAX_OUT = 2;
function distance(key) {
  let best = Infinity; const mid = innerHeight / 2;
  for (const el of cards.get(key) ?? []) { if (!el.isConnected) continue; const r = el.getBoundingClientRect(); best = Math.min(best, Math.abs((r.top + Math.min(r.bottom, r.top + 200)) / 2 - mid)); }
  return best;
}
function pump() {
  if (!port || !enabled) return;
  let out = 0; for (const st of states.values()) if (st.state === "queued" || st.state === "running") out++;
  while (out < MAX_OUT && waiting.length) {
    let bi = 0, bd = Infinity;
    for (let i = 0; i < waiting.length; i++) { const d = distance(waiting[i]); if (d <= bd) { bd = d; bi = i; } }
    const key = waiting.splice(bi, 1)[0], st = states.get(key);
    if (!st || st.state !== "idle") continue;
    setState(key, { ...st, state: "queued", sentAt: Date.now() });
    try { port.postMessage({ type: "score", key, paragraphs: st.paragraphs, meta: st.meta }); out++; } catch { setState(key, { ...st, state: "idle" }); waiting.push(key); return; }
  }
}

function prepare(card) {
  const key = card.dataset.zhaiKey;
  if (!card.isConnected || !key || states.has(key)) return;
  const t = readCard(card);
  if (!t) return; // The answer body may still be loading.
  const base = { scope: t.scope, via: t.via, used: t.used, total: t.total, paragraphs: t.paragraphs, meta: cardMeta(card) };
  const chars = countTextChars(t.paragraphs.join("\n"));
  if (chars < MIN_TEXT_CHARS) {
    const scopeNote = t.scope === "excerpt" ? "当前只读到摘要，展开全文后会重新检查。" : t.scope === "preview" ? "当前只读到试读部分。" : "";
    setState(key, { ...base, state: "skip", label: SHORT_TEXT_LABEL, tip: shortTextMessage(chars) + scopeNote });
    return;
  }
  setState(key, { ...base, state: "idle" });
  waiting.push(key); pump();
}

// Read a card's text only when it comes near the viewport.
const near = new IntersectionObserver((entries) => {
  for (const e of entries) if (e.isIntersecting) { near.unobserve(e.target); prepare(e.target); }
}, { rootMargin: "600px 0px 1200px 0px" });

function adopt(card) {
  const host = badgeHost(card);
  const key = keyOf(card);
  if (!key) return;
  const changed = card.dataset.zhaiKey !== key;
  if (changed) {
    cards.get(card.dataset.zhaiKey)?.delete(card);
    card.dataset.zhaiKey = key;
    if (!cards.has(key)) cards.set(key, new Set());
    cards.get(key).add(card);
  }
  const st = states.get(key);
  // An excerpt-only result is redone once the card has been expanded and the full text is in the page.
  if (st?.scope === "excerpt" && st.state !== "queued" && st.state !== "running" && isExpanded(card)) {
    states.delete(key); prepare(card); return;
  }
  if (changed || !host.querySelector(`:scope > .${BADGE}`)) paint(card, st ?? { state: "idle" });
  if (!st) near.observe(card);
}

let scanTimer = null;
function scan() {
  scanTimer = null;
  for (const card of pageCards()) adopt(card);
  for (const [key, set] of cards) { for (const el of set) if (!el.isConnected) set.delete(el); if (!set.size) cards.delete(key); }
  reportSoon();
}
new MutationObserver(() => { if (scanTimer == null) scanTimer = setTimeout(scan, 300); }).observe(document.documentElement, { childList: true, characterData: true, subtree: true });
chrome.runtime.onMessage.addListener((m) => { if (m?.type === "zhihu-feed-panel-ready") connect(); });
scan(); connect();

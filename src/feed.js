// Side-panel end of the zhihu list badges: content scripts send card texts over a port, this scores
// them one at a time on the shared worker and sends back a small summary per card.
import { makeChunks } from "./chunk.js";
import { countTextChars, MIN_TEXT_CHARS, SHORT_TEXT_LABEL, shortTextMessage } from "./text_length.js";
import { describeMatch } from "./allowlist.js";

const CHUNK = 800;
const CACHE_MAX = 500;
const SOME_PCT = 10; // share of flagged text at which a card not judged AI is still marked amber (this extension's own cut-off)
// A card key ("answer:123", "article:456") as the allowlist files the same content.
const allowKey = (key) => { const m = /^(answer|article):(\d+)$/.exec(key); return m ? `zhihu-${m[1]}:${m[2]}` : null; };

export function initFeed({ ensureWorker, postToWorker, chunkStats, thresholds, isEnabled, onStats, bilingual, disabledTip, allowlist, allowLink }) {
  const ports = new Set();
  const queue = [];           // { port, key, chunks }
  const cache = new Map();    // key|length -> result summary
  let current = null, seq = 0;

  function summarise(results) {
    const tot = { chars: 0, weakChars: 0, strongChars: 0, sents: 0, flagged: 0, strong: 0 };
    let tokens = 0, pAiSum = 0;
    for (const r of results) {
      const st = chunkStats(r);
      for (const k of Object.keys(tot)) tot[k] += st[k];
      tokens += r.bodyTokens; pAiSum += r.pAi * r.bodyTokens;
    }
    const { ai } = thresholds();
    const pAi = pAiSum / Math.max(1, tokens), pct = Math.round((100 * (tot.weakChars + tot.strongChars)) / Math.max(1, tot.chars));
    return { ...tot, pct, pAi, aiThr: ai, level: pAi >= ai ? "ai" : pct >= SOME_PCT ? "some" : "clear" };
  }
  const send = (port, m) => { try { port.postMessage(m); } catch { /* tab gone */ } };

  async function next() {
    if (current || !queue.length) return;
    if (!isEnabled()) { for (const q of queue.splice(0)) send(q.port, { type: "hold", key: q.key }); return; }
    const item = queue.shift();
    if (!ports.has(item.port)) return next();
    current = { ...item, id: `feed:${++seq}`, results: [] };
    try { await ensureWorker(); } catch (e) { send(item.port, { type: "error", key: item.key, message: `模型加载失败:${e.message}` }); current = null; return next(); }
    if (!current) return;
    send(item.port, { type: "running", key: item.key });
    postToWorker({ type: "score", job: current.id, chunks: current.chunks });
  }

  // Worker messages for feed jobs. Returns true when the message belonged to the feed.
  function onWorkerMessage(m) {
    if (typeof m.job !== "string" || !m.job.startsWith("feed:")) return false;
    if (!current || m.job !== current.id) return true;
    if (m.type === "chunk") current.results[m.index] = m.result;
    else {
      const c = current; current = null;
      if (m.type === "done") {
        const result = summarise(c.results.filter(Boolean));
        cache.set(c.cacheKey, result);
        while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
        send(c.port, { type: "result", key: c.key, result });
      } else if (m.type === "error") send(c.port, { type: "error", key: c.key, message: m.message });
      next();
    }
    return true;
  }

  // The worker was terminated: the job in flight is lost.
  function onWorkerReset() {
    if (current) { send(current.port, { type: "error", key: current.key, message: "推理线程已重置" }); current = null; }
    next();
  }

  function setEnabled(on, tip = null) {
    for (const p of ports) send(p, { type: "enabled", enabled: on, tip });
    if (!on) queue.length = 0;
    else next();
  }

  function attachPort(port) {
    if (port.name !== "zhihu-feed") return;
    ports.add(port);
    send(port, { type: "hello", enabled: isEnabled(), tip: disabledTip?.() ?? null });
    port.onMessage.addListener((m) => {
      if (m?.type === "stats" && m.stats) { onStats?.(port.sender?.tab?.id, m.stats); return; }
      if (m?.type !== "score" || typeof m.key !== "string" || !Array.isArray(m.paragraphs)) return;
      if (!isEnabled()) { send(port, { type: "hold", key: m.key }); return; } // never leave a request unanswered
      // Reviewed content is not scored; a reviewed author's newer content is scored with a note.
      const meta = m.meta && typeof m.meta === "object" ? m.meta : {};
      const hit = allowlist?.()?.match({ key: allowKey(m.key), author: typeof meta.author === "string" ? meta.author : null, published: meta.published ?? null });
      if (hit) send(port, { type: "allow", key: m.key, mode: hit.mode, text: describeMatch(hit), link: allowLink?.(hit.entry.id) ?? "" });
      if (hit?.mode === "verified") return;
      const paragraphs = m.paragraphs.map(String);
      const chars = countTextChars(paragraphs.join("\n"));
      if (chars < MIN_TEXT_CHARS) {
        send(port, { type: "skip", key: m.key, label: SHORT_TEXT_LABEL, tip: shortTextMessage(chars) });
        return;
      }
      const chunks = makeChunks(paragraphs, CHUNK);
      const cacheKey = `${m.key}|${chunks.join("").length}`;
      if (cache.has(cacheKey)) { send(port, { type: "result", key: m.key, result: cache.get(cacheKey) }); return; }
      if (!bilingual) {
        // The Chinese-only model is not run on text with almost no Chinese, as for a whole page.
        const joined = chunks.join(""), han = (joined.match(/\p{Script=Han}/gu) ?? []).length, letters = (joined.match(/[\p{L}\p{N}]/gu) ?? []).length || 1;
        if (han / letters < 0.1) { send(port, { type: "skip", key: m.key, label: "非中文", tip: "这段文字基本不是中文,当前模型只适用于中文,没有检测。" }); return; }
      }
      if (!chunks.length) { send(port, { type: "error", key: m.key, message: "没有可检测的文字" }); return; }
      queue.push({ port, key: m.key, chunks, cacheKey });
      next();
    });
    port.onDisconnect.addListener(() => {
      ports.delete(port); onStats?.(port.sender?.tab?.id, null);
      for (let i = queue.length - 1; i >= 0; i--) if (queue[i].port === port) queue.splice(i, 1);
    });
  }

  const extension = globalThis.chrome;
  extension?.runtime?.onConnect?.addListener(attachPort);
  // Content scripts that loaded before the panel opened are told to connect now.
  extension?.tabs?.query({ url: "https://www.zhihu.com/*" }).then((tabs) => {
    for (const tab of tabs) extension.tabs.sendMessage(tab.id, { type: "zhihu-feed-panel-ready" }).catch(() => {});
  }).catch(() => {});

  return { attachPort, onWorkerMessage, onWorkerReset, setEnabled, get pending() { return queue.length + (current ? 1 : 0); } };
}

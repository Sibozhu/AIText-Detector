// Turns the text layer of a PDF (pdf.js getTextContent items, page by page) back into paragraphs.
// A PDF only stores positioned runs of text: lines are rebuilt from the runs, and paragraphs from the
// lines' spacing, indents and line ends. What is not prose for the model is left out: page headers and
// footers, page numbers, rotated margin text (the arXiv stamp), superscript marks, equations, table
// cells, figure labels and the reference list. No pdf.js import here, so this also runs in Node tests.

const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}　-〿＀-￯]/u;
const END = /[.!?。！？…:：;；]["'”’)）\]]*$/u;
const LETTER = /\p{L}/gu, TEXT = /[\p{L}\p{N}]/gu, WORD = /\p{Script=Han}|\p{L}{2,}/gu;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+|@[\w-]+\.(?:com|edu|org|net|cn|ac)/i;
const STOP = new Set("the of and to in is that for it with as was on are be this by at from or an have not but they which we our can these its their than".split(" "));
// A heading that starts the reference list, and the headings after it that start an appendix.
const REFS = /^(?:[\dIVX]+\.?\s*)?(?:references(?:\s+and\s+notes)?|bibliography|works\s+cited|literature\s+cited|参考文献|參考文獻)\s*$/iu;
const APPENDIX = /^(?:appendix|appendices|supplementary|supplemental|附录|附錄)\b|^[A-H](?:\.\d+)*\.?\s+\p{Lu}\p{Ll}+(?:\s+\p{L}+){0,8}$/u;
// A numbered section heading on a line of its own: "2.1 Related Work", "A.3 Fine-tuning Procedure", "3 方法".
const HEADING = /^(?:\d{1,2}(?:\.\d{1,2}){0,3}|[A-H](?:\.\d{1,2}){1,3})\.?\s+[\p{Lu}\p{Script=Han}]/u;
const PAGE_NO =/^(?:page\s*)?[-–—]?\s*\d{1,4}\s*[-–—]?(?:\s*(?:of|\/)\s*\d{1,4})?$|^第\s*\d{1,4}\s*页(?:\s*[,，/]?\s*共\s*\d{1,4}\s*页)?$|^[ivxlc]{1,6}$/iu;
const MARGIN = 0.075; // top and bottom share of the page where running headers and footers sit
// Many CJK PDFs (Word, Chrome's print, some LaTeX fonts) map common characters to radical code points: ⼀ for
// 一, ⻆ for 角. The model has hardly seen those, so they are folded back. Kangxi radicals have a compatibility
// mapping (NFKC); the CJK Radicals Supplement does not, so its usual stand-ins are listed. NFKC is not applied
// to the whole text, since it would also turn full-width punctuation into ASCII.
const RADICALS = new Map([..."⺁厂⺆冂⺇几⺊卜⺌小⺍小⺎兀⺒巳⺓幺⺕彐⺖忄⺗心⺘扌⺙攵⺜日⺝月⺠民⺡氵⺣灬⺤爫⺦丬⺧牛⺨犭⺩王⺫目⺬示⺭礻⺮竹⺯糸⺰纟⺲罒⺶羊⺹耂⺼肉⺽臼⺾艹⻁虎⻂衤⻃覀⻄西⻅见⻆角⻈讠⻉贝⻋车⻌辶⻏阝⻐钅⻑長⻓长⻔门⻖阝⻗雨⻘青⻙韦⻚页⻛风⻜飞⻝食⻠饣⻢马⻣骨⻤鬼⻥鱼⻦鸟⻧卤⻨麦⻩黄⻪黾⻬齐⻮齿⻰龙⻳龟".matchAll(/(.)(.)/gu)].map(([, a, b]) => [a, b]));
export const foldRadicals = (t) => t.replace(/[\u2e80-\u2eff\u2f00-\u2fd5]/gu, (c) => RADICALS.get(c) ?? c.normalize("NFKC"));

const count = (s, re) => s.match(re)?.length ?? 0;
const isCjk = (ch) => !!ch && CJK.test(ch);
const median = (xs) => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b); return s[s.length >> 1]; };

// One page's runs as lines in reading (content-stream) order: [{ text, x0, x1, y, size }], y measured
// from the bottom of the page as in PDF space, `top` = 1 - y / height.
export function pageLines(items, { height = 792 } = {}) {
  const runs = [];
  for (const it of items) {
    if (typeof it?.str !== "string" || !Array.isArray(it.transform)) continue;
    const [a, b, c, d, e, f] = it.transform;
    // Rotated or vertical runs (the arXiv identifier in the margin, axis labels) are not body text.
    if (Math.abs(b) > 0.01 * Math.abs(a) || Math.abs(c) > 0.01 * Math.abs(d)) continue;
    const size = it.height > 0 ? it.height : Math.abs(d) || Math.hypot(c, d);
    runs.push({ str: it.str, x0: e, x1: e + (it.width || 0), y: f, size, eol: !!it.hasEOL });
  }
  const lines = [];
  let cur = null;
  const close = () => { if (cur) lines.push(cur); cur = null; };
  for (const r of runs) {
    if (!r.str) { if (r.eol) close(); continue; } // pdf.js marks line ends with empty runs too
    const blank = !r.str.trim();
    if (cur && !blank) {
      const ref = cur.size || r.size;
      // A new line: the run sits clearly above or below the current one, or starts left of where the line ended.
      const dy = r.y - cur.y;
      const sameRow = Math.abs(dy) <= 0.5 * Math.max(ref, r.size) || (r.size < 0.85 * ref && dy > 0 && dy <= 0.75 * ref);
      if (!sameRow || r.x0 < cur.x1 - 1.5 * ref) close();
    }
    if (!cur) {
      if (blank) continue;
      cur = { runs: [], x0: r.x0, x1: r.x1, y: r.y, size: r.size };
    }
    cur.runs.push(r);
    if (!blank) { cur.x0 = Math.min(cur.x0, r.x0); cur.x1 = Math.max(cur.x1, r.x1); }
    if (r.eol) close();
  }
  close();
  return lines.map((l) => finishLine(l, height)).filter((l) => l.text);
}

function finishLine(l, height) {
  // The line's size and baseline are those of its longest text; smaller runs raised off that baseline are
  // superscripts (footnote and affiliation marks) and are dropped. Lowered ones are subscripts, which are part
  // of a name as often as of a formula (BERT with BASE below it), so they stay, joined to the word before.
  const body = l.runs.filter((r) => r.str.trim()).reduce((a, r) => (r.str.length > a.str.length ? r : a));
  const size = body.size, y = body.y;
  let text = "", end = null;
  for (const r of l.runs) {
    const blank = !r.str.trim();
    if (!blank && r.size < 0.8 * size && r.y - y > 0.15 * size) continue;
    if (blank) { if (text && !/\s$/.test(text)) text += " "; end = r.x1; continue; }
    // Runs that do not carry their own spaces are joined by their horizontal gap.
    if (text && end != null && !/\s$/.test(text) && !/^\s/.test(r.str) && r.x0 - end > 0.2 * size && !(isCjk(text.at(-1)) && isCjk(r.str[0]))) text += " ";
    text += r.str; end = r.x1;
  }
  text = foldRadicals(text).replace(/\s+/g, " ").trim();
  return { text, x0: l.x0, x1: l.x1, y, size, top: height ? 1 - y / height : 0 };
}

// Lines that repeat in the top or bottom margin on several pages (running heads, journal footers) and
// bare page numbers there. Digits are ignored when comparing, so "Page 3" and "Page 4" are the same line.
function marginKeys(pages) {
  const seen = new Map();
  for (const lines of pages) {
    const keys = new Set(lines.filter(inMargin).map(marginKey));
    for (const k of keys) seen.set(k, (seen.get(k) ?? 0) + 1);
  }
  const need = pages.length >= 4 ? 3 : 2;
  return new Set([...seen].filter(([k, n]) => k && n >= need).map(([k]) => k));
}
const inMargin = (l) => l.top < MARGIN || l.top > 1 - MARGIN;
const marginKey = (l) => l.text.replace(/\d+/g, "#").replace(/\s+/g, "").toLowerCase();

// Joins two lines of one paragraph. A hyphen at a line end is dropped when the joined word occurs elsewhere
// in the document (re-|sults), kept when the hyphenated word does (task-|specific) or when both halves are
// words of their own (sequence-|aligned), and dropped otherwise, since syllable breaks are the common case.
// After a digit (1-|bit) the hyphen stays. CJK text is joined without a space.
function joinLines(a, b, words) {
  const m = /(\p{L}+)-$/u.exec(a), n = /^(\p{Ll}+)/u.exec(b);
  if (m && n) {
    const left = m[1].toLowerCase(), rest = n[1];
    const keep = !words.has(left + rest) && (words.has(`${left}-${rest}`) || (words.has(left) && words.has(rest) && left.length > 2 && rest.length > 2));
    return keep ? a + b : a.slice(0, -1) + b;
  }
  if (/[\p{L}\p{N}]-$/u.test(a) && /^[\p{L}\p{N}]/u.test(b)) return a + b; // 1-|bit, GPT-|4: a hyphen that is part of the word

  if (isCjk(a.at(-1)) || isCjk(b[0])) return a + b;
  return a + " " + b;
}

// Every word written out whole in the document, hyphenated words also by their parts. The halves of a
// word broken at a line end are not counted.
function wordsOf(lines) {
  const words = new Set();
  lines.forEach((l, i) => {
    let text = l.text.replace(/\p{L}+-$/u, "");
    if (/\p{L}-$/u.test(lines[i - 1]?.text ?? "")) text = text.replace(/^\p{Ll}+/u, "");
    for (const w of text.toLowerCase().match(/\p{L}+(?:-\p{L}+)*/gu) ?? []) { words.add(w); if (w.includes("-")) for (const part of w.split("-")) words.add(part); }
  });
  return words;
}

// One page for pdfParagraphs: pdf.js text items placed in the page as it is shown (after its crop box and
// /Rotate), in a y-up space with the origin at the bottom left. viewport: page.getViewport({ scale: 1 }).
export function pageInput(viewport, items) {
  // The viewport maps PDF space to y-down screen space; flipping it back gives y-up.
  const flip = mul([1, 0, 0, -1, 0, viewport.height], viewport.transform);
  return { width: viewport.width, height: viewport.height,
    items: items.map((it) => ({ str: it.str, width: it.width, height: it.height, hasEOL: it.hasEOL, transform: Array.isArray(it.transform) ? mul(flip, it.transform) : null })) };
}
// m applied after n, as pdf.js's Util.transform(m, n).
const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];

// pages: [{ items, width, height }] from pageInput.
// Returns { paragraphs, references, chars } where `references` says a reference list was left out.
export function pdfParagraphs(pages) {
  const pageLinesList = pages.map((p) => pageLines(p.items, p));
  const repeated = marginKeys(pageLinesList);
  const lines = [];
  pageLinesList.forEach((ls, page) => {
    for (const l of ls) {
      if (inMargin(l) && (PAGE_NO.test(l.text) || repeated.has(marginKey(l)))) continue;
      lines.push({ ...l, page });
    }
  });
  if (!lines.length) return { paragraphs: [], references: false, chars: 0 };

  // Body text size: the size most characters are set in.
  const bySize = new Map();
  for (const l of lines) { const k = Math.round(l.size * 2) / 2; bySize.set(k, (bySize.get(k) ?? 0) + l.text.length); }
  const body = [...bySize].reduce((a, b) => (b[1] > a[1] ? b : a))[0];
  // Typical distance between consecutive body lines.
  const gaps = [];
  for (let i = 1; i < lines.length; i++) {
    const a = lines[i - 1], b = lines[i];
    if (a.page === b.page && Math.abs(a.size - body) < 0.1 * body && Math.abs(b.size - body) < 0.1 * body && a.y > b.y) gaps.push(a.y - b.y);
  }
  const lead = median(gaps.filter((g) => g < 3 * body)) || 1.2 * body;

  const words = wordsOf(lines);

  const paras = [];
  let cur = null;
  const close = () => { if (cur) paras.push(cur); cur = null; };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i], prev = lines[i - 1], next = lines[i + 1];
    let brk = !cur;
    if (cur) {
      const samePage = prev.page === l.page;
      const below = samePage && l.y < prev.y && l.x0 < prev.x1; // the next line of the same column
      const sizeJump = Math.abs(l.size - prev.size) > 0.12 * Math.max(l.size, prev.size);
      const ended = END.test(prev.text);
      // Indented against the line after it, in the same column: the first line of a paragraph.
      const indented = !!next && next.page === l.page && next.y < l.y && l.x0 - next.x0 > 0.6 * l.size && l.x0 - next.x0 < 6 * l.size && Math.abs(next.size - l.size) < 0.12 * l.size;
      // The previous line stops well short of its neighbours: the last line of a paragraph.
      const right = Math.max(lines[i - 2]?.page === prev.page ? lines[i - 2].x1 : -Infinity, l.page === prev.page ? l.x1 : -Infinity);
      const short = Number.isFinite(right) && prev.x1 < right - 2 * prev.size;
      // A short numbered line with no sentence end is a heading set in the body size: the text below starts anew.
      const heading = short && !ended && prev.text.length < 90 && HEADING.test(prev.text);
      if (sizeJump) brk = true;
      else if (below) brk = prev.y - l.y > 1.45 * Math.max(lead, 0.9 * l.size) || (indented && (ended || short)) || (short && ended) || heading;
      // A new column or page: the paragraph carries on unless the last one ended and this one starts fresh.
      else brk = ended && (indented || short || !/^\p{Ll}/u.test(l.text));
    }
    if (brk) { close(); cur = { text: l.text, size: l.size, lines: 1, page: l.page }; }
    else { cur.text = joinLines(cur.text, l.text, words); cur.lines++; }
  }
  close();

  // Leave out the reference list, up to an appendix if one follows it.
  const kept = [];
  let inRefs = false, references = false;
  for (const p of paras) {
    const heading = p.lines === 1 && p.text.length < 80 && !/[,;]/.test(p.text);
    if (!inRefs && heading && REFS.test(p.text)) { inRefs = references = true; continue; }
    if (inRefs) {
      if (heading && p.size >= 0.95 * body && APPENDIX.test(p.text) && !/\b(19|20)\d\d\b/.test(p.text)) inRefs = false;
      else continue;
    }
    kept.push(p);
  }

  // What is left that is not prose: equations and table rows (few letters, or English without function
  // words), author and address lines, and short fragments without a sentence end (figure labels, headings,
  // display equations). Tiny type (figure text) is dropped as well, and so are a few lines set well above the
  // body size: the title (read separately by pdfTitle) and large headings, even when they end in a colon.
  const paragraphs = kept.filter((p) => {
    const chars = p.text.replace(/\s/g, "").length, ended = END.test(p.text);
    if (!chars || p.size < 0.7 * body) return false;
    if (p.size >= 1.3 * body && p.lines <= 3) return false;
    if (count(p.text, LETTER) / chars < 0.55) return false;
    if (!ended && (count(p.text, TEXT) < 25 || (p.text.match(WORD) ?? []).length < 8)) return false;
    if (!ended && EMAIL.test(p.text)) return false;
    const latin = p.text.toLowerCase().match(/\p{Script=Latin}+/gu) ?? [];
    if (!ended && latin.length >= 8 && latin.filter((w) => STOP.has(w)).length / latin.length < 0.06) return false;
    return true;
  }).map((p) => p.text);
  return { paragraphs, references, chars: paragraphs.reduce((a, p) => a + p.length, 0) };
}

// The document title: the PDF's own metadata when it looks like a real title, else the largest line near
// the top of the first page.
export function pdfTitle(info, firstPage) {
  const meta = String(info?.Title ?? "").replace(/^Microsoft (Word|PowerPoint) - /i, "").replace(/\.(docx?|pptx?|tex|dvi|pdf)$/i, "").trim();
  if (meta && !/^(untitled|无标题|title|paper)$|^(about|https?|file):/i.test(meta) && countLetters(meta) >= 4) return meta;
  if (!firstPage) return "";
  const all = pageLines(firstPage.items, firstPage);
  const bySize = new Map();
  for (const l of all) bySize.set(l.size, (bySize.get(l.size) ?? 0) + l.text.length);
  const body = [...bySize].reduce((a, b) => (b[1] > a[1] ? b : a), [0, 0])[0];
  const lines = all.filter((l) => l.top < 0.5 && countLetters(l.text) >= 4 && l.size > 1.15 * body);
  if (!lines.length) return "";
  const max = Math.max(...lines.map((l) => l.size));
  return lines.filter((l) => l.size > 0.95 * max).map((l) => l.text).join(" ").slice(0, 200);
}
const countLetters = (s) => count(s, LETTER);

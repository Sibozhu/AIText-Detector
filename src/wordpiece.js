// BERT WordPiece tokenizer (BertNormalizer + BertPreTokenizer + WordPiece) that also returns, for
// every token, its [start, end) position in the original text (UTF-16 offsets). The library
// tokenizer returns no offsets, and lower-casing / accent stripping make them unrecoverable from
// the token strings alone. Checked token-for-token against the Python tokenizer in test/.

const isCjk = (c) =>
  (c >= 0x4e00 && c <= 0x9fff) || (c >= 0x3400 && c <= 0x4dbf) || (c >= 0x20000 && c <= 0x2a6df) ||
  (c >= 0x2a700 && c <= 0x2b73f) || (c >= 0x2b740 && c <= 0x2b81f) || (c >= 0x2b920 && c <= 0x2ceaf) ||
  (c >= 0xf900 && c <= 0xfaff) || (c >= 0x2f800 && c <= 0x2fa1f);
// As in the Rust tokenizer: tab, LF and CR are whitespace; every other Cc/Cf/Co character is dropped
// (before the whitespace test, so U+000B, U+000C and U+0085 are dropped too); unassigned code points are kept.
const WS = /^\p{White_Space}$/u;
const CONTROL = /^[\p{Cc}\p{Cf}\p{Co}\p{Cs}]$/u;
const MARK = /\p{Mn}/gu;
const PUNCT = /^[!-/:-@[-`{-~\p{P}]$/u;

export class WordPiece {
  constructor(json) {
    const m = json.model, n = json.normalizer;
    if (m?.type !== "WordPiece" || n?.type !== "BertNormalizer" || json.pre_tokenizer?.type !== "BertPreTokenizer") throw new Error("不支持的分词器类型");
    if (!n.clean_text || !n.handle_chinese_chars) throw new Error("不支持的分词器规范化配置");
    this.vocab = new Map(Object.entries(m.vocab));
    this.unk = this.vocab.get(m.unk_token);
    this.cont = m.continuing_subword_prefix;
    this.maxChars = m.max_input_chars_per_word;
    // Longest vocabulary entry in characters: bounds the greedy search so long out-of-vocabulary words stay cheap.
    this.maxPiece = 1;
    for (const k of this.vocab.keys()) { const n = [...k].length; if (n > this.maxPiece) this.maxPiece = n; }
    this.lower = n.lowercase === true;
    this.strip = n.strip_accents ?? this.lower;
    // Literal special tokens in the text are matched before normalisation, as the Python tokenizer does.
    this.added = new Map(json.added_tokens.map((t) => [t.content, t.id]));
    const esc = [...this.added.keys()].map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    this.addedRe = esc.length ? new RegExp(esc.join("|"), "g") : null;
    this.cls = this.vocab.get("[CLS]"); this.sep = this.vocab.get("[SEP]");
    if ([this.unk, this.cls, this.sep].some((x) => x === undefined)) throw new Error("词表缺少特殊 token");
  }

  // Tokens of the text without [CLS]/[SEP]: parallel arrays of ids and original-text spans.
  encode(text) {
    const ids = [], starts = [], ends = [];
    let last = 0;
    if (this.addedRe) {
      for (const m of text.matchAll(this.addedRe)) {
        this.#plain(text, last, m.index, ids, starts, ends);
        ids.push(this.added.get(m[0])); starts.push(m.index); ends.push(m.index + m[0].length);
        last = m.index + m[0].length;
      }
    }
    this.#plain(text, last, text.length, ids, starts, ends);
    return { ids, starts, ends };
  }

  #plain(text, from, to, ids, starts, ends) {
    // A word is a list of normalised characters, each remembering the original span it came from.
    let chars = [], cs = [], ce = [];
    const flush = () => {
      if (chars.length) { this.#word(chars, cs, ce, ids, starts, ends); chars = []; cs = []; ce = []; }
    };
    for (let i = from; i < to;) {
      const cp = text.codePointAt(i), len = cp > 0xffff ? 2 : 1, ch = text.slice(i, i + len), s = i, e = i + len;
      i = e;
      if (cp === 9 || cp === 10 || cp === 13) { flush(); continue; }
      if (cp === 0 || cp === 0xfffd || CONTROL.test(ch)) continue;
      if (WS.test(ch)) { flush(); continue; }
      const cjk = isCjk(cp);
      if (cjk) flush();
      let norm = ch;
      if (this.strip) norm = norm.normalize("NFD").replace(MARK, "");
      if (this.lower) norm = norm.toLowerCase();
      for (const c of norm) {
        if (PUNCT.test(c)) { flush(); this.#word([c], [s], [e], ids, starts, ends); }
        else { chars.push(c); cs.push(s); ce.push(e); }
      }
      if (cjk) flush();
    }
    flush();
  }

  #word(chars, cs, ce, ids, starts, ends) {
    const n = chars.length;
    const unk = () => { ids.push(this.unk); starts.push(cs[0]); ends.push(ce[n - 1]); };
    if (n > this.maxChars) return unk();
    const out = [];
    // The word as one string, with the code-unit offset of every character, so candidates are plain substrings.
    const w = chars.join(""), off = [0];
    for (const c of chars) off.push(off[off.length - 1] + c.length);
    let a = 0;
    while (a < n) {
      let b = Math.min(n, a + this.maxPiece), id;
      for (; b > a; b--) {
        const piece = w.slice(off[a], off[b]);
        id = this.vocab.get(a ? this.cont + piece : piece);
        if (id !== undefined) break;
      }
      if (b === a) return unk();
      out.push([id, cs[a], ce[b - 1]]);
      a = b;
    }
    for (const [id, s, e] of out) { ids.push(id); starts.push(s); ends.push(e); }
  }
}

// Sentence-level view of the model's per-token output. The token head is not smoothed and its
// boundaries are imprecise, so scores are averaged over whole sentences.
const MIN_SENTENCE_CHARS = 10;
const END = new Set("。！？!?；;…");
const CLOSE = new Set("”’」』）)》");

// Sentence units of one paragraph as [start, end) offsets. A half-width full stop ends a sentence
// only before whitespace or the end of the paragraph, so 3.14 and URLs stay whole.
function units(para) {
  const out = [];
  let s = 0, i = 0;
  const isEnd = (k) => END.has(para[k]) || (para[k] === "." && (k + 1 >= para.length || /\s/.test(para[k + 1])));
  while (i < para.length) {
    if (!isEnd(i)) { i++; continue; }
    while (i < para.length && isEnd(i)) i++;
    while (i < para.length && CLOSE.has(para[i])) i++;
    out.push([s, i]); s = i;
  }
  if (s < para.length) out.push([s, para.length]);
  return out;
}

// Split chunk text (paragraphs joined by "\n") into [start, end) sentence spans. A sentence never
// crosses a paragraph; one shorter than MIN_SENTENCE_CHARS is merged into its neighbour in the same paragraph.
export function splitSentences(text) {
  const out = [];
  let base = 0;
  for (const para of text.split("\n")) {
    const spans = [];
    for (const [us, ue] of units(para)) {
      if (!para.slice(us, ue).trim()) continue;
      const s = base + us, e = base + ue;
      const prev = spans[spans.length - 1];
      if (prev && (e - s < MIN_SENTENCE_CHARS || prev.e - prev.s < MIN_SENTENCE_CHARS)) prev.e = e;
      else spans.push({ s, e });
    }
    out.push(...spans);
    base += para.length + 1;
  }
  return out;
}

// Character start of every body token in `text`, from the token strings. Tokens that cannot be
// placed (a bare word-boundary marker, an unknown token) take the current position.
const BYTE = /^<0x([0-9A-Fa-f]{2})>$/;
export function tokenStarts(text, pieces) {
  const starts = new Int32Array(pieces.length);
  const last = Math.max(0, text.length - 1);
  let cur = 0;
  const place = (str) => {
    let at = text.startsWith(str, cur) ? cur : text.indexOf(str, cur);
    if (at < 0 || at - cur > 64) return -1;
    return at;
  };
  for (let i = 0; i < pieces.length; i++) {
    if (BYTE.test(pieces[i])) {
      // Characters outside the vocabulary arrive as a run of UTF-8 byte tokens: decode the run and step over it.
      let j = i; const bytes = [];
      while (j < pieces.length && BYTE.test(pieces[j])) bytes.push(parseInt(pieces[j++].slice(3, 5), 16));
      const str = new TextDecoder().decode(new Uint8Array(bytes)).replace(/\uFFFD/g, "");
      const at = str ? place(str) : -1;
      for (let k = i; k < j; k++) starts[k] = Math.min(at < 0 ? cur : at, last);
      if (at >= 0) cur = at + str.length;
      i = j - 1; continue;
    }
    const p = pieces[i].replace(/^\u2581+/, "");
    const at = p ? place(p) : -1;
    if (at < 0) { starts[i] = Math.min(cur, last); continue; }
    starts[i] = at; cur = at + p.length;
  }
  return starts;
}

// Mean token probability per sentence. `probs` may be shorter than `pieces` when the chunk was truncated.
export function scoreSentences(text, pieces, probs, tokenThreshold) {
  return scoreSentencesAt(text, tokenStarts(text, pieces), probs, tokenThreshold);
}

// Same, with the character start of every token already known.
export function scoreSentencesAt(text, starts, probs, tokenThreshold) {
  const spans = splitSentences(text);
  if (!spans.length) return [];
  const acc = spans.map(() => ({ sum: 0, n: 0, hit: 0 }));
  let k = 0;
  for (let i = 0; i < probs.length; i++) {
    const c = starts[i];
    while (k < spans.length - 1 && c >= spans[k].e) k++;
    // Tokens that fall between spans (line breaks) are not counted.
    if (c < spans[k].s || c >= spans[k].e) continue;
    acc[k].sum += probs[i]; acc[k].n++; if (probs[i] >= tokenThreshold) acc[k].hit++;
  }
  return spans.map((sp, j) => acc[j].n ? { s: sp.s, e: sp.e, mean: acc[j].sum / acc[j].n, frac: acc[j].hit / acc[j].n, n: acc[j].n } : { s: sp.s, e: sp.e, mean: null, frac: null, n: 0 });
}

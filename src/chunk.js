// Group paragraphs into chunks of roughly `target` characters. Paragraph order is preserved and
// no text is dropped; a single paragraph longer than `hardMax` is split at sentence ends.
// A half-width full stop (optionally followed by a closing quote or bracket) ends a sentence only before whitespace.
const SENTENCE_END = /(?<=[。！？!?；;…])|(?<=\.["'”’)\]]?)(?=\s)/u;

export function splitLong(p, hardMax) {
  if (p.length <= hardMax) return [p];
  const out = [];
  let cur = "";
  for (let s of p.split(SENTENCE_END)) {
    if (cur && cur.length + s.length > hardMax) { out.push(cur); cur = ""; }
    // A sentence longer than the cap is cut at the last space before it, or mid-text when there is none (Chinese).
    while (s.length > hardMax) {
      let k = s.lastIndexOf(" ", hardMax); if (k <= 0) k = hardMax;
      out.push(s.slice(0, k)); s = s.slice(k);
    }
    cur += s;
  }
  if (cur) out.push(cur);
  return out;
}

export function normalize(paragraphs) {
  // Collapsing runs of whitespace is required: the JS and Python tokenizers only agree on single spaces.
  return paragraphs.map((p) => String(p).replace(/\r\n?/g, "\n").replace(/\s+/g, " ").trim())
    // Drop paragraphs with nothing a tokenizer keeps (only whitespace, control, format or private-use characters).
    .filter((p) => /[^\s\p{C}\uFFFD]/u.test(p));
}

export function makeChunks(paragraphs, target) {
  const hardMax = Math.max(target, 200) * 1.5;
  const parts = normalize(paragraphs).flatMap((p) => splitLong(p, hardMax));
  const chunks = [];
  let cur = [], n = 0;
  for (const p of parts) {
    // Close the chunk first if this paragraph would push it past the hard cap (keeps chunks under the model's length limit).
    if (cur.length && n + p.length > hardMax) { chunks.push(cur.join("\n")); cur = []; n = 0; }
    cur.push(p); n += p.length;
    if (n >= target) { chunks.push(cur.join("\n")); cur = []; n = 0; }
  }
  if (cur.length) {
    const tail = cur.join("\n");
    // A very short tail is unreliable on its own: merge it into the previous chunk.
    if (chunks.length && tail.length < Math.min(120, target / 3)) chunks[chunks.length - 1] += "\n" + tail;
    else chunks.push(tail);
  }
  return chunks;
}

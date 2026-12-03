// Which languages are scored. English is off for now: the current model flags a large share of human-written
// English (papers from before language models among it), so mostly-English text is not scored at all until a
// model that handles it ships. Set ENGLISH to true to score English again.
export const ENGLISH = false;
// With English off, text is scored only when its Chinese share (see hanShare) is at least this.
export const MIN_HAN = 0.3;
export const ENGLISH_OFF_TEXT = "这段文字主要不是中文。英文检测暂时关闭:当前模型在英文上误报偏高,改进后会重新开放。";

// The Chinese share of a text, counting a Chinese character and a word in another script as one unit each.
// Counting letters instead would weigh one English word like five characters, and turn away Chinese writing
// that uses English terms.
export function hanShare(text) {
  const han = (text.match(/\p{Script=Han}/gu) ?? []).length;
  const words = (text.replace(/\p{Script=Han}/gu, " ").match(/[\p{L}\p{N}]+/gu) ?? []).length;
  return han / (han + words || 1);
}

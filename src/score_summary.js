// Sentence level from the mean per-token probability.
export function sentenceLevel(mean, token, strong) {
  return mean == null ? "none" : mean >= strong ? "strong" : mean >= token ? "weak" : "below";
}

export function summarizeChunk(result, token, strong) {
  const stats = { chars: 0, weakChars: 0, strongChars: 0, sents: 0, flagged: 0, strong: 0 };
  for (const sentence of result.sentences) {
    const level = sentenceLevel(sentence.mean, token, strong);
    if (level === "none") continue;
    const length = sentence.e - sentence.s;
    stats.sents++;
    stats.chars += length;
    if (level === "strong") { stats.strong++; stats.flagged++; stats.strongChars += length; }
    else if (level === "weak") { stats.flagged++; stats.weakChars += length; }
  }
  stats.level = stats.strong ? "strong" : stats.flagged ? "weak" : "below";
  return stats;
}

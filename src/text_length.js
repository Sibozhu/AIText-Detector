export const MIN_TEXT_CHARS = 200;
export const SHORT_TEXT_LABEL = "字数不足";

export function countTextChars(text) {
  const withoutLinks = text.replace(/(?:https?:\/\/|www\.)[\x21-\x7e]+/gi, "");
  return withoutLinks.match(/[\p{L}\p{N}]/gu)?.length ?? 0;
}

export function shortTextMessage(count) {
  return `${SHORT_TEXT_LABEL}（当前 ${count} 字，至少需要 ${MIN_TEXT_CHARS} 字）。`;
}

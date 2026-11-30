export const FEED_CARDS = ".ContentItem.AnswerItem, .ContentItem.ArticleItem";
export const ANSWER_CARDS = ".AnswerItem";

export function questionRoute(pathname) {
  const route = /^\/question\/\d+(?:\/answer\/(\d+))?\/?$/.exec(pathname);
  if (!route) return null;
  return route[1] ? "answer" : "question";
}

export function cardIdentity(card) {
  let zop = null;
  try { zop = JSON.parse(card.getAttribute("data-zop") ?? "null"); } catch { /* use the DOM attributes */ }
  const type = zop?.type ?? (card.classList.contains("ArticleItem") ? "article" : "answer");
  const url = card.querySelector('meta[itemprop="url"]')?.content;
  const answerId = url?.match(/\/answer\/(\d+)(?:[/?#]|$)/)?.[1];
  const id = zop?.itemId ?? card.getAttribute("name") ?? card.dataset.answerId ?? answerId
    ?? card.querySelector(".ContentItem-title a")?.getAttribute("href");
  return id ? { type, id } : null;
}

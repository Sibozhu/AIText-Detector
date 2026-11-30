// Runs in the page's own JavaScript world on zhihu.com. A collapsed card shows only an excerpt, but the
// page's React component already holds the full answer/article HTML in its props; this hands it to the
// extension's content script on request. It only reads, never changes page state.
import { cardIdentity } from "./zhihu_cards.js";

(() => {
  const fiberOf = (el) => { for (const k in el) if (k.startsWith("__reactFiber$") || k.startsWith("__reactInternalInstance$")) return el[k]; return null; };
  const str = (v) => (typeof v === "string" && v.length ? v : null);

  // Walk up the component tree from a DOM node and return the first full-content HTML found.
  function contentFrom(el, maxDepth) {
    let f = fiberOf(el);
    for (let d = 0; f && d < maxDepth; d++, f = f.return) {
      const p = f.memoizedProps;
      if (!p || typeof p !== "object") continue;
      // The RichContent component: `html` is the full body, `excerpt` the collapsed preview.
      if ("excerpt" in p && str(p.html)) return { html: p.html, via: "html", truncated: p.contentNeedTruncated === true };
      for (const key of ["item", "answer", "article", "data"]) {
        const o = p[key];
        if (o && typeof o === "object" && str(o.content)) return { html: o.content, via: key, truncated: o.contentNeedTruncated === true };
      }
    }
    return null;
  }

  // The page's data store (redux): API responses are normalised into entities.answers / entities.articles by id.
  let store = null;
  function findStore() {
    if (store) return store;
    const root = document.getElementById("root");
    let start = null;
    if (root) for (const k in root) if (k.startsWith("__reactContainer$")) { start = root[k]; break; }
    if (!start && root?._reactRootContainer) start = root._reactRootContainer._internalRoot?.current ?? root._reactRootContainer.current;
    // The store provider sits near the top of the tree: follow first children only, with a few siblings.
    const seen = []; let f = start;
    for (let d = 0; f && d < 60; d++) { seen.push(f); f = f.child; }
    for (const n of seen) for (let s = n, i = 0; s && i < 6; s = s.sibling, i++) {
      const st = s.memoizedProps?.store ?? s.memoizedProps?.value?.store;
      if (st && typeof st.getState === "function") return (store = st);
    }
    return null;
  }
  function contentFromStore(card) {
    const item = cardIdentity(card);
    if (!item) return null;
    const ent = findStore()?.getState()?.entities;
    if (!ent) return null;
    const o = (item.type === "article" ? ent.articles : ent.answers)?.[item.id];
    return o && str(o.content) ? { html: o.content, via: "store", truncated: o.contentNeedTruncated === true } : null;
  }

  document.addEventListener("zhai:get", (ev) => {
    const card = ev.target;
    if (!(card instanceof Element)) return;
    let found = null;
    try {
      const rich = card.querySelector(".RichContent");
      found = (rich && contentFrom(rich, 12)) || contentFrom(card, 8);
    } catch { found = null; }
    if (!found) { try { found = contentFromStore(card); } catch { found = null; } }
    card.dispatchEvent(new CustomEvent("zhai:got", { detail: JSON.stringify(found) }));
  });
})();

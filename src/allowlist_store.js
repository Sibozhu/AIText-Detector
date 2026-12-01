// The reviewed allowlist as the extension pages use it. The list compiled into this version works at once;
// the website's copy, downloaded at most once a day without any page information, replaces it when it is
// at least as new. Pages share the saved copy through localStorage. Matching happens locally.
import { createMatcher } from "./allowlist.js";

const packaged = __ALLOWLIST__, SITE = __SITE__;
const EVERY = 24 * 3600e3;
const validIndex = (x) => (x && x.format === 1 && Array.isArray(x.entries) ? x : null);
const newer = (a, b) => (!a ? b : !b ? a : (a.updated ?? "") >= (b.updated ?? "") ? a : b);
let allow = createMatcher(packaged);

export const getAllow = () => allow;
export function allowLink(id) { return `${new URL("allowlist/", SITE).href}#${encodeURIComponent(id)}`; }
export async function loadAllowlist() {
  let saved = null;
  try { saved = JSON.parse(localStorage.getItem("allowlist") ?? "null"); } catch { /* storage unavailable */ }
  allow = createMatcher(newer(validIndex(saved?.index), packaged));
  if (__TEST__ || Date.now() - (saved?.checkedAt ?? 0) < EVERY) return allow;
  let index = validIndex(saved?.index);
  // Claim the check first, so two pages opening together do not both download.
  try { localStorage.setItem("allowlist", JSON.stringify({ checkedAt: Date.now(), index })); } catch { /* storage unavailable */ }
  try {
    const res = await fetch(new URL("allowlist.json", SITE), { cache: "no-cache", credentials: "omit", referrerPolicy: "no-referrer" });
    if (res.ok) index = validIndex(await res.json()) ?? index;
  } catch { /* offline or the site is not published yet: keep what we have */ }
  try { localStorage.setItem("allowlist", JSON.stringify({ checkedAt: Date.now(), index })); } catch { /* storage unavailable */ }
  allow = createMatcher(newer(index, packaged));
  return allow;
}

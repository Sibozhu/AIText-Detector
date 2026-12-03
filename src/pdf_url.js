// Telling a PDF by its address, where the file itself cannot be looked at: a tab that cannot be scripted, or
// a frame from another site.
const arxivPath = (url, re) => { try { const u = new URL(url); return /(^|\.)arxiv\.org$/.test(u.hostname) && re.test(u.pathname); } catch { return false; } };

// arXiv's PDF addresses have no extension (arxiv.org/pdf/2401.00001).
export const looksLikePdf = (url) => { try { return /\.pdf$/i.test(new URL(url).pathname) || arxivPath(url, /^\/pdf\//); } catch { return false; } };
export const isArxivAbstract = (url) => arxivPath(url, /^\/abs\//);

// The address to download a PDF from. arXiv answers /pdf/<id>.pdf with a redirect that a request from another
// origin may not follow; /pdf/<id> is the file itself, served to any origin.
export function directPdfUrl(url) {
  if (!arxivPath(url, /^\/pdf\/.+\.pdf$/i)) return url;
  const u = new URL(url);
  u.pathname = u.pathname.replace(/\.pdf$/i, "");
  return u.href;
}

// Reads a PDF with pdf.js (in its own worker) and returns its prose as paragraphs. Built as its own file,
// pdfread.js, and loaded by the side panel only when a PDF is opened. Nothing is sent anywhere: the bytes
// come from the tab or a file the reader picked.
import { getDocument, GlobalWorkerOptions } from "pdfjs-dist/legacy/build/pdf.min.mjs";
import { pageInput, pdfParagraphs, pdfTitle } from "./pdf_text.js";

const BASE = new URL("./pdf/", import.meta.url).href;
GlobalWorkerOptions.workerSrc = BASE + "pdf.worker.mjs";

export const MAX_PAGES = 80;

// data: the PDF file's bytes. onPage(i, n) reports progress. Throws { code: "password" } for an encrypted file.
export async function readPdf(data, { onPage, maxPages = MAX_PAGES, isCancelled = () => false } = {}) {
  // Text only: no fonts are loaded for drawing and no code is compiled from the file.
  const task = getDocument({ data, isEvalSupported: false, disableFontFace: true, useSystemFonts: false, enableXfa: false,
    cMapUrl: BASE + "cmaps/", cMapPacked: true, verbosity: 0 });
  let doc;
  try { doc = await task.promise; } catch (e) {
    await task.destroy().catch(() => {});
    if (e?.name === "PasswordException") throw Object.assign(new Error("这个 PDF 有密码保护,无法读取"), { code: "password" });
    if (e?.name === "InvalidPDFException") throw Object.assign(new Error("文件不是有效的 PDF,或者已经损坏"), { code: "invalid" });
    throw e;
  }
  try {
    const n = Math.min(doc.numPages, maxPages), pages = [];
    for (let i = 1; i <= n; i++) {
      if (isCancelled()) throw Object.assign(new Error("已停止"), { code: "cancelled" });
      onPage?.(i, n);
      const page = await doc.getPage(i);
      // Runs are placed in the page as it is shown, so a page turned by /Rotate reads left to right too.
      const { items } = await page.getTextContent();
      pages.push(pageInput(page.getViewport({ scale: 1 }), items));
      page.cleanup();
    }
    let info = null;
    try { ({ info } = await doc.getMetadata()); } catch { /* no metadata */ }
    const text = pdfParagraphs(pages);
    return { ...text, title: pdfTitle(info, pages[0]), pages: doc.numPages, pagesRead: n };
  } finally {
    await task.destroy().catch(() => {});
  }
}

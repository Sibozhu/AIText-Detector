// Renders the demo image used by the README and the website from site/hero/hero.html.
//   node scripts/hero.mjs      writes docs/zhihu-hero.jpg (Chinese copy) and docs/zhihu-hero-en.jpg (English copy)
// The interface and the answers in it are drawn for the demo; they are not screenshots of real posts.
import puppeteer from "puppeteer";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const browser = await puppeteer.launch({ headless: true, args: ["--no-sandbox", "--allow-file-access-from-files"] });
try {
  for (const [hash, name] of [["", "zhihu-hero.jpg"], ["#en", "zhihu-hero-en.jpg"]]) {
    const page = await browser.newPage();
    await page.setViewport({ width: 1600, height: 1000, deviceScaleFactor: 2 });
    await page.goto(`file://${join(root, "site/hero/hero.html")}${hash}`);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: join(root, "docs", name), type: "jpeg", quality: 88 });
    await page.close();
    console.log(`docs/${name}`);
  }
} finally { await browser.close(); }

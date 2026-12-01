// Renders the demo image used by the README and the website from site/hero/hero.html.
//   node scripts/hero.mjs      writes docs/zhihu-hero.jpg and docs/zhihu-hero-en.jpg, and the Chrome Web Store
//                              screenshots and promo tiles into release/store-assets/
// The interface and the answers in it are drawn for the demo; they are not screenshots of real posts.
import puppeteer from "puppeteer";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const store = join(root, "release", "store-assets"); // not committed: uploaded by hand in the store dashboard
mkdirSync(store, { recursive: true });
const jobs = [
  ["", 1600, 1000, 2, join(root, "docs", "zhihu-hero.jpg")],
  ["en", 1600, 1000, 2, join(root, "docs", "zhihu-hero-en.jpg")],
  // The store wants exact pixel sizes and no alpha channel.
  ["", 1600, 1000, 0.8, join(store, "screenshot-zh-1280x800.jpg")],
  ["en", 1600, 1000, 0.8, join(store, "screenshot-en-1280x800.jpg")],
  ["marquee", 1400, 560, 1, join(store, "promo-marquee-zh-1400x560.jpg")],
  ["marquee,en", 1400, 560, 1, join(store, "promo-marquee-en-1400x560.jpg")],
  ["tile", 440, 280, 1, join(store, "promo-small-zh-440x280.jpg")],
  ["tile,en", 440, 280, 1, join(store, "promo-small-en-440x280.jpg")],
];
const browser = await puppeteer.launch({ headless: true, args: ["--no-sandbox", "--allow-file-access-from-files"] });
try {
  for (const [hash, width, height, deviceScaleFactor, path] of jobs) {
    const page = await browser.newPage();
    await page.setViewport({ width, height, deviceScaleFactor });
    await page.goto(`file://${join(root, "site/hero/hero.html")}#${hash}`);
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path, type: "jpeg", quality: 90 });
    await page.close();
    console.log(path.slice(root.length + 1));
  }
} finally { await browser.close(); }

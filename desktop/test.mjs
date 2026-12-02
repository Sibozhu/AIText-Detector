// Runs the widget in Electron and drives its window over the DevTools protocol.
//  - With no model anywhere: the page setup, the download prompt, the short-text and no-model messages, the
//    clipboard button, the pin switch, the selected-text shortcut without the Accessibility permission, and text
//    recognised in a framed part of the screen (an image stands in for the interactive capture).
//  - With ZHIHUMAN_TEST_MODEL_DIR set to a folder holding the model files (as listed in model_manifest.json):
//    a copy stored the way the browser extension stores it (numbered files in a profile folder) is found and
//    taken in without any download, and a text is checked end to end; then the download path is run against
//    a local server.
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { copyFileSync, constants, createReadStream, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";
import puppeteer from "puppeteer";

const here = new URL("./", import.meta.url).pathname;
const electron = createRequire(import.meta.url)("electron");
const manifest = JSON.parse(readFileSync(new URL("../models_ms/model_manifest.json", import.meta.url), "utf8"));
const modelDir = process.env.ZHIHUMAN_TEST_MODEL_DIR;
const scratch = mkdtempSync(join(tmpdir(), "zhihuman-desktop-"));
let passed = 0;
const ok = (what) => { passed++; console.log("ok  ", what); };
const pbcopy = (text) => execFileSync("pbcopy", { input: text, env: { ...process.env, LANG: "en_US.UTF-8" } });
const helperBin = join(here, "bin", "zhihuman-helper");
// The test writes to the clipboard; what was on it is put back at the end.
const savedClipboard = process.platform === "darwin" ? execFileSync("pbpaste", { env: { ...process.env, LANG: "en_US.UTF-8" } }) : null;
const ZH = "我住的那条街上有一家开了二十年的修鞋铺。老板话不多，手上的活却从不含糊。鞋跟磨歪了，他会先看你走路的样子，再决定从哪一边补起。他说鞋子坏在哪里，往往说明人走路的习惯出了什么问题。"
  + "后来街道改造，修鞋铺搬到了菜市场的角落。新的位置更窄，光线也暗，但老顾客还是一个个找了过去。有人拎着皮鞋，有人抱着孩子的书包，排在小板凳前面，像是在等一个不会改变的约定。"
  + "这些年我搬过好几次家，每到一个新的地方，第一件事就是去找附近的早点摊和修鞋铺。它们不起眼，却让一条街有了温度，也让一个外来的人慢慢觉得，这里也可以算作自己的地方。";

// Starts the app with its own data folder and returns its window.
async function launch(env) {
  const port = 9300 + Math.floor(Math.random() * 600);
  const userData = mkdtempSync(join(scratch, "user-"));
  const child = spawn(electron, [`--remote-debugging-port=${port}`, here], { env: { ...process.env, ZHIHUMAN_USER_DATA: userData, ZHIHUMAN_MODEL_SEARCH_ONLY: "1", ...env }, stdio: ["ignore", "ignore", "inherit"] });
  let browser;
  for (let i = 0; i < 150 && !browser; i++) {
    try { browser = await puppeteer.connect({ browserURL: `http://127.0.0.1:${port}`, defaultViewport: null, protocolTimeout: 0 }); } catch { await new Promise((r) => setTimeout(r, 200)); }
  }
  assert.ok(browser, "the app opened a debugging port");
  const page = await (await browser.waitForTarget((t) => t.url().startsWith("zhihuman://app/index.html"))).asPage();
  await page.waitForFunction(() => window.__zhDesktop);
  const close = async () => { child.kill(); browser.disconnect().catch(() => {}); await new Promise((r) => setTimeout(r, 300)); };
  // Opening the app again while it runs (Finder, Launchpad, Spotlight) hands the running copy a system event.
  const openAgain = () => new Promise((resolve) => spawn(electron, [here], { env: { ...process.env, ZHIHUMAN_USER_DATA: userData, ...env }, stdio: "ignore" }).on("exit", resolve));
  return { page, close, userData, openAgain };
}
// Puppeteer's selector helpers need an extra script world that an attached Electron page does not always get,
// so everything goes through evaluate.
const text = (page, id) => page.evaluate((id) => document.getElementById(id).textContent, id);
const prop = (page, id, key) => page.evaluate((id, key) => document.getElementById(id)[key], id, key);
const click = (page, id) => page.evaluate((id) => document.getElementById(id).click(), id);
const fill = (page, value) => page.evaluate((v) => { const t = document.getElementById("text"); t.value = v; t.dispatchEvent(new Event("input")); }, value);
const settled = (page) => page.waitForFunction(() => !window.__zhDesktop.preparing, { timeout: 300000, polling: 200 });
const run = async (page, fn) => {
  await page.evaluate(() => { document.body.dataset.state = ""; });
  await fn();
  await page.waitForFunction(() => ["done", "error"].includes(document.body.dataset.state), { timeout: 300000 });
  return text(page, "status");
};

// Text in an image, for the screen-text path.
const OCR_TEXT = ["我住的那条街上有一家开了二十年的修鞋铺。老板话不多，手上的活却从不含糊。", "后来街道改造，修鞋铺搬到了菜市场的角落。新的位置更窄，光线也暗。"];
const shot = join(scratch, "screen.png");
{
  const chrome = await puppeteer.launch({ headless: true, args: ["--no-sandbox"] });
  const p = await chrome.newPage();
  await p.setViewport({ width: 560, height: 200, deviceScaleFactor: 2 });
  await p.setContent(`<body style="margin:24px;font:16px/1.7 'PingFang SC',sans-serif;background:#fff;color:#111">${OCR_TEXT.map((t) => `<p>${t}</p>`).join("")}</body>`);
  await p.screenshot({ path: shot });
  await chrome.close();
}

let app = null, server = null;
try {
  // ---- no model on this computer --------------------------------------------------------------------------
  app = await launch(process.platform === "darwin" ? { ZHIHUMAN_TEST_CAPTURE: shot } : {});
  let { page } = app;
  const env = await page.evaluate(() => ({ isolated: crossOriginIsolated, secure: isSecureContext, gpu: !!navigator.gpu, bridge: typeof window.zhihumanDesktop, node: typeof require }));
  assert.deepEqual(env, { isolated: true, secure: true, gpu: true, bridge: "object", node: "undefined" });
  ok("the widget is a secure, cross-origin isolated page with WebGPU and no Node access");
  await settled(page);
  assert.match(await text(page, "model-msg"), /^这台电脑上还没有人乎的模型/);
  assert.match(await run(page, () => page.evaluate(() => window.__zhDesktop.detect("太短了。", { kind: "box" }))), /^字数不足/);
  if (process.platform === "darwin") { pbcopy(" "); assert.equal(await run(page, () => click(page, "btn-check")), "剪贴板里没有文字。"); }
  await fill(page, ZH);
  assert.equal(await run(page, () => click(page, "btn-check")), "模型还没有准备好（见上方）。");
  ok("with no copy found, the download is offered; short text, an empty clipboard and a missing model each get their message");
  if (process.platform === "darwin") {
    pbcopy("剪贴板里的一句话。");
    await fill(page, "");
    assert.equal(await text(page, "btn-check"), "粘贴并检测");
    await run(page, () => click(page, "btn-check"));
    assert.equal(await prop(page, "text", "value"), "剪贴板里的一句话。");
    ok("with the box empty, the one button reads the clipboard through the app");

    const trusted = JSON.parse(execFileSync(helperBin, ["trust"], { encoding: "utf8" })).accessibility;
    pbcopy("选中失败时退回到剪贴板。");
    await run(page, () => page.evaluate(() => window.zhihumanDesktop.checkSelection()));
    if (!trusted) {
      assert.equal(await prop(page, "text", "value"), "选中失败时退回到剪贴板。");
      assert.equal(await prop(page, "notice", "hidden"), false);
      assert.match(await text(page, "notice-text"), /辅助功能/);
      ok("without the Accessibility permission, the selection shortcut falls back to the clipboard and says how to allow it");
    } else ok("the selection shortcut runs (Accessibility is allowed here, so what it reads depends on the frontmost app)");

    await run(page, () => page.evaluate(() => window.zhihumanDesktop.checkScreen()));
    assert.equal((await prop(page, "text", "value")).replace(/\s/g, ""), OCR_TEXT.join("").replace(/\s/g, ""));
    ok("text framed on the screen is recognised on this Mac (Vision) and put up for checking");
  }
  const pinned = await page.evaluate(() => document.getElementById("btn-pin").getAttribute("aria-pressed"));
  await click(page, "btn-pin");
  await page.waitForFunction((was) => document.getElementById("btn-pin").getAttribute("aria-pressed") !== was, {}, pinned);
  assert.equal((await page.evaluate(() => window.zhihumanDesktop.state())).pinned, pinned !== "true");
  ok("the pin button switches 总在最前");
  if (pinned !== "true") {
    // Pinned where it stands, the panel stays put when a shortcut opens it, instead of following the pointer.
    const before = await page.evaluate(() => [window.screenX, window.screenY]);
    await page.evaluate(() => window.zhihumanDesktop.checkSelection());
    await new Promise((r) => setTimeout(r, 500));
    assert.deepEqual(await page.evaluate(() => [window.screenX, window.screenY]), before);
    await click(page, "btn-pin");
    ok("a pinned panel keeps its place when a shortcut opens it");
  }
  await page.evaluate(() => window.zhihumanDesktop.hide());
  await page.waitForFunction(async () => !(await window.zhihumanDesktop.state()).visible, { timeout: 5000 });
  await app.openAgain();
  await page.waitForFunction(async () => (await window.zhihumanDesktop.state()).visible, { timeout: 10000 });
  ok("opening the app again while it runs brings the widget back (the system's event is not taken for a position)");
  const geo = await page.evaluate(() => window.zhihumanDesktop.geometry());
  if (process.platform === "darwin" && geo.tray?.y < 60) {
    const { tray: t, window: w } = geo;
    assert.ok(Math.abs(w.x + w.width / 2 - (t.x + t.width / 2)) <= w.width / 2 && w.y >= t.y + t.height && w.y <= t.y + t.height + 40, `under the icon: ${JSON.stringify(geo)}`);
    ok("the widget opens right under its menu bar icon");
  }
  await app.close(); app = null;

  if (modelDir) {
    // ---- a copy already on this computer, stored the way the browser extension stores it ----------------------
    const profile = join(scratch, "Profile 3", "File System", "017", "t", "00");
    mkdirSync(profile, { recursive: true });
    manifest.files.forEach((f, i) => copyFileSync(join(modelDir, f.path), join(profile, `0000000${i + 1}`), constants.COPYFILE_FICLONE));
    app = await launch({ ZHIHUMAN_MODEL_SEARCH: join(scratch, "Profile 3") });
    ({ page } = app);
    await settled(page);
    assert.equal(await prop(page, "setup", "hidden"), true);
    assert.match(await text(page, "status"), /下载过的模型，没有重新下载/);
    for (const f of manifest.files) assert.equal(statSync(join(app.userData, "model", f.path.split("/").pop())).size, f.size);
    ok("a model stored by the browser extension (numbered files) is found by size, checked and used without downloading");
    await fill(page, ZH);
    assert.equal(await run(page, () => click(page, "btn-check")), ""); // a finished check leaves no status line
    assert.equal(await page.evaluate(() => document.body.dataset.state), "done");
    const res = await page.evaluate(() => ({ line: document.getElementById("sum-line").textContent, gauge: document.getElementById("g-num").textContent, text: document.getElementById("result").textContent, marks: document.querySelectorAll("#result mark").length, info: window.__zhDesktop.info }));
    assert.match(res.gauge, /^\d+%$/);
    assert.equal(res.text.replace(/\s+/g, ""), ZH.replace(/\s+/g, ""));
    ok(`a text is checked end to end on ${res.info.backend}${res.info.half ? " (float16)" : ""}: ${res.line}; ${res.marks} sentences marked`);
    if (process.platform === "darwin") {
      await page.evaluate(async () => { await window.zhihumanDesktop.setWatch(true); await window.zhihumanDesktop.hide(); });
      await new Promise((r) => setTimeout(r, 1000));
      pbcopy(ZH + "\n这一段是新复制的。");
      await page.waitForFunction(async () => (await window.zhihumanDesktop.lastResult())?.pct != null, { timeout: 60000, polling: 300 });
      const last = await page.evaluate(() => window.zhihumanDesktop.lastResult());
      assert.equal(await prop(page, "source", "textContent"), "刚复制的文字");
      ok(`复制后自动检测: copied text is checked in the background and the menu bar shows ${last.pct}% (${last.verdict})`);
    }
    await app.close(); app = null;

    // ---- nothing on this computer: download (from a local server standing in for Hugging Face) -----------------
    server = createServer((req, res) => {
      const file = join(modelDir, decodeURIComponent(new URL(req.url, "http://x").pathname));
      let st; try { st = statSync(file); } catch { res.writeHead(404); res.end(); return; }
      const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? "");
      if (m) { const a = Number(m[1]), b = m[2] ? Number(m[2]) : st.size - 1; res.writeHead(206, { "content-length": b - a + 1, "content-range": `bytes ${a}-${b}/${st.size}` }); createReadStream(file, { start: a, end: b }).pipe(res); }
      else { res.writeHead(200, { "content-length": st.size }); createReadStream(file).pipe(res); }
    });
    await new Promise((r) => server.listen(0, "127.0.0.1", r));
    app = await launch({ ZHIHUMAN_MODEL_SOURCES: JSON.stringify([{ id: "local", name: "本地测试源", base: `http://127.0.0.1:${server.address().port}/` }]) });
    ({ page } = app);
    await settled(page);
    await click(page, "btn-model");
    await page.waitForFunction(() => document.getElementById("setup").hidden, { timeout: 600000, polling: 500 });
    assert.equal(await text(page, "status"), "");
    ok("with nothing to reuse, the model downloads, resumes from the fastest source and is checked");
  }
} finally {
  await app?.close();
  server?.close();
  rmSync(scratch, { recursive: true, force: true });
  if (savedClipboard) execFileSync("pbcopy", { input: savedClipboard, env: { ...process.env, LANG: "en_US.UTF-8" } });
}
console.log(`${passed} desktop tests passed`);

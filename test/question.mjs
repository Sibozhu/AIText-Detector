// Test per-answer messaging and badge layout in Chrome without downloading a model.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import puppeteer from "puppeteer";
import { questionRoute } from "../src/zhihu_cards.js";
import { answerHtml, answerParagraphs, answers, questionHtml, questionUrl } from "./question-fixture.mjs";

// Every listing of a question's answers is a question page, whatever its sort order.
for (const [path, want] of [["/question/529098791", "question"], ["/question/529098791/", "question"], ["/question/529098791/answers/updated", "question"],
  ["/question/529098791/answer/123", "answer"], ["/question/529098791/answer/123/", "answer"], ["/people/someone/answers", null], ["/", null]]) {
  assert.equal(questionRoute(path), want, path);
}

const bundle = (name) => readFileSync(new URL(`../dist/${name}`, import.meta.url), "utf8");
const later = { ...answers[1], id: 204, name: "稍后加载" };
const browser = await puppeteer.launch({ headless: true, args: ["--no-sandbox"] });
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1040, height: 800 });
  await page.setRequestInterception(true);
  page.on("request", (r) => r.url() === questionUrl
    ? r.respond({ status: 200, contentType: "text/html; charset=utf-8", body: questionHtml() }) : r.abort());
  await page.goto(questionUrl);
  await page.evaluate(() => {
    const scores = window.fixtureScores = [];
    let listener;
    const port = {
      onMessage: { addListener(fn) { listener = fn; queueMicrotask(() => fn({ type: "hello", enabled: true })); } },
      onDisconnect: { addListener() {} },
      postMessage(message) {
        if (message.type !== "score") return;
        scores.push(message);
        // The panel found 202 on the reviewed allowlist, and 201's author reviewed only up to an earlier date.
        if (message.key === "answer:202") { queueMicrotask(() => listener({ type: "allow", key: message.key, mode: "verified", text: "这篇内容已人工核验为人写", link: "https://site/allowlist/#x" })); return; }
        if (message.key === "answer:201") queueMicrotask(() => listener({ type: "allow", key: message.key, mode: "noted", text: "作者已人工核验,但这篇较新" }));
        const pct = Number(message.key.split(":")[1]) - 200;
        const result = { pct, pAi: 0.3, aiThr: 0.5, chars: 200, weakChars: 2 * pct, strongChars: 0, sents: 5, flagged: 1, strong: 0, level: "clear" };
        queueMicrotask(() => listener({ type: "result", key: message.key, result }));
      },
    };
    chrome.runtime = { id: "fixture", connect: () => port, onMessage: { addListener() {} } };
  });
  await page.addStyleTag({ content: bundle("zhihu_feed.css") });
  for (const name of ["zhihu_main.js", "zhihu_feed.js", "extract.js"]) await page.addScriptTag({ content: bundle(name) });
  await page.waitForFunction(() => document.querySelectorAll('.zhai-answer-badge-row > .zhai-badge[data-state="done"], .zhai-answer-badge-row > .zhai-badge[data-state="verified"]').length === 2);
  assert.equal(await page.$eval('[name="203"] .zhai-badge', (b) => b.textContent), "字数不足");
  const verified = await page.$eval('[name="202"] .zhai-badge', (b) => ({ state: b.dataset.state, text: b.textContent, tip: b.title, bar: getComputedStyle(b.querySelector(".zhai-bar")).display, mark: getComputedStyle(b.querySelector(".zhai-num"), "::before").content }));
  assert.deepEqual(verified, { state: "verified", text: "已核验", tip: "这篇内容已人工核验为人写\n核验名单:https://site/allowlist/#x", bar: "none", mark: '"✓"' });
  const noted = await page.$eval('[name="201"] .zhai-badge', (b) => ({ state: b.dataset.state, allow: b.dataset.allow, tip: b.title, mark: getComputedStyle(b.querySelector(".zhai-num"), "::after").content }));
  assert.equal(noted.state, "done"); assert.equal(noted.allow, "noted"); assert.equal(noted.mark, '"✓"');
  assert.match(noted.tip, /有 AI 信号不等于确定是 AI 写的。\n作者已人工核验,但这篇较新\n展开全文时会高亮有 AI 信号的句子,也可以点这里。$/);
  assert.deepEqual(await page.evaluate(() => window.fixtureScores.map((m) => m.meta)),
    [{ author: "writer-201", published: "2021-03-01T10:00:00.000Z" }, { author: "writer-202", published: "2021-03-02T10:00:00.000Z" }]);
  const first = await page.evaluate(() => Object.fromEntries(window.fixtureScores.map((m) => [m.key, m.paragraphs.join("\n")])));
  assert.deepEqual(first, Object.fromEntries(answers.slice(0, 2).map((a) => [`answer:${a.id}`, a.text])));
  const extract = () => page.evaluate(() => window.__zhAiDetectPage.extract());
  let out = await extract();
  assert.equal(out.listKind, "question");
  assert.equal(out.list, 3);
  assert.deepEqual(out.paragraphs, []);
  console.log("Question route scores two title-less answers separately and skips the short one.");
  console.log("A reviewed answer shows 已核验 without a score, and a reviewed author's newer answer keeps its score with a note.");

  for (const width of [1040, 360]) {
    await page.setViewport({ width, height: 800 });
    const layout = await page.$eval('[name="201"]', (card) => {
      const follow = card.querySelector(".FollowButton");
      const button = follow.getBoundingClientRect();
      const author = card.querySelector(".ContentItem-meta").getBoundingClientRect();
      const badge = card.querySelector(".zhai-badge").getBoundingClientRect();
      return {
        belowAuthor: badge.top >= Math.max(button.bottom, author.bottom),
        rightAligned: Math.abs(badge.right - author.right) < 1,
        followReceivesClicks: follow.contains(document.elementFromPoint(button.x + button.width / 2, button.y + button.height / 2)),
      };
    });
    assert.deepEqual(layout, { belowAuthor: true, rightAligned: true, followReceivesClicks: true }, `question layout at ${width}px`);
  }
  await page.$eval(".FollowButton", (button) => button.addEventListener("click", () => { button.textContent = "已关注"; }));
  await page.click(".FollowButton");
  assert.equal(await page.$eval(".FollowButton", (button) => button.textContent), "已关注");
  console.log("The answer badge is right-aligned below the author at desktop and narrow widths. The follow button receives a click.");

  await page.setViewport({ width: 1040, height: 800 });
  await page.evaluate((html) => {
    document.querySelector(".answers").insertAdjacentHTML("beforeend", `<div style="height:2400px"></div>${html}`);
    document.querySelector('meta[content$="/204"]').parentElement.id = "later-answer";
  }, answerHtml(later, { loading: true, metadataOnly: true }));
  await page.waitForSelector("#later-answer .zhai-badge");
  await page.$eval("#later-answer", (a) => a.scrollIntoView());
  assert.equal(await page.$eval("#later-answer .zhai-badge", (b) => b.dataset.state), "idle");
  await page.$eval("#later-answer .RichText", (body, html) => { body.innerHTML = html; }, answerParagraphs(later.text));
  await page.waitForSelector('#later-answer .zhai-badge[data-state="done"]');
  assert.equal(await page.$eval("#later-answer .zhai-badge", (b) => b.textContent), "4% AI");
  assert.equal(await page.evaluate(() => window.fixtureScores.filter((m) => m.key === "answer:204").length), 1);
  console.log("A newly loaded answer is detected after scrolling and hydration, using its answer URL as the key.");

  await page.evaluate(() => history.pushState(null, "", `${location.pathname}/answer/201`));
  assert.equal((await extract()).list, 4);
  await page.evaluate(() => {
    const range = new Range();
    range.selectNodeContents(document.querySelector('[name="201"] .RichText'));
    getSelection().addRange(range);
  });
  out = await extract();
  assert.equal(out.source, "selection");
  assert.equal(out.paragraphs.join("\n"), answers[0].text);
  console.log("An answer permalink with more responses still uses per-answer mode, and selections take priority.");

  await page.evaluate(() => {
    getSelection().removeAllRanges();
    history.pushState(null, "", "/");
    window.scrollTo(0, 0);
    for (const [id, title] of [[201, "图书馆"], [202, "一个很长的推荐页标题".repeat(8) + "UnbrokenWord".repeat(15)]]) {
      const heading = document.createElement("h2");
      heading.className = "ContentItem-title";
      const wrapper = document.createElement("div");
      const link = document.createElement("a");
      link.href = `/question/987654321/answer/${id}`;
      link.textContent = title;
      wrapper.append(link);
      heading.append(wrapper);
      document.querySelector(`[name="${id}"]`).prepend(heading);
    }
  });
  await page.waitForSelector('[name="202"] .ContentItem-title > .zhai-badge');
  const measureTitle = (id) => page.$eval(`[name="${id}"] .ContentItem-title`, (title) => {
    const range = new Range();
    range.selectNodeContents(title.querySelector("a"));
    const lines = [...range.getClientRects()];
    const badge = title.querySelector(".zhai-badge").getBoundingClientRect();
    return {
      rightAligned: Math.abs(badge.right - title.getBoundingClientRect().right) < 1,
      overlapsText: lines.some((r) => r.left < badge.right && r.right > badge.left && r.top < badge.bottom && r.bottom > badge.top),
      wraps: lines.length > 1,
      nearTop: badge.top - title.getBoundingClientRect().top <= 8,
      belowTitle: badge.top >= lines.at(-1).bottom,
    };
  });
  assert.deepEqual(await measureTitle(201), { rightAligned: true, overlapsText: false, wraps: false, nearTop: true, belowTitle: false });
  assert.deepEqual(await measureTitle(202), { rightAligned: true, overlapsText: false, wraps: true, nearTop: true, belowTitle: false });
  assert.equal(await page.$$('[name="202"] .zhai-answer-badge-row').then((rows) => rows.length), 0);
  await page.setViewport({ width: 300, height: 800 });
  assert.deepEqual(await measureTitle(201), { rightAligned: true, overlapsText: false, wraps: false, nearTop: true, belowTitle: false });
  assert.deepEqual(await measureTitle(202), { rightAligned: true, overlapsText: false, wraps: true, nearTop: false, belowTitle: true });
  console.log("Feed badges stay top-right beside short and long titles. On a narrow card, the badge wraps below the title.");
} finally { await browser.close(); }

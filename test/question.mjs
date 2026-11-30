// Test the question page, scrolling, and per-answer messaging without downloading a model.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import puppeteer from "puppeteer";
import { answerHtml, answerParagraphs, answers, questionHtml, questionUrl } from "./question-fixture.mjs";

const bundle = (name) => readFileSync(new URL(`../dist/${name}.js`, import.meta.url), "utf8");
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
        const pct = Number(message.key.split(":")[1]) - 200;
        const result = { pct, pAi: 0.3, aiThr: 0.5, chars: 200, weakChars: 2 * pct, strongChars: 0, sents: 5, flagged: 1, strong: 0, level: "clear" };
        queueMicrotask(() => listener({ type: "result", key: message.key, result }));
      },
    };
    chrome.runtime = { id: "fixture", connect: () => port, onMessage: { addListener() {} } };
  });
  for (const name of ["zhihu_main", "zhihu_feed", "extract"]) await page.addScriptTag({ content: bundle(name) });
  await page.waitForFunction(() => document.querySelectorAll('.ContentItem-meta > .zhai-badge[data-state="done"]').length === 2);
  assert.equal(await page.$eval('[name="203"] .zhai-badge', (b) => b.textContent), "字数不足");
  const first = await page.evaluate(() => Object.fromEntries(window.fixtureScores.map((m) => [m.key, m.paragraphs.join("\n")])));
  assert.deepEqual(first, Object.fromEntries(answers.slice(0, 2).map((a) => [`answer:${a.id}`, a.text])));
  const extract = () => page.evaluate(() => window.__zhAiDetectPage.extract());
  let out = await extract();
  assert.equal(out.listKind, "question");
  assert.equal(out.list, 3);
  assert.deepEqual(out.paragraphs, []);
  console.log("Question route scores two title-less answers separately and skips the short one.");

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
} finally { await browser.close(); }

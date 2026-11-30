import { readFileSync } from "node:fs";

export const questionUrl = "https://www.zhihu.com/question/987654321";
const { text: narrative } = JSON.parse(readFileSync(new URL("../models_ms/self_check.json", import.meta.url), "utf8"));
const structured = `要提升社区图书馆的使用体验，可以从空间导览、志愿服务和数字化指引三个方面入手。首先，应在入口设置一张简洁明了的楼层图，突出服务台、热门书区和无障碍通道。其次，可在周末安排志愿者轮值，为首次来馆的读者提供引导，并根据需要介绍借阅流程。
此外，可以在书架两端加入统一的颜色标识，并在官网同步发布馆内分区信息。图书馆还应定期收集读者反馈，对容易走错的区域优先调整。通过逐步落实这些措施，既能降低新读者的学习成本，也能让志愿者把更多时间留给需要一对一帮助的人。`;

export const answers = [
  { id: 201, name: "读者小记", initials: "读", text: narrative, follow: true },
  { id: 202, name: "设计笔记", initials: "设", text: structured },
  { id: 203, name: "沿路看看", initials: "沿", text: "入口处加一张清楚的楼层图，把服务台和新书区用醒目的颜色标出来。" },
];

export const answerParagraphs = (text) => text.split("\n").map((p) => `<p>${p}</p>`).join("");

export function answerHtml({ id, name, initials, text, follow }, { loading = false, metadataOnly = false } = {}) {
  return `<article class="ContentItem AnswerItem" itemscope ${metadataOnly ? "" : `name="${id}" data-zop='{"itemId":${id},"type":"answer"}'`}>
    <meta itemprop="url" content="${questionUrl}/answer/${id}">
    <meta itemprop="dateCreated" content="2021-03-0${id % 10}T10:00:00.000Z">
    <div class="ContentItem-meta">
      <div class="AuthorInfo" itemprop="author" itemscope><meta itemprop="url" content="https://www.zhihu.com/people/writer-${id}"><meta itemprop="dateCreated" content="2015-01-01"><span class="avatar">${initials}</span><strong>${name}</strong></div>
      ${follow ? '<button class="FollowButton" type="button">＋ 关注</button>' : ""}
    </div>
    <div class="RichContent"><div class="RichContent-inner"><div class="RichText ztext" itemprop="text">${loading ? "" : answerParagraphs(text)}</div></div></div>
  </article>`;
}

export function questionHtml(cards = answers) {
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>社区图书馆 · 回答示例</title>
  <style>
    :root { color-scheme: light; font: 15px/1.65 system-ui, sans-serif; color: #233745; background: #f1f6f7; }
    body { margin: 0; } main { max-width: 860px; margin: 0 auto; padding: 28px 24px 36px; }
    header { padding: 0 2px 10px; } header p { margin: 0 0 4px; color: #246c76; font-size: 13px; font-weight: 600; }
    h1 { margin: 0; color: #173743; font-size: 27px; line-height: 1.3; }
    .answers { display: grid; gap: 12px; }
    .AnswerItem { border: 1px solid #d8e5e8; border-radius: 12px; background: white; padding: 13px 17px; }
    .ContentItem-title a { white-space: nowrap; overflow-wrap: normal; }
    .ContentItem-meta:has(.FollowButton) { position: relative; min-height: 34px; }
    .FollowButton { position: absolute; top: 0; right: min(64px, 8%); height: 34px; padding: 0 12px; border: 0; border-radius: 6px; background: #e5f1ff; color: #145fac; font: inherit; }
    .AuthorInfo { display: flex; align-items: center; gap: 8px; }
    .avatar { display: inline-grid; place-items: center; width: 27px; height: 27px; border-radius: 8px; background: #e1f0f1; color: #246c76; }
    .RichText { margin-top: 8px; } .RichText p { margin: 0 0 6px; } .RichText p:last-child { margin: 0; }
  </style>
  <main><header><p>知乎问题页演示 · 示例回答</p><h1>怎样让第一次来社区图书馆的人更容易找到想看的书？</h1></header>
  <div class="answers">${cards.map((card) => answerHtml(card)).join("")}</div></main></html>`;
}

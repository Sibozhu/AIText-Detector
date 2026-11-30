// Build the project website for GitHub Pages: home, the reviewed allowlist, and how to apply.
//
//   node scripts/site.mjs [outdir]     (default _site)
//
// Static HTML with relative links, so it works at sibozhu.github.io/ZhiHuman/ and on a custom domain.
// It also publishes allowlist.json, which the extension downloads at most once a day.
import { copyFileSync, cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildIndex, loadEntries, validateAll } from "./allowlist.mjs";
import { CONTENT_TYPES, REASON_LABEL, TYPE_LABEL } from "../src/allowlist.js";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const DOCS = join(ROOT, "docs");
const REPO = process.env.REPO || "Sibozhu/ZhiHuman";
const GH = `https://github.com/${REPO}`;
const { version } = JSON.parse(readFileSync(join(ROOT, "package.json"), "utf8"));
const ZIP = `${GH}/releases/download/v${version}/zhihuman-chrome.zip`;
const ISSUE = `${GH}/issues/new?template=allowlist.yml`;
// Where the site is served from. Only the 404 page needs it: GitHub Pages serves it at any depth.
const BASE = process.env.SITE_BASE || `/${REPO.split("/")[1]}/`;

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const ext = (href, text, cls = "") => `<a${cls ? ` class="${cls}"` : ""} href="${esc(href)}" target="_blank" rel="noopener">${text}</a>`;
const arrow = '<span class="arrow" aria-hidden="true">→</span>';

const NAV = [["", "首页"], ["allowlist/", "核验名单"], ["submit/", "申请核验"]];
function page({ path, title, description, body, scripts = "", up = path.split("/").filter(Boolean).length ? "../" : "./" }) {
  const nav = NAV.map(([p, label]) => `<a href="${up}${p}"${p === path ? ' aria-current="page"' : ""}>${label}</a>`).join("");
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="theme-color" content="#f4efe4" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#10141b" media="(prefers-color-scheme: dark)">
<link rel="icon" href="${up}assets/icon.svg" type="image/svg+xml">
<link rel="stylesheet" href="${up}assets/site.css">
</head>
<body>
<header class="top">
  <div class="wrap top-in">
    <a class="brand" href="${up}"><img src="${up}assets/icon.svg" width="28" height="28" alt=""><span>人乎（ZhiHuman）</span></a>
    <nav aria-label="网站导航">${nav}${ext(GH, "GitHub", "gh")}</nav>
  </div>
</header>
<main>
${body}
</main>
<footer class="bottom">
  <div class="wrap">
    <p class="pull">检测结果只是阅读参考，请不要把它当作指控任何人的依据。</p>
    <p class="links"><a href="${up}privacy/">隐私政策</a>${ext(GH, "源码")}${ext(`${GH}/releases`, "版本记录")}${ext(`${GH}/issues`, "问题反馈")}${ext(`${GH}/blob/main/LICENSE`, "MIT 许可证")}</p>
    <p class="fine">项目网站没有访问统计。</p>
  </div>
</footer>
${scripts}
</body>
</html>
`;
}

// ---- home ----
// The specimen paragraph is original text written for this page.
const SPECIMEN = `<figure class="specimen rise" style="--i:3" aria-label="示例：扩展把一段知乎回答里有 AI 信号的句子标了出来">
    <div class="spec-head">
      <span class="spec-src">zhihu.com · 回答示例</span>
      <span class="badge" aria-hidden="true"><span class="bar"><i class="w"></i><i class="s"></i></span>48% AI</span>
    </div>
    <p class="spec-body">周末去了一趟社区图书馆，门口的楼层图换成了手绘版，比原来好认多了。<mark class="weak" style="--d:.9s">此外，图书馆还应定期收集读者反馈，对容易走错的区域优先调<span class="tail">整。<b class="score">0.71</b></span></mark>我在二楼找了半天旧期刊，最后是一位志愿者阿姨带我过去的。<mark class="strong" style="--d:1.6s">通过逐步落实这些措施，既能降低新读者的学习成本，也能让志愿者把时间留给更需要帮助的<span class="tail">人。<b class="score">0.94</b></span></mark></p>
    <figcaption class="spec-legend"><span><i class="k-weak"></i>弱信号</span><span><i class="k-strong"></i>强信号</span><span>有 AI 信号不等于确定是 AI 写的</span></figcaption>
  </figure>`;

function home(index) {
  return page({
    path: "", title: "人乎（ZhiHuman） · 在 Chrome 本地查看网页文字的 AI 写作信号",
    description: "Chrome 扩展：在浏览器本地运行模型，按句标出网页正文里的 AI 写作信号，在知乎列表和问题页逐条标记。",
    body: `
<section class="wrap hero">
  <div>
    <p class="kicker rise" style="--i:0">Chrome 扩展 · 本机推理 · v${esc(version)}</p>
    <h1 class="rise" style="--i:1">在 Chrome 本地查看网页文字的 AI 写作信号</h1>
    <p class="lead rise" style="--i:2">按句标出正文里有 AI 写作信号的地方，并在知乎首页、搜索结果和问题页里逐条标记。模型在你的浏览器里运行，网页内容不会上传。</p>
    <div class="cta rise" style="--i:3">
      <a class="btn primary" href="${esc(ZIP)}">下载 Chrome 扩展 ${arrow}</a>
      ${ext(GH, "在 GitHub 查看源码", "btn")}
    </div>
    <p class="fine rise" style="--i:4">需要 Chrome 121 或更新版本。首次使用时下载模型，约 1.27 GB。</p>
  </div>
  ${SPECIMEN}
</section>

<section class="wrap section">
  <div class="section-head">
    <div>
      <p class="kicker">在知乎上</p>
      <h2>刷知乎时，每条回答都带一个标记</h2>
    </div>
    <p class="lead">列表页的标记在标题右侧，问题页的标记在每条回答的作者信息下方。滚动加载出的新回答会自动排队检测，离屏幕中间近的先检测。</p>
  </div>
  <figure class="frame">
    <div class="frame-bar" aria-hidden="true"><i></i><i></i><i></i><span>www.zhihu.com/question/…</span></div>
    <img src="assets/zhihu-question.png" width="1410" height="986" alt="知乎问题页演示：每条回答的检测标签显示在作者区下方靠右，短回答显示字数不足" loading="lazy">
    <figcaption>图中的页面和回答是演示样例，标记由 Chrome 中运行的扩展实测生成。</figcaption>
  </figure>
</section>

<section class="wrap section">
  <p class="kicker">三个原则</p>
  <div class="principles">
    <article class="principle">
      <h3>在你的电脑上算</h3>
      <p>有 WebGPU 时用显卡运行，否则在 CPU 上用 WASM 运行。正文和结果都留在 Chrome 里。</p>
    </article>
    <article class="principle">
      <h3>按句子给出依据</h3>
      <p>不只给一个总分。每个被标记的句子都能在页面上高亮、定位，并看到它的平均分数。</p>
    </article>
    <article class="principle">
      <h3>误报可以申诉</h3>
      <span class="stamp" aria-hidden="true">已核验</span>
      <p>有证据表明是人写的内容，可以收进<a href="allowlist/">核验名单</a>。从源码构建的扩展会显示「已核验」。目前收录 ${index.count} 条。</p>
    </article>
  </div>
</section>

<section class="wrap section" id="other-installs">
  <h2>油猴和 DSH Web</h2>
  <div class="split">
    <div>
      <h3>油猴 · 知乎回答标记</h3>
      <p>把脚本地址粘贴到油猴的「管理面板 → 实用工具 → 从 URL 导入」。安装后，在知乎右下角点「人乎」并准备模型。</p>
      <a class="btn" href="downloads/zhihuman-zhihu.user.js">油猴脚本地址 ${arrow}</a>
      ${ext("https://www.tampermonkey.net/faq.php?locale=zh_CN&q=Q209", "开启脚本权限")}
    </div>
    <div>
      <h3>DSH Web · 粘贴文字检测</h3>
      <p>在 DeepSeek Harness Web 的左侧打开「人乎 · ZhiHuman」，粘贴文字即可检测。</p>
      <a class="btn" href="downloads/zhihuman-dsh.tgz" download>下载 DSH 安装包 ${arrow}</a>
      ${ext(`${GH}#油猴和-dsh-web`, "安装说明")}
    </div>
  </div>
</section>

<section class="wrap section split">
  <div>
    <p class="kicker">安装</p>
    <h2>四步装好</h2>
    <ol class="steps">
      <li><span>下载并解压<a href="${esc(ZIP)}">最新安装包</a>。</span></li>
      <li><span>打开 <code>chrome://extensions</code>，开启<strong>开发者模式</strong>，点<strong>加载已解压的扩展程序</strong>，选择解压出的 <code>dist/</code>。</span></li>
      <li><span>点工具栏里的扩展图标打开侧边栏，点<strong>下载模型</strong>。</span></li>
      <li><span>打开文章，点<strong>检测当前页面</strong>。也可以先选中一段文字，或把文字粘贴到侧边栏里检测。</span></li>
    </ol>
  </div>
  <div>
    <p class="kicker">怎么读结果</p>
    <h2>百分比不是“有多少是 AI 写的”</h2>
    <div class="note">
      <p>标记上的百分比，是<strong>有 AI 信号的句子占已检测文字的比例</strong>。模型既会漏报，也会误报，在知乎以外的文体上准确率没有经过验证。</p>
      <p>扩展首次使用时联网下载模型。源码版每日最多同步一次公开核验名单，匹配在本机完成。打开预填申请表时，GitHub 会收到检测页的网址和标题。</p>
    </div>
  </div>
</section>`,
  });
}

// ---- allowlist ----
const targetUrl = (e) => ({
  "zhihu-answer": `https://www.zhihu.com/answer/${e.target}`,
  "zhihu-article": `https://zhuanlan.zhihu.com/p/${e.target}`,
  "zhihu-author": `https://www.zhihu.com/people/${e.target}`,
})[e.type] ?? e.target;
const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };

function entryCard(e) {
  const scope = CONTENT_TYPES.includes(e.type) ? "content" : "author";
  const search = [e.id, e.title, e.target, e.submitted_by, TYPE_LABEL[e.type]].join(" ").toLowerCase();
  const rows = [
    ["依据", esc(REASON_LABEL[e.reason] ?? e.reason)],
    e.covers_until ? ["覆盖范围", `${esc(e.covers_until)} 及以前发布的内容`] : null,
    ["证据", `<ul>${e.evidence.map((ev) => `<li>${ext(ev.url, esc(ev.note || hostOf(ev.url)))}</li>`).join("")}</ul>`],
    e.ownership ? ["身份证明", e.ownership.method === "well-known"
      ? ext(new URL("/.well-known/aitext-detector.txt", targetUrl(e)).href, "站点 .well-known 文件")
      : ext(e.ownership.proof_url, "作者主页上的验证文字")] : null,
    ["提交", `${ext(`https://github.com/${e.submitted_by}`, esc(e.submitted_by))} · ${esc(e.submitted_at)}`],
    e.revoked ? ["撤销原因", `${esc(e.revoked.date)}：${esc(e.revoked.reason)}`] : null,
    e.note ? ["备注", esc(e.note)] : null,
  ].filter(Boolean);
  return `<li class="entry" id="${esc(e.id)}" data-type="${esc(e.type)}" data-scope="${scope}"${e.revoked ? " data-revoked" : ""} data-search="${esc(search)}">
  <span class="stamp${e.revoked ? " void" : ""}" aria-hidden="true">${e.revoked ? "已撤销" : "已核验"}</span>
  <div class="entry-head">
    <span class="type">${esc(TYPE_LABEL[e.type] ?? e.type)}</span>
    <a class="anchor" href="#${esc(e.id)}" aria-label="这条记录的链接">#${esc(e.id)}</a>
  </div>
  <h3>${ext(targetUrl(e), esc(e.title))}</h3>
  <dl>${rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>
  <p class="files">${ext(`${GH}/blob/main/allowlist/entries/${e.id}.json`, "记录文件")} · ${ext(`${GH}/commits/main/allowlist/entries/${e.id}.json`, "修改历史")}</p>
</li>`;
}

function allowlistPage(items, index) {
  const entries = items.map((i) => i.entry).sort((a, b) => (b.submitted_at > a.submitted_at ? 1 : b.submitted_at < a.submitted_at ? -1 : a.id < b.id ? -1 : 1));
  const revoked = entries.filter((e) => e.revoked).length;
  const options = Object.entries(TYPE_LABEL).map(([k, v]) => `<option value="${k}">${v}</option>`).join("");
  return page({
    path: "allowlist/", title: "核验名单 · 人乎（ZhiHuman）",
    description: "经过人工核验、有证据表明是人写的内容、作者和网站。从源码构建的扩展遇到它们会显示「已核验」。",
    body: `
<section class="wrap page-head">
  <p class="kicker rise" style="--i:0">公开档案</p>
  <h1 class="rise" style="--i:1">核验名单</h1>
  <p class="lead rise" style="--i:2">这些内容有证据表明是人写的。从源码构建的扩展遇到它们会显示「已核验」，不再运行检测。作者和网站类的记录只覆盖核验日期及以前发布的内容。</p>
  <div class="stats rise" style="--i:3">
    <div class="stat"><b>${index.count}</b><span>条生效</span></div>
${revoked ? `    <div class="stat"><b>${revoked}</b><span>条已撤销</span></div>` : ""}
    <div class="stat"><b>${esc(index.updated ?? "—")}</b><span>最近更新</span></div>
    <div class="stat"><b>JSON</b><a href="../allowlist.json">下载名单</a></div>
  </div>
  <div class="cta rise" style="--i:4"><a class="btn primary" href="../submit/">申请核验 ${arrow}</a></div>
</section>
<section class="wrap">
  ${entries.length ? `<form class="filter" role="search" onsubmit="return false">
    <label class="sr" for="q">搜索</label>
    <input id="q" type="search" placeholder="搜索标题、网址、作者或 GitHub 用户名" autocomplete="off">
    <label class="sr" for="t">类型</label>
    <select id="t"><option value="">全部类型</option>${options}</select>
  </form>
  <p id="shown" class="fine" aria-live="polite"></p>
  <ol class="entries">${entries.map(entryCard).join("\n")}</ol>
  <p id="none" class="empty" hidden>没有符合条件的记录。</p>` : `<div class="empty"><p>名单里还没有记录。如果你的文章被误判，<a href="../submit/">可以申请核验</a>。</p></div>`}
</section>`,
    scripts: entries.length ? '<script src="../assets/allowlist.js"></script>' : "",
  });
}

// ---- how to apply ----
function submitPage() {
  return page({
    path: "submit/", title: "申请核验 · 人乎（ZhiHuman）",
    description: "文章被误判为 AI 写作？提交证据，审核通过后收进核验名单。",
    body: `
<section class="wrap page-head">
  <p class="kicker rise" style="--i:0">误报申诉</p>
  <h1 class="rise" style="--i:1">文章被误判了？<br>提交证据，申请核验。</h1>
  <p class="lead rise" style="--i:2">如果你能证明某篇内容是人写的，可以申请收进核验名单。名单和每条申请都在 GitHub 上公开，任何人都可以查看和核对。</p>
</section>
<section class="wrap paths">
  <article class="path primary rise" style="--i:3">
    <span class="tag">推荐 · 不需要会用 Git</span>
    <h2>填申请表</h2>
    <p>填好网址和证据，维护者审核后代你添加。在源码版侧边栏的检测结果下方点「认为是误报？申请核验」，会自动填好网址和标题。</p>
    <div>${ext(ISSUE, `打开申请表 ${arrow}`, "btn primary")}</div>
  </article>
  <article class="path rise" style="--i:4">
    <span class="tag">会用 Git</span>
    <h2>提交 Pull Request</h2>
    <p>在 <code>allowlist/entries/</code> 里新建一个 JSON 文件。PR 上的自动检查会核对格式、重复记录和身份证明。</p>
    <div>${ext(`${GH}/blob/main/allowlist/README.md`, `查看文件格式 ${arrow}`, "btn")}</div>
  </article>
</section>
<section class="wrap prose">
  <h2><span class="n">01</span>可以申请哪些内容</h2>
  <div class="table">
  <table>
    <thead><tr><th>类型</th><th>范围</th><th>谁可以申请</th></tr></thead>
    <tbody>
      <tr><td>知乎回答、知乎文章、网页</td><td>一篇具体的内容</td><td>任何人</td></tr>
      <tr><td>知乎作者</td><td>这位作者在核验日期及以前发布的回答和文章</td><td>作者本人</td></tr>
      <tr><td>网站</td><td>这个网站或栏目在核验日期及以前发布的文章</td><td>作者或站长本人</td></tr>
    </tbody>
  </table>
  </div>
  <p>作者和网站类的记录不覆盖之后发布的内容：那些内容照常检测，标记上会附带说明“作者已核验”。</p>

  <h2><span class="n">02</span>什么证据有用</h2>
  <ul>
    <li><strong>发布时间早于大语言模型普及：</strong>2022 年 11 月 30 日（ChatGPT 发布）以前的存档快照，比如 ${ext("https://web.archive.org/", "Wayback Machine")}。</li>
    <li><strong>写作过程记录：</strong>草稿的版本历史、仓库提交记录、手稿照片。</li>
    <li><strong>作者本人申请：</strong>按下面的方法证明你就是作者。</li>
  </ul>
  <p>证据要能让陌生人自己核对。只说“这是我自己写的”不算证据。</p>

  <h2><span class="n">03</span>证明身份</h2>
  <p>申请作者或网站类记录时需要证明身份，两种方式任选一种：</p>
  <ul>
    <li><strong>自己的域名：</strong>放一个 <code>/.well-known/aitext-detector.txt</code> 文件，里面写一行 <code>github: 你的GitHub用户名</code>。自动检查会读取这个文件。</li>
    <li><strong>个人主页：</strong>在知乎个人简介或博客的“关于”页上写 <code>aitext-detector:你的GitHub用户名</code>。由维护者人工确认，合并后可以删掉。</li>
  </ul>

  <h2><span class="n">04</span>审核流程</h2>
  <ol class="steps">
    <li><span>提交申请表或 Pull Request。</span></li>
    <li><span>自动检查格式、重复记录和身份证明。</span></li>
    <li><span>维护者核对证据，合并即生效。</span></li>
    <li><span>网站发布新名单后，包含核验功能的源码版扩展会在下次同步时读取它。</span></li>
  </ol>
  <p>如果发现某条记录有问题，任何人都可以提 Pull Request 撤销它。撤销的记录保留在名单里，并标明原因。</p>
  <p class="fine">核验只说明“有证据表明这篇是人写的”，不代表对内容质量或观点的认可。</p>
</section>`,
  });
}

function notFound() {
  return page({ path: "404", up: BASE, title: "找不到页面 · 人乎（ZhiHuman）", description: "找不到页面", body: `
<section class="wrap page-head">
  <p class="kicker">404</p>
  <h1>找不到这个页面</h1>
  <p class="lead">链接可能已经失效。可以回到<a href="${BASE}">首页</a>，或者查看<a href="${BASE}allowlist/">核验名单</a>。</p>
</section>` });
}

export function buildSite(out) {
  const items = loadEntries();
  const problems = validateAll(items);
  if (problems.length) throw new Error(`allowlist has ${problems.length} problem(s); run node scripts/allowlist.mjs check`);
  const index = buildIndex(items);
  const publishingDocs = resolve(out) === DOCS;
  if (!publishingDocs) rmSync(out, { recursive: true, force: true });
  for (const d of ["assets", "allowlist", "submit", "privacy"]) mkdirSync(join(out, d), { recursive: true });
  writeFileSync(join(out, "index.html"), home(index));
  writeFileSync(join(out, "allowlist", "index.html"), allowlistPage(items, index));
  writeFileSync(join(out, "submit", "index.html"), submitPage());
  writeFileSync(join(out, "404.html"), notFound());
  writeFileSync(join(out, "allowlist.json"), JSON.stringify(index));
  copyFileSync(join(ROOT, "allowlist", "schema.json"), join(out, "allowlist", "schema.json"));
  copyFileSync(join(ROOT, "site", "site.css"), join(out, "assets", "site.css"));
  copyFileSync(join(ROOT, "site", "allowlist.js"), join(out, "assets", "allowlist.js"));
  copyFileSync(join(ROOT, "static", "icons", "icon.svg"), join(out, "assets", "icon.svg"));
  copyFileSync(join(DOCS, "zhihu-question.png"), join(out, "assets", "zhihu-question.png"));
  if (!publishingDocs) {
    copyFileSync(join(DOCS, "privacy", "index.html"), join(out, "privacy", "index.html"));
    for (const path of ["detector", "downloads"]) {
      if (existsSync(join(DOCS, path))) cpSync(join(DOCS, path), join(out, path), { recursive: true });
    }
  }
  return index;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const out = resolve(process.argv[2] ?? join(ROOT, "_site"));
  const index = buildSite(out);
  console.log(`site written to ${out} (${index.count} allowlist entries)`);
}

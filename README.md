<div align="center">
  <img src="static/icons/icon128.png" width="76" height="76" alt="AIText-Detector 图标">
  <h1>AIText-Detector</h1>
  <p><strong>在 Chrome 本地查看网页文字的 AI 写作信号。</strong></p>
</div>

<p align="center">
  <a href="https://github.com/Sibozhu/AIText-Detector/releases/latest/download/ai-text-detector-chrome.zip"><strong>下载 Chrome 扩展</strong></a> ·
  <a href="https://sibozhu.github.io/AIText-Detector/">项目网站</a> ·
  <a href="https://github.com/Sibozhu/AIText-Detector/releases">版本记录</a> ·
  <a href="README.en.md">English</a>
</p>

<p align="center">
  <a href="https://github.com/Sibozhu/AIText-Detector/releases/latest"><img src="https://img.shields.io/github/v/release/Sibozhu/AIText-Detector?label=Release" alt="最新版本"></a>
  <img src="https://img.shields.io/badge/Chrome-121%2B-4285F4" alt="Chrome 121 或更新版本">
  <a href="LICENSE"><img src="https://img.shields.io/badge/License-MIT-238636" alt="MIT 许可证"></a>
</p>

<p align="center"><img src="docs/zhihu-question.png" width="900" alt="知乎问题页演示，每条回答的检测标签显示在作者区下方靠右，短回答显示字数不足"></p>

*图中的页面和回答是演示样例，标记由 Chrome 中运行的扩展实测生成。*

## 快速开始

1. 用 Chrome 121 或更新版本，下载并解压 [最新安装包](https://github.com/Sibozhu/AIText-Detector/releases/latest/download/ai-text-detector-chrome.zip)。
2. 打开 `chrome://extensions`，开启**开发者模式**，点击**加载已解压的扩展程序**，选择解压后的 `dist/`。
3. 点击工具栏中的 AIText-Detector 图标打开侧边栏，再点击**下载模型**。首次下载约 1.27 GB，转换后约占用 653 MB 浏览器存储。
4. 打开文章后点击**检测当前页面**。也可以选中文字，或把文本粘贴到侧边栏。扩展会标出检测到 AI 写作信号的句子。

**更新扩展**时，把新版 `dist/` 放到原安装目录，再到 `chrome://extensions` 重新加载扩展。更新后刷新已打开的知乎页面。

## 在知乎使用

保持侧边栏打开，并开启**知乎卡片自动检测**。首页和搜索结果的标签位于标题右侧，窄卡片会自动换行。问题页的标签在各回答的作者区下方靠右显示。继续滚动时，新加载的回答会逐条进入检测队列。

模型至少需要 **200 字**，只计文字和数字。较短的内容显示「字数不足」。如果折叠卡片只提供了摘要，悬停可查看检测范围，展开后会按可读取的全文重新检查。浏览长回答时，标记会注明检测覆盖的开头范围。

标记上的百分比表示有 AI 信号的句子占已检测文字的比例。悬停可查看分类分数和信号详情。检测会漏报或误报，适合做阅读参考。要看单条回答的逐句结果，选中它的正文再点击检测。

## 误报与核验名单

如果你能证明某篇内容是人写的，可以申请把它收进[核验名单](https://sibozhu.github.io/AIText-Detector/allowlist/)。审核通过后，扩展遇到这篇内容会显示「已核验」，不再运行检测。侧边栏仍可点**仍然检测**查看模型结果。

- 单篇内容（知乎回答、知乎文章、其他网页）任何人都可以申请，需要附上能核对的证据，比如 2022 年 11 月 30 日以前的存档快照。
- 作者或网站本人可以申请覆盖自己在某个日期及以前发布的内容，需要证明身份。之后发布的内容照常检测，标记上会注明“作者已核验”。
- 不熟悉 GitHub 的话，在侧边栏的检测结果下方点「认为是误报？申请核验」，会打开填好网址的申请表。会用 Git 的话，可以直接在 [`allowlist/entries/`](allowlist/entries/) 新建记录并提交 PR。格式和审核规则见 [allowlist/README.md](allowlist/README.md)。

## 本地推理与隐私

- 网页正文和检测结果留在 Chrome。扩展优先使用 WebGPU，可用时通过 GPU 运行，其他情况下使用 WASM 在 CPU 上运行。
- 模型下载可在 Hugging Face 和魔搭之间选择并续传。浏览器对下载文件做 SHA-256 校验。可从侧边栏底部删除模型。
- 核验名单随扩展打包，扩展每天最多从项目网站下载一次最新版本。这个请求不带你正在看的网页，匹配在本机完成。除了模型和核验名单，扩展不发其他网络请求。
- 点击图标会授权扩展读取当前页面。知乎标记用到 `www.zhihu.com` 的站点权限。只有启用「切换页面时自动检测」才会申请其他网站的访问权限。

[隐私政策](https://sibozhu.github.io/AIText-Detector/privacy/)

## 从源码构建

使用 Node.js 22.12 或更新版本。

```bash
npm ci
npm run build
npm test
```

`npm run build` 生成可加载的 `dist/`，核验名单 `allowlist/entries/` 会编进侧边栏。`npm run site` 在 `_site/` 生成预览。网站从 `main` 的 `docs/` 发布。更新网站或核验名单时，维护者运行 `npm run site:docs` 并将生成的文件纳入 PR，合并后 GitHub Pages 会发布。`npm test` 检查核验名单的格式与匹配，在 Chrome 中验证问题页逐条检测和滚动加载，并运行哈希与数值转换测试。维护者可运行 `python3 scripts/package.py`，把正式构建打包为 `release/ai-text-detector-chrome.zip`。

遇到问题时，请附 Chrome 版本、扩展版本和复现步骤。 [提交 Issue](https://github.com/Sibozhu/AIText-Detector/issues/new)

## 许可证

原创扩展源码采用 MIT。安装包包含推理计算图，模型参数和分词器由浏览器首次使用时下载，适用各自的上游条款。 [MIT 许可证](LICENSE) · [第三方许可与模型来源](THIRD_PARTY_NOTICES.md)

<div align="center">
  <img src="static/icons/icon128.png" width="76" height="76" alt="AIText-Detector icon">
  <h1>AIText-Detector</h1>
  <p><strong>Explore AI-writing signals in web text, locally in Chrome.</strong></p>
</div>

<p align="center">
  <a href="https://github.com/Sibozhu/AIText-Detector/releases/latest/download/ai-text-detector-chrome.zip"><strong>Download the Chrome extension</strong></a> ·
  <a href="https://github.com/Sibozhu/AIText-Detector/releases">Release notes</a> ·
  <a href="README.md">简体中文</a>
</p>

<p align="center"><img src="docs/zhihu-question.png" width="900" alt="A Zhihu question demo with badges below each answer header and a Too short label on the third answer"></p>

*Chrome screenshot. The extension scored sample answers on a local demo page.*

## Quick start

1. In Chrome 121 or newer, download and extract the [latest ZIP](https://github.com/Sibozhu/AIText-Detector/releases/latest/download/ai-text-detector-chrome.zip).
2. Open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**, and select the extracted `dist/` folder.
3. Open the extension's side panel from the toolbar and select **下载模型** (Download model). The first download is about 1.27 GB. The converted model uses about 653 MB of browser storage.
4. Open an article and select **检测当前页面** (Check this page). You can also select part of a page or paste text in the panel. The extension highlights sentences with AI-writing signals. The current interface is in Chinese.

To update, replace the original `dist/` with the new one, reload the extension in `chrome://extensions`, and refresh any open Zhihu pages.

## Browse Zhihu answers

Keep the side panel open and enable **知乎卡片自动检测** (Automatically check Zhihu cards). The home feed and search results show badges to the right of card titles. Narrow cards can wrap the badge onto the next line. On question pages, badges are right-aligned below each answer's author row. More answers are queued as you scroll.

Checking requires at least **200 letters or digits**, including Han characters. Short inputs show **字数不足** (Too short). Hover for the score and the portion of text checked. A collapsed card may expose only an excerpt. Expanding it lets the extension check the available full text. For long answers, the badge indicates how much of the beginning was checked.

The percentage is the share of checked text covered by flagged sentences. Use the result as a reading aid. The model can miss AI writing and flag human writing. Select a single answer's text and check the page to see sentence-level details.

## Local inference and privacy

- Page text and results stay in Chrome. The extension uses WebGPU when available and falls back to WASM on the CPU.
- Model downloads can switch between Hugging Face and ModelScope and resume after an interruption. Chrome verifies the files with SHA-256. You can remove the model from the side panel.
- The toolbar action grants access to the current page. Zhihu badges use permission for `www.zhihu.com`. The extension requests access to other sites when you enable automatic checking on tab switches.

[Privacy policy (Chinese)](https://sibozhu.github.io/AIText-Detector/privacy/)

## Build from source

Use Node.js 22.12 or newer.

```bash
npm ci
npm run build
npm test
```

The build produces an unpacked extension in `dist/`. The tests cover question-page badges, scroll loading, hashing, and numeric conversion. To package a production build, run `python3 scripts/package.py` to create `release/ai-text-detector-chrome.zip`.

Include your Chrome version, extension version, and steps to reproduce when reporting a bug. [Open an issue](https://github.com/Sibozhu/AIText-Detector/issues/new)

## License

The original extension source is MIT-licensed. The ZIP includes the inference graph. Model parameters and the tokenizer are downloaded on first use and retain their upstream terms. [MIT license](LICENSE) · [Third-party notices and model attribution](THIRD_PARTY_NOTICES.md)

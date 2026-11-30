<div align="center">
  <img src="static/icons/icon128.png" width="76" height="76" alt="ZhiHuman icon">
  <h1>ZhiHuman</h1>
  <p><strong>Explore AI-writing signals in web text, locally in Chrome.</strong></p>
</div>

<p align="center">
  <a href="https://github.com/Sibozhu/ZhiHuman/releases/download/v0.7.2/zhihuman-chrome.zip"><strong>Download the Chrome extension</strong></a> ·
  <a href="https://sibozhu.github.io/ZhiHuman/">Website</a> ·
  <a href="https://github.com/Sibozhu/ZhiHuman/releases">Release notes</a> ·
  <a href="README.md">简体中文</a>
</p>

<p align="center">
  <a href="https://github.com/Sibozhu/ZhiHuman/releases/tag/v0.7.2"><img src="https://img.shields.io/badge/Release-v0.7.2-2ea44f" alt="Chrome extension v0.7.2"></a>
</p>

<p align="center"><img src="docs/zhihu-question.png" width="900" alt="A Zhihu question demo with badges below each answer header and a Too short label on the third answer"></p>

*Chrome screenshot. The extension scored sample answers on a local demo page.*

## Quick start

1. In Chrome 121 or newer, download and extract the [v0.7.2 ZIP](https://github.com/Sibozhu/ZhiHuman/releases/download/v0.7.2/zhihuman-chrome.zip).
2. Open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**, and select the extracted `dist/` folder.
3. Open the extension's side panel from the toolbar and select **下载模型** (Download model). The first download is about 1.27 GB. The converted model uses about 653 MB of browser storage.
4. Open an article and select **检测当前页面** (Check this page). You can also select part of a page or paste text in the panel. The extension highlights sentences with AI-writing signals. The current interface is in Chinese.

To update, replace the original `dist/` with the new one, reload the extension in `chrome://extensions`, and refresh any open Zhihu pages.

## Tampermonkey and DSH Web

- **Tampermonkey for Zhihu.** Copy the [script URL](https://sibozhu.github.io/ZhiHuman/downloads/zhihuman-zhihu.user.js) into **Dashboard → Utilities → Import from URL** and confirm the installation. On Zhihu, open 人乎 in the bottom right and prepare the model. Badges appear as you scroll. Expand a collapsed card to check its full text. The script checks for updates at the same URL. See the [Tampermonkey guide](https://www.tampermonkey.net/faq.php?locale=en&q=Q209) for enabling user scripts in Chrome.
- **DSH Web.** Tested with DeepSeek Harness `0.2.2-rc.5`. Install the bundle, choose 人乎 · ZhiHuman in the sidebar, and prepare the model before pasting text. These commands create a dedicated Web profile. If you have a Web profile, use its name in the last two commands.

```sh
dsh --profile zhihuman-web --from-default-profile web --dump-config
dsh plugin --profile zhihuman-web add https://sibozhu.github.io/ZhiHuman/downloads/zhihuman-dsh.tgz
dsh --profile zhihuman-web
```

Both run inference in the browser and need a first-time model download of about 1.27 GB. Text under 200 characters is marked 字数不足 (Too short). [Website downloads](https://sibozhu.github.io/ZhiHuman/#other-installs)

## Browse Zhihu answers

Keep the side panel open and enable **知乎卡片自动检测** (Automatically check Zhihu cards). The home feed and search results show badges to the right of card titles. Narrow cards can wrap the badge onto the next line. On question pages, badges are right-aligned below each answer's author row. More answers are queued as you scroll.

Checking requires at least **200 letters or digits**, including Han characters. Short inputs show **字数不足** (Too short). Hover for the score and the portion of text checked. A collapsed card may expose only an excerpt. Expanding it lets the extension check the available full text. For long answers, the badge indicates how much of the beginning was checked.

The percentage is the share of checked text covered by flagged sentences. Use the result as a reading aid. The model can miss AI writing and flag human writing. Select a single answer's text and check the page to see sentence-level details.

## False positives and the reviewed allowlist in source builds

If you can show that a piece of writing is human-written, you can ask to add it to the [reviewed allowlist](https://sibozhu.github.io/ZhiHuman/allowlist/). Once a maintainer approves it, an extension built from `main` shows **已核验** (Verified) for that content instead of running the model. The side panel still offers **仍然检测** (Check anyway).

- Anyone can nominate a single answer, article, or web page. The request needs evidence others can check, such as an archived copy from before November 30, 2022.
- Authors and site owners can cover their own writing up to a cut-off date after proving ownership. Later writing is still checked, and its badge notes that the author was reviewed.
- Below a page result, the side panel links to a prefilled request form. You can also add a file under [`allowlist/entries/`](allowlist/entries/) and open a pull request. See [allowlist/README.md](allowlist/README.md) (in Chinese) for the format and review rules.

## Local inference and privacy

- Page text and results stay in Chrome. The extension uses WebGPU when available and falls back to WASM on the CPU.
- Model downloads can switch between Hugging Face and ModelScope and resume after an interruption. Chrome verifies the files with SHA-256. You can remove the model from the side panel.
- An extension built from `main` includes the allowlist and downloads updates at most once a day. Matching happens locally. Opening the prefilled review form sends the detected page URL and title to GitHub.
- The toolbar action grants access to the current page. Zhihu badges use permission for `www.zhihu.com`. The extension requests access to other sites when you enable automatic checking on tab switches.

[Privacy policy (Chinese)](https://sibozhu.github.io/ZhiHuman/privacy/)

## Build from source

Use Node.js 22.12 or newer.

```bash
npm ci
npm run build
npm test
```

The build produces an unpacked extension in `dist/` and compiles the allowlist in `allowlist/entries/` into the side panel. `npm run site` builds the preview into `_site/`. GitHub Pages publishes from `docs/` on `main`. For website or allowlist updates, a maintainer runs `npm run site:docs` and includes the generated files in the pull request before merging. The tests cover the allowlist, question-page badges, scroll loading, hashing, and numeric conversion. To package a production build, run `python3 scripts/package.py` to create `release/zhihuman-chrome.zip`.

Include your Chrome version, extension version, and steps to reproduce when reporting a bug. [Open an issue](https://github.com/Sibozhu/ZhiHuman/issues/new)

Run `npm run integrations` to rebuild the hosted detector, userscript, and DSH bundle. For a new integration release, bump the version in `integrations/dsh/package.json` and commit the generated `docs/` files.

## License

The original extension source is MIT-licensed. The ZIP includes the inference graph. Model parameters and the tokenizer are downloaded on first use and retain their upstream terms. [MIT license](LICENSE) · [Third-party notices and model attribution](THIRD_PARTY_NOTICES.md)

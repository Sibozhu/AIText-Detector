import { startZhihuFeed } from "./zhihu_feed.js";

// The model runs in the extension's background page. It is started on demand and closes when unused,
// so the content script asks for it before connecting.
const alive = () => Boolean(chrome.runtime?.id);
const reconnect = startZhihuFeed(() => {
  if (!alive()) return null;
  const port = chrome.runtime.connect({ name: "zhihu-feed" });
  port.onDisconnect.addListener(() => { void chrome.runtime.lastError; });
  return port;
}, {
  wake: () => (alive() ? chrome.runtime.sendMessage({ type: "wake" }) : Promise.reject(new Error("extension reloaded"))),
  // Runs inside the reader's click, which is what lets the background open the side panel.
  openPanel: () => { if (alive()) chrome.runtime.sendMessage({ type: "open-panel" }).catch(() => {}); },
});
chrome.runtime.onMessage.addListener((m) => {
  if (m?.type === "zhihu-feed-panel-ready") reconnect();
});

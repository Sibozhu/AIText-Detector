import { startZhihuFeed } from "./zhihu_feed.js";

const reconnect = startZhihuFeed(() => {
  if (!chrome.runtime?.id) return null;
  const port = chrome.runtime.connect({ name: "zhihu-feed" });
  port.onDisconnect.addListener(() => { void chrome.runtime.lastError; });
  return port;
});
chrome.runtime.onMessage.addListener((m) => {
  if (m?.type === "zhihu-feed-panel-ready") reconnect();
});

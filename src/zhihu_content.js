import { startZhihuFeed } from "./zhihu_feed.js";
import { ext } from "./ext.js";

const reconnect = startZhihuFeed(() => {
  if (!ext.runtime?.id) return null;
  const port = ext.runtime.connect({ name: "zhihu-feed" });
  port.onDisconnect.addListener(() => { void ext.runtime.lastError; });
  return port;
});
ext.runtime.onMessage.addListener((m) => {
  if (m?.type === "zhihu-feed-panel-ready") reconnect();
});

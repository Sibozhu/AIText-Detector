import { ext } from "./ext.js";

// Chrome opens the panel through the sidePanel API; Firefox has no such API and shows the same
// page in a sidebar instead. Chrome's call names the window, Firefox's acts on the active window,
// which is the one the click came from either way.
const openPanel = (windowId) => (ext.sidePanel ? ext.sidePanel.open({ windowId }) : ext.sidebarAction.open());

// Clicking the toolbar icon opens the side panel for this window and grants activeTab for the page.
ext.action.onClicked.addListener((tab) => {
  // Must be called synchronously inside the user gesture; Firefox rejects sidebarAction.open()
  // outside a user action, and both calls below run before the first await.
  openPanel(tab.windowId).catch((e) => console.warn("opening the panel failed", e));
  // If the panel is already open, tell it which tab was just authorised.
  ext.runtime.sendMessage({ type: "action-clicked", tabId: tab.id, windowId: tab.windowId }).catch(() => {});
});

// The model runs in a hidden page (offscreen.html), so badges on zhihu keep working with the side panel
// closed. The page is made when a zhihu tab or a side panel asks for it and closes itself when unused.
let creating = null;
async function ensureHost() {
  if (!ext.offscreen) return; // Firefox: the host is part of this page (background_firefox.js)
  if (await ext.offscreen.hasDocument()) return;
  creating ??= ext.offscreen.createDocument({
    url: "offscreen.html", reasons: ["WORKERS"],
    justification: "Runs the on-device text detection model in a worker, so results can be shown on zhihu.com while the side panel is closed.",
  }).finally(() => { creating = null; });
  await creating;
}

ext.runtime.onMessage.addListener((m, sender, respond) => {
  if (m?.type === "wake") {
    ensureHost().then(() => respond(true), (e) => { console.warn("model host failed to start", e); respond(false); });
    return true;
  }
  if (m?.type === "open-panel" && sender.tab) {
    // Sent from a click on a badge: on Chrome that is still inside the user gesture sidePanel.open requires.
    // Firefox does not carry the gesture across a message, so the page is told to point at the toolbar icon.
    if (!ext.sidePanel) { respond(false); return; }
    ext.sidePanel.open({ windowId: sender.tab.windowId }).then(() => respond(true), (e) => { console.warn("sidePanel.open failed", e); respond(false); });
    return true;
  }
});

// A new install has no model yet: show how to get it. Updates stay quiet.
ext.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === "install") ext.tabs.create({ url: ext.runtime.getURL("welcome.html") });
});

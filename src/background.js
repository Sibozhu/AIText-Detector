// Clicking the toolbar icon opens the side panel for this window and grants activeTab for the page.
chrome.action.onClicked.addListener((tab) => {
  // Must be called synchronously inside the user gesture.
  chrome.sidePanel.open({ windowId: tab.windowId }).catch((e) => console.warn("sidePanel.open failed", e));
  // If the panel is already open, tell it which tab was just authorised.
  chrome.runtime.sendMessage({ type: "action-clicked", tabId: tab.id, windowId: tab.windowId }).catch(() => {});
});

// The model runs in a hidden page (offscreen.html), so badges on zhihu keep working with the side panel
// closed. The page is made when a zhihu tab or a side panel asks for it and closes itself when unused.
let creating = null;
async function ensureHost() {
  if (await chrome.offscreen.hasDocument()) return;
  creating ??= chrome.offscreen.createDocument({
    url: "offscreen.html", reasons: ["WORKERS"],
    justification: "Runs the on-device text detection model in a worker, so results can be shown on zhihu.com while the side panel is closed.",
  }).finally(() => { creating = null; });
  await creating;
}

chrome.runtime.onMessage.addListener((m, sender, respond) => {
  if (m?.type === "wake") {
    ensureHost().then(() => respond(true), (e) => { console.warn("model host failed to start", e); respond(false); });
    return true;
  }
  if (m?.type === "open-panel" && sender.tab) {
    // Sent from a click on a badge: still inside that user gesture, which sidePanel.open requires.
    chrome.sidePanel.open({ windowId: sender.tab.windowId }).catch((e) => console.warn("sidePanel.open failed", e));
  }
});

// A new install has no model yet: show how to get it. Updates stay quiet.
chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === "install") chrome.tabs.create({ url: chrome.runtime.getURL("welcome.html") });
});

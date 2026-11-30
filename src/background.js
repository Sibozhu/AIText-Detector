// Clicking the toolbar icon opens the side panel for this window and grants activeTab for the page.
chrome.action.onClicked.addListener((tab) => {
  // Must be called synchronously inside the user gesture.
  chrome.sidePanel.open({ windowId: tab.windowId }).catch((e) => console.warn("sidePanel.open failed", e));
  // If the panel is already open, tell it which tab was just authorised.
  chrome.runtime.sendMessage({ type: "action-clicked", tabId: tab.id, windowId: tab.windowId }).catch(() => {});
});

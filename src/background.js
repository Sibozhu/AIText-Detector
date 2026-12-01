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

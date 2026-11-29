const menuId = 'glasswall-analyze-selection';

chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({ id: menuId, title: 'Analyze Privately with GlassWall', contexts: ['selection'] });
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId !== menuId || tab?.id === undefined || info.frameId) return;
  void chrome.sidePanel.open({ windowId: tab.windowId }).catch(() => undefined);
  // Send only a short-lived tab reference. Extract the selection inside the isolated content script.
  void chrome.storage.session.set({ [`glasswall-context-${tab.windowId}`]: { tabId: tab.id, at: Date.now() } });
});

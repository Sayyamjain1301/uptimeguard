// Sets a default server address the first time the extension is installed.
chrome.runtime.onInstalled.addListener(async () => {
  const { serverUrl } = await chrome.storage.local.get('serverUrl');
  if (!serverUrl) await chrome.storage.local.set({ serverUrl: 'http://localhost:5001' });
});

// Answers the bridge script: title and address of the open tabs, nothing else.
// Only our own content script (running in a tab) is accepted.
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (
    sender.id !== chrome.runtime.id ||
    !sender.tab ||
    !message ||
    message.type !== 'GET_TABS'
  ) {
    return false;
  }
  const query = message.allWindows ? {} : { windowId: sender.tab.windowId };
  chrome.tabs.query(query).then((tabs) =>
    sendResponse({
      tabs: tabs.map((tab) => ({ title: tab.title || '', url: tab.url || '' })),
    })
  );
  return true; // the answer comes later
});

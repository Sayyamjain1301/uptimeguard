// Sets a default server address the first time the extension is installed.
chrome.runtime.onInstalled.addListener(async () => {
  const { serverUrl } = await chrome.storage.local.get('serverUrl');
  if (!serverUrl) await chrome.storage.local.set({ serverUrl: 'http://localhost:5001' });
});

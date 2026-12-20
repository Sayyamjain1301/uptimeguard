// Runs inside the UptimeGuard web app (localhost only, see manifest.json). It lets the page ask
// "which tabs are open?" through window.postMessage. The page itself can never read tabs; this
// script asks the extension's background worker, which is the only part with the tabs permission.
const post = (message) =>
  window.postMessage(
    { source: 'uptimeguard-extension', ...message },
    window.location.origin
  );

window.addEventListener('message', async (event) => {
  if (event.source !== window || !event.data || event.data.source !== 'uptimeguard-app')
    return;
  const { type, requestId } = event.data;
  if (type === 'PING') {
    post({ type: 'PONG', requestId, version: chrome.runtime.getManifest().version });
  } else if (type === 'GET_TABS') {
    try {
      const reply = await chrome.runtime.sendMessage({
        type: 'GET_TABS',
        allWindows: Boolean(event.data.allWindows),
      });
      post({ type: 'TABS', requestId, tabs: reply.tabs });
    } catch (err) {
      post({ type: 'ERROR', requestId, message: err.message });
    }
  }
});

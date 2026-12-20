// Talks to the UptimeGuard browser extension through window.postMessage.
// The extension's bridge script (extension/bridge.js) answers; without it nothing replies and
// the promise rejects with EXTENSION_MISSING after a short wait.
const TIMEOUT_MS = 800;

let counter = 0;

const ask = (type, payload = {}, timeoutMs = TIMEOUT_MS) =>
  new Promise((resolve, reject) => {
    counter += 1;
    const requestId = `req-${Date.now()}-${counter}`;
    const finish = (fn, value) => {
      window.removeEventListener('message', onMessage);
      clearTimeout(timer);
      fn(value);
    };
    const onMessage = (event) => {
      const data = event.data;
      if (event.source !== window || !data || data.source !== 'uptimeguard-extension')
        return;
      if (data.requestId !== requestId) return;
      if (data.type === 'ERROR')
        finish(reject, new Error(data.message || 'Extension error'));
      else finish(resolve, data);
    };
    const timer = setTimeout(
      () =>
        finish(
          reject,
          Object.assign(new Error('Extension not found'), { code: 'EXTENSION_MISSING' })
        ),
      timeoutMs
    );
    window.addEventListener('message', onMessage);
    window.postMessage(
      { source: 'uptimeguard-app', type, requestId, ...payload },
      window.location.origin
    );
  });

// True when the extension is installed and active on this page.
export const isExtensionInstalled = () =>
  ask('PING').then(
    () => true,
    () => false
  );

// Title and address of the tabs open in this browser window (or in all windows).
export const fetchOpenTabs = async (allWindows = false) => {
  const reply = await ask('GET_TABS', { allWindows }, 4000);
  return reply.tabs || [];
};

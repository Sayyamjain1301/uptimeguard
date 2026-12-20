import { chunk, tabsToCandidates, toImportPayload } from './lib.js';

const $ = (id) => document.getElementById(id);
const say = (text, kind = '') => {
  const el = $('message');
  el.textContent = text;
  el.className = kind;
};

let rows = [];

const readSettings = () => chrome.storage.local.get(['serverUrl', 'apiKey']);

// Calls the UptimeGuard API with the saved key. Throws an Error with a readable message.
const api = async (path, options = {}) => {
  const { serverUrl, apiKey } = await readSettings();
  let res;
  try {
    res = await fetch(`${serverUrl.replace(/\/$/, '')}/api${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        'X-API-Key': apiKey,
        ...options.headers,
      },
    });
  } catch {
    throw new Error('Cannot reach the server. Is UptimeGuard running at that address?');
  }
  const json = await res.json().catch(() => ({}));
  if (res.status === 401)
    throw new Error('The API key was not accepted. Check it in Settings.');
  if (res.status === 403)
    throw new Error('This key is read-only. Create a key with full access.');
  if (!res.ok) throw new Error(json.message || `Request failed (${res.status})`);
  return json.data;
};

const render = () => {
  const list = $('tabs');
  list.textContent = '';
  rows.forEach((row, index) => {
    const li = document.createElement('li');
    if (row.already || row.local) li.className = 'done';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.disabled = row.already || row.local;
    box.checked = Boolean(row.checked);
    box.setAttribute('aria-label', `Monitor ${row.name}`);
    box.addEventListener('change', () => {
      rows[index].checked = box.checked;
      updateButton();
    });
    const text = document.createElement('div');
    const name = document.createElement('div');
    name.className = 'name';
    name.textContent = row.name;
    if (row.already) {
      const tag = document.createElement('span');
      tag.className = 'tag';
      tag.textContent = 'already monitored';
      name.append(tag);
    }
    if (row.local) {
      const tag = document.createElement('span');
      tag.className = 'tag warn';
      tag.textContent = 'local address';
      name.append(tag);
    }
    const url = document.createElement('div');
    url.className = 'url';
    url.textContent = row.url;
    text.append(name, url);
    li.append(box, text);
    list.append(li);
  });
  updateButton();
};

const updateButton = () => {
  const count = rows.filter((r) => r.checked && !r.already && !r.local).length;
  $('monitor').disabled = count === 0;
  $('monitor').textContent = count ? `Monitor ${count} selected` : 'Monitor selected';
  const selectable = rows.filter((r) => !r.already && !r.local);
  $('selectAll').checked = selectable.length > 0 && selectable.every((r) => r.checked);
};

const loadTabs = async () => {
  say('');
  const tabs = await chrome.tabs.query({ currentWindow: true });
  let monitored = [];
  try {
    monitored = (await api('/services/export')).services
      .map((s) => s.url)
      .filter(Boolean);
  } catch (err) {
    say(err.message, 'error');
    return;
  }
  rows = tabsToCandidates(tabs, monitored).map((r) => ({
    ...r,
    checked: !r.already && !r.local,
  }));
  const open = rows.length;
  const fresh = rows.filter((r) => !r.already && !r.local).length;
  $('summary').textContent = open
    ? `${open} web page${open === 1 ? '' : 's'} open in this window, ${fresh} can be added.`
    : 'No web pages are open in this window.';
  render();
};

const showSettings = (visible) => {
  $('settings').hidden = !visible;
  $('main').hidden = visible;
};

$('toggleSettings').addEventListener('click', () => showSettings($('settings').hidden));

$('saveSettings').addEventListener('click', async () => {
  const serverUrl = $('serverUrl').value.trim().replace(/\/$/, '');
  const apiKey = $('apiKey').value.trim();
  if (!/^https?:\/\//.test(serverUrl) || !apiKey) {
    say('Enter the server address (http://...) and the API key.', 'error');
    return;
  }
  // Servers other than localhost need the user's permission once.
  const pattern = `${new URL(serverUrl).origin}/*`;
  const allowed = await chrome.permissions.contains({ origins: [pattern] });
  if (!allowed && !(await chrome.permissions.request({ origins: [pattern] }))) {
    say('Permission to reach that server was not granted.', 'error');
    return;
  }
  await chrome.storage.local.set({ serverUrl, apiKey });
  showSettings(false);
  await loadTabs();
});

$('selectAll').addEventListener('change', (event) => {
  rows = rows.map((r) => ({
    ...r,
    checked: r.already || r.local ? false : event.target.checked,
  }));
  render();
});

$('monitor').addEventListener('click', async () => {
  const chosen = rows.filter((r) => r.checked && !r.already && !r.local);
  $('monitor').disabled = true;
  say('Adding...');
  let created = 0;
  const skipped = [];
  try {
    for (const part of chunk(toImportPayload(chosen, Number($('interval').value)), 50)) {
      const result = await api('/services/import', {
        method: 'POST',
        body: JSON.stringify({ services: part }),
      });
      created += result.created;
      skipped.push(...result.skipped);
    }
  } catch (err) {
    say(err.message, 'error');
    updateButton();
    return;
  }
  const detail = skipped.length
    ? ` Skipped: ${skipped.map((s) => `${s.name} (${s.reason})`).join('; ')}`
    : '';
  say(`Added ${created}.${detail}`, skipped.length && !created ? 'error' : 'ok');
  await loadTabs();
  say(`Added ${created}.${detail}`, skipped.length && !created ? 'error' : 'ok');
});

(async () => {
  const { serverUrl, apiKey } = await readSettings();
  $('serverUrl').value = serverUrl || 'http://localhost:5001';
  if (!apiKey) {
    showSettings(true);
    return;
  }
  showSettings(false);
  await loadTabs();
})();

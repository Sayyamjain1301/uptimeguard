// Pure helpers for the popup, kept free of browser APIs so they can be unit tested.

// Same page, different spelling: drop the #fragment, lowercase the host, drop a trailing slash.
export const normalizeUrl = (value) => {
  try {
    const url = new URL(value);
    url.hash = '';
    let text = url.toString();
    if (text.endsWith('/')) text = text.slice(0, -1);
    return text;
  } catch {
    return '';
  }
};

const isWebUrl = (value) => /^https?:\/\//i.test(value || '');

// Addresses the server will refuse anyway (it blocks private and local targets to stop SSRF).
export const isLocalAddress = (value) => {
  let host = '';
  try {
    host = new URL(value).hostname.toLowerCase();
  } catch {
    return false;
  }
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local'))
    return true;
  if (host.startsWith('[')) return true; // IPv6 literals: leave them to the server
  const m = host.match(/^(\d+)\.(\d+)\.\d+\.\d+$/);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return (
    a === 10 ||
    a === 127 ||
    a === 0 ||
    (a === 169 && b === 254) ||
    (a === 192 && b === 168) ||
    (a === 172 && b >= 16 && b <= 31)
  );
};

// A monitor name must be 2-60 characters: use the page title, else the host name.
export const nameFor = (tab) => {
  const title = String(tab.title || '')
    .replace(/\s+/g, ' ')
    .trim();
  let host = '';
  try {
    host = new URL(tab.url).hostname.replace(/^www\./, '');
  } catch {
    host = '';
  }
  const name = (title.length >= 2 ? title : host).slice(0, 60).trim();
  return name.length >= 2 ? name : host || 'Website';
};

// Turns browser tabs into rows for the list. Only http(s) pages can be monitored; the same page
// open in two tabs shows once; `already` marks pages that are monitored and `local` marks
// addresses that cannot be monitored (localhost, private networks).
export const tabsToCandidates = (tabs, monitoredUrls = []) => {
  const monitored = new Set(monitoredUrls.map(normalizeUrl));
  const seen = new Set();
  const rows = [];
  for (const tab of tabs) {
    if (!isWebUrl(tab.url)) continue;
    const key = normalizeUrl(tab.url);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    rows.push({
      url: key,
      name: nameFor(tab),
      already: monitored.has(key),
      local: isLocalAddress(key),
    });
  }
  return rows;
};

// What the import endpoint expects. The server validates again, so this only shapes the data.
export const toImportPayload = (rows, intervalMinutes = 5) =>
  rows.map((row) => ({ name: row.name, url: row.url, intervalMinutes }));

export const chunk = (list, size) => {
  const out = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
};

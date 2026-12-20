// Turns pasted text into a list of links to choose from.
// Accepts one link per line, or links separated by spaces or commas. A bare "example.com" gets
// https:// in front. Duplicates (ignoring #fragment and a trailing slash) are shown once.
const normalize = (value) => {
  try {
    const url = new URL(value);
    url.hash = '';
    const text = url.toString();
    return text.endsWith('/') ? text.slice(0, -1) : text;
  } catch {
    return '';
  }
};

const withScheme = (token) => {
  if (/^https?:\/\//i.test(token)) return token;
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(token)) return ''; // ftp://, file:// ... not monitorable
  return /^[a-z0-9-]+(\.[a-z0-9-]+)+(:\d+)?([/?#].*)?$/i.test(token)
    ? `https://${token}`
    : '';
};

export const nameFromUrl = (url) => {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    return host.length >= 2 ? host.slice(0, 60) : 'Website';
  } catch {
    return 'Website';
  }
};

export const parseUrlList = (text) => {
  const seen = new Set();
  const rows = [];
  const ignored = [];
  String(text || '')
    .split(/[\s,;]+/)
    .filter(Boolean)
    .forEach((token) => {
      const url = normalize(withScheme(token));
      if (!url) {
        ignored.push(token);
        return;
      }
      if (seen.has(url)) return;
      seen.add(url);
      rows.push({ url, name: nameFromUrl(url) });
    });
  return { rows, ignored };
};

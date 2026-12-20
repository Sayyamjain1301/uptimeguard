const {
  isHttpUrl,
  isPrivateUrl,
  isPrivateHost,
  allowPrivateUrls,
} = require('./urlSafety');

const TCP_PATTERN = /^tcp:\/\/([^:/\s]+):(\d{1,5})$/;

const parseTcpTarget = (url) => {
  const match = TCP_PATTERN.exec(url);
  if (!match) return null;
  const port = Number(match[2]);
  if (port < 1 || port > 65535) return null;
  return { host: match[1], port };
};

// Returns an error message for a bad target, or null when it is fine.
const validateTarget = (type, url) => {
  if (type === 'heartbeat') return null;
  if (typeof url !== 'string' || !url.trim()) return 'URL is required';
  const value = url.trim();
  if (type === 'tcp') {
    const target = parseTcpTarget(value);
    if (!target) return 'Use the form tcp://host:port with a port from 1 to 65535';
    if (!allowPrivateUrls() && isPrivateHost(target.host)) {
      return 'Private, localhost and link-local addresses are not allowed';
    }
    return null;
  }
  if (!isHttpUrl(value)) return 'URL must be a valid http or https URL';
  if (!allowPrivateUrls() && isPrivateUrl(value)) {
    return 'Private, localhost and link-local addresses are not allowed';
  }
  return null;
};

module.exports = { validateTarget, parseTcpTarget };

// Blocks URLs that point at the machine itself or private networks (SSRF protection).
const PRIVATE_IPV4 = [
  /^127\./,
  /^0\./,
  /^10\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^192\.168\./,
  /^169\.254\./,
];

const isPrivateHost = (hostname) => {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.localhost')) return true;
  if (host === '::1' || host === '::') return true;
  return PRIVATE_IPV4.some((pattern) => pattern.test(host));
};

const isHttpUrl = (value) => {
  try {
    const { protocol } = new URL(value);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
};

const isPrivateUrl = (value) => {
  try {
    return isPrivateHost(new URL(value).hostname);
  } catch {
    return false;
  }
};

const allowPrivateUrls = () => process.env.ALLOW_PRIVATE_URLS === 'true';

module.exports = { isHttpUrl, isPrivateUrl, isPrivateHost, allowPrivateUrls };

// Blocks URLs that point at the machine itself or private networks (SSRF protection).
const PRIVATE_IPV4 = [
  /^127\./,
  /^0\./,
  /^10\./,
  /^172\.(1[6-9]|2\d|3[01])\./,
  /^192\.168\./,
  /^169\.254\./,
];

const isPrivateIpv4 = (host) => PRIVATE_IPV4.some((pattern) => pattern.test(host));

// IPv4-mapped IPv6 such as [::ffff:127.0.0.1] is normalised by Node to ::ffff:7f00:1.
const mappedIpv4 = (host) => {
  const match = host.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (!match) return null;
  const high = parseInt(match[1], 16);
  const low = parseInt(match[2], 16);
  return [high >> 8, high & 255, low >> 8, low & 255].join('.');
};

const isPrivateIpv6 = (host) => {
  if (host === '::1' || host === '::') return true;
  if (/^f[cd][0-9a-f]{2}:/.test(host)) return true; // unique local fc00::/7
  if (/^fe[89ab][0-9a-f]:/.test(host)) return true; // link-local fe80::/10
  const mapped = mappedIpv4(host);
  return mapped !== null && isPrivateIpv4(mapped);
};

const isPrivateHost = (hostname) => {
  const host = hostname
    .toLowerCase()
    .replace(/^\[|\]$/g, '')
    .replace(/\.$/, ''); // "localhost." is the same host as "localhost"
  if (host === 'localhost' || host.endsWith('.localhost')) return true;
  if (host.includes(':')) return isPrivateIpv6(host);
  return isPrivateIpv4(host);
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

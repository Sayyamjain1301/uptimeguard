const axios = require('axios');

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;
// Second-level labels that act like a public suffix (example.co.uk, example.com.au ...).
const SECOND_LEVEL = ['co', 'com', 'org', 'net', 'ac', 'gov', 'edu'];

// The part of a hostname you actually register: www.example.com -> example.com.
// Without the public suffix list this is a best guess that covers the common cases.
const registrableDomain = (hostname) => {
  const host = String(hostname || '')
    .toLowerCase()
    .replace(/\.$/, '');
  if (!host.includes('.') || IPV4.test(host) || host.includes(':')) return null;
  const parts = host.split('.');
  const tld = parts[parts.length - 1];
  const sld = parts[parts.length - 2];
  const twoLevel = parts.length >= 3 && tld.length === 2 && SECOND_LEVEL.includes(sld);
  return parts.slice(twoLevel ? -3 : -2).join('.');
};

// Asks the public RDAP service when the domain registration expires. Returns null on any
// problem (unknown TLD, timeout, no expiry event): this is information, not a health check.
const getDomainExpiry = async (hostname) => {
  const domain = registrableDomain(hostname);
  if (!domain) return null;
  try {
    const res = await axios.get(`https://rdap.org/domain/${encodeURIComponent(domain)}`, {
      timeout: 8000,
      headers: { Accept: 'application/rdap+json' },
    });
    const event = ((res && res.data && res.data.events) || []).find(
      (e) => e.eventAction === 'expiration'
    );
    const date = event ? new Date(event.eventDate) : null;
    return date && !Number.isNaN(date.getTime()) ? date : null;
  } catch {
    return null;
  }
};

module.exports = { registrableDomain, getDomainExpiry };

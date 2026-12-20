const tls = require('tls');

// Reads the expiry date of a site's TLS certificate. Returns null if it cannot be read
// (not https, connection error, timeout). We only read metadata, so an already expired
// certificate is still accepted here: showing "expired" is the whole point.
const getCertExpiry = (url, timeoutMs = 5000) =>
  new Promise((resolve) => {
    let parsed;
    try {
      parsed = new URL(url);
    } catch {
      return resolve(null);
    }
    if (parsed.protocol !== 'https:') return resolve(null);

    const socket = tls.connect(
      {
        host: parsed.hostname,
        port: Number(parsed.port) || 443,
        servername: parsed.hostname,
        timeout: timeoutMs,
        rejectUnauthorized: false,
      },
      () => {
        const cert = socket.getPeerCertificate();
        socket.end();
        resolve(cert && cert.valid_to ? new Date(cert.valid_to) : null);
      }
    );
    socket.on('timeout', () => {
      socket.destroy();
      resolve(null);
    });
    socket.on('error', () => resolve(null));
  });

module.exports = { getCertExpiry };

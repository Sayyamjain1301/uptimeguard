const net = require('net');

// Tries to open a TCP connection. Never throws: failures become a DOWN result.
const checkPort = (host, port, timeoutMs) =>
  new Promise((resolve) => {
    const startedAt = Date.now();
    const socket = net.connect({ host, port });
    socket.setTimeout(timeoutMs);

    const finish = (result) => {
      socket.destroy();
      resolve({ statusCode: null, ...result });
    };
    const down = (error) =>
      finish({ status: 'DOWN', responseTimeMs: null, error: error.slice(0, 300) });

    socket.once('connect', () =>
      finish({ status: 'UP', responseTimeMs: Date.now() - startedAt, error: null })
    );
    socket.once('timeout', () => down(`Connection timed out after ${timeoutMs} ms`));
    socket.once('error', (err) => down(`${err.code || 'ERROR'}: ${err.message}`));
  });

module.exports = { checkPort };

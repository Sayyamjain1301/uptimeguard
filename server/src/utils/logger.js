// Tiny logger so no console.log is scattered in the code.
const write = (stream, level, message) => {
  if (process.env.NODE_ENV === 'test') return;
  stream.write(`[${new Date().toISOString()}] ${level} ${message}\n`);
};

module.exports = {
  info: (message) => write(process.stdout, 'INFO', message),
  error: (message) => write(process.stderr, 'ERROR', message),
};

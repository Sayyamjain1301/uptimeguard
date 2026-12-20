require('dotenv').config();
const app = require('./app');
const { connectDB, disconnectDB } = require('./config/db');
const logger = require('./utils/logger');

const PORT = process.env.PORT || 5000;

const start = async () => {
  await connectDB();
  const server = app.listen(PORT, () => logger.info(`Server listening on port ${PORT}`));

  // Graceful shutdown: stop accepting requests, then close the DB.
  const shutdown = (signal) => {
    logger.info(`${signal} received, shutting down`);
    server.close(async () => {
      await disconnectDB();
      process.exit(0);
    });
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
};

start().catch((err) => {
  logger.error(`Failed to start: ${err.message}`);
  process.exit(1);
});

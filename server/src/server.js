require('dotenv').config();
const app = require('./app');
const { connectDB, disconnectDB, syncIndexes } = require('./config/db');
const { startScheduler } = require('./jobs/scheduler');
const logger = require('./utils/logger');

const PORT = process.env.PORT || 5000;

const start = async () => {
  if (!process.env.JWT_SECRET) throw new Error('JWT_SECRET is not set');
  await connectDB();
  await syncIndexes();
  const server = app.listen(PORT, () => logger.info(`Server listening on port ${PORT}`));

  const task = process.env.SCHEDULER_ENABLED === 'false' ? null : startScheduler();

  // Graceful shutdown: stop accepting requests, then close the DB.
  const shutdown = (signal) => {
    logger.info(`${signal} received, shutting down`);
    if (task) task.stop();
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

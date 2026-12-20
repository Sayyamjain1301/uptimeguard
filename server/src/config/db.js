const mongoose = require('mongoose');
const logger = require('../utils/logger');

const connectDB = async (uri = process.env.MONGO_URI) => {
  if (!uri) throw new Error('MONGO_URI is not set');
  await mongoose.connect(uri);
  logger.info('MongoDB connected');
};

// Makes the database indexes match the schemas: creates missing ones and drops stale ones
// (for example the old unique index on url alone, which blocked per-user URLs after upgrading).
const syncIndexes = () =>
  Promise.all(Object.values(mongoose.models).map((model) => model.syncIndexes()));

const disconnectDB = () => mongoose.disconnect();

module.exports = { connectDB, disconnectDB, syncIndexes };

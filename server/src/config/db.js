const mongoose = require('mongoose');
const logger = require('../utils/logger');

const connectDB = async (uri = process.env.MONGO_URI) => {
  if (!uri) throw new Error('MONGO_URI is not set');
  await mongoose.connect(uri);
  logger.info('MongoDB connected');
};

const disconnectDB = () => mongoose.disconnect();

module.exports = { connectDB, disconnectDB };

// Shared helper: starts an in-memory MongoDB for tests.
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');

let mongod;

const startTestDb = async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  // Make sure unique and partial indexes exist before tests run.
  await Promise.all(Object.values(mongoose.models).map((model) => model.init()));
};

const clearTestDb = async () => {
  await Promise.all(
    Object.values(mongoose.connection.collections).map((c) => c.deleteMany({}))
  );
};

const stopTestDb = async () => {
  await mongoose.disconnect();
  await mongod.stop();
};

module.exports = { startTestDb, clearTestDb, stopTestDb };

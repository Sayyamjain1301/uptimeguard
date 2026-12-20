const crypto = require('crypto');
const ApiKey = require('../models/ApiKey');
const ApiError = require('../utils/ApiError');

const MAX_KEYS_PER_USER = 10;

const hashKey = (key) => crypto.createHash('sha256').update(key).digest('hex');

const toPublic = (apiKey) => ({
  id: apiKey._id,
  name: apiKey.name,
  prefix: apiKey.prefix,
  scope: apiKey.scope,
  lastUsedAt: apiKey.lastUsedAt,
  createdAt: apiKey.createdAt,
});

const list = async (ownerId) =>
  (await ApiKey.find({ owner: ownerId }).sort({ createdAt: -1 })).map(toPublic);

// The full key is returned once, here. Afterwards only its prefix can be shown.
const create = async (ownerId, name, scope = 'write') => {
  if ((await ApiKey.countDocuments({ owner: ownerId })) >= MAX_KEYS_PER_USER) {
    throw new ApiError(400, `You can have at most ${MAX_KEYS_PER_USER} API keys`);
  }
  const key = `ug_${crypto.randomBytes(24).toString('hex')}`;
  const apiKey = await ApiKey.create({
    owner: ownerId,
    name,
    scope,
    keyHash: hashKey(key),
    prefix: key.slice(0, 10),
  });
  return { ...toPublic(apiKey), key };
};

const remove = async (id, ownerId) => {
  const apiKey = await ApiKey.findOneAndDelete({ _id: id, owner: ownerId });
  if (!apiKey) throw new ApiError(404, 'API key not found');
};

const findByKey = (key) => ApiKey.findOne({ keyHash: hashKey(key) });

module.exports = { list, create, remove, findByKey };

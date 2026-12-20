const mongoose = require('mongoose');

const apiKeySchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 40 },
    // Only a hash is stored, so a database leak does not reveal usable keys.
    keyHash: { type: String, required: true, unique: true },
    prefix: { type: String, required: true },
    // read keys can only use GET requests.
    scope: { type: String, enum: ['write', 'read'], default: 'write' },
    lastUsedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('ApiKey', apiKeySchema);

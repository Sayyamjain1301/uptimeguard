const mongoose = require('mongoose');

const RETENTION_DAYS = Number(process.env.CHECK_RETENTION_DAYS) || 30;

const checkSchema = new mongoose.Schema({
  service: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Service',
    required: true,
    index: true,
  },
  status: { type: String, enum: ['UP', 'DOWN'], required: true },
  statusCode: { type: Number, default: null },
  responseTimeMs: { type: Number, default: null },
  error: { type: String, default: null },
  slow: { type: Boolean, default: false },
  checkedAt: { type: Date, default: Date.now },
});

// Newest-first queries per service are the most common read.
checkSchema.index({ service: 1, checkedAt: -1 });
// TTL index: MongoDB deletes old checks automatically.
checkSchema.index(
  { checkedAt: 1 },
  { expireAfterSeconds: RETENTION_DAYS * 24 * 60 * 60 }
);

module.exports = mongoose.model('Check', checkSchema);

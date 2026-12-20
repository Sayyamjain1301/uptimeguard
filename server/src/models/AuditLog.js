const mongoose = require('mongoose');

const RETENTION_DAYS = 90;

const auditSchema = new mongoose.Schema({
  owner: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
    index: true,
  },
  action: { type: String, required: true, maxlength: 60 },
  target: { type: String, default: '', maxlength: 200 },
  ip: { type: String, default: '', maxlength: 64 },
  createdAt: { type: Date, default: Date.now },
});

auditSchema.index({ owner: 1, createdAt: -1 });
// Old entries delete themselves.
auditSchema.index(
  { createdAt: 1 },
  { expireAfterSeconds: RETENTION_DAYS * 24 * 60 * 60 }
);

module.exports = mongoose.model('AuditLog', auditSchema);

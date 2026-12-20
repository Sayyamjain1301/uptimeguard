const mongoose = require('mongoose');

const INTERVALS = [1, 5, 10, 15, 30, 60];

const serviceSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Name is required'],
      trim: true,
      minlength: [2, 'Name must be at least 2 characters'],
      maxlength: [60, 'Name must be at most 60 characters'],
    },
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    url: { type: String, required: [true, 'URL is required'], trim: true },
    intervalMinutes: {
      type: Number,
      enum: {
        values: INTERVALS,
        message: 'Interval must be one of ' + INTERVALS.join(', '),
      },
      default: 5,
    },
    expectedStatus: { type: Number, min: 100, max: 599, default: 200 },
    timeoutSeconds: { type: Number, min: 1, max: 30, default: 10 },
    isActive: { type: Boolean, default: true },
    // Service is marked DOWN only after this many failed checks in a row.
    failureThreshold: { type: Number, min: 1, max: 5, default: 1 },
    consecutiveFailures: { type: Number, default: 0 },
    alertWebhookUrl: { type: String, trim: true, default: '' },
    alertEmail: { type: String, trim: true, lowercase: true, default: '' },
    // Public services appear on the owner's public status page.
    isPublic: { type: Boolean, default: false },
    sslExpiresAt: { type: Date, default: null },
    sslCheckedAt: { type: Date, default: null },
    currentStatus: { type: String, enum: ['UP', 'DOWN', 'UNKNOWN'], default: 'UNKNOWN' },
    lastCheckedAt: { type: Date, default: null },
    lastResponseTimeMs: { type: Number, default: null },
  },
  { timestamps: true }
);

// Each user can monitor a URL once; different users may monitor the same URL.
serviceSchema.index({ owner: 1, url: 1 }, { unique: true });

const Service = mongoose.model('Service', serviceSchema);
Service.INTERVALS = INTERVALS;

module.exports = Service;

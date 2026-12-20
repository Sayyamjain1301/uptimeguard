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
    // http: request a URL. tcp: open a port (tcp://host:port). heartbeat: wait for the job to ping us.
    type: { type: String, enum: ['http', 'tcp', 'heartbeat'], default: 'http' },
    method: { type: String, enum: ['GET', 'HEAD', 'POST'], default: 'GET' },
    requestHeaders: {
      type: [
        {
          _id: false,
          name: { type: String, trim: true, maxlength: 60 },
          value: { type: String, maxlength: 300 },
        },
      ],
      default: [],
    },
    requestBody: { type: String, default: '', maxlength: 1000 },
    // Optional content check on the response body.
    keyword: { type: String, trim: true, default: '', maxlength: 100 },
    keywordMode: { type: String, enum: ['', 'contains', 'absent'], default: '' },
    // A healthy response slower than this is flagged as slow (no incident is opened).
    slowThresholdMs: { type: Number, min: 50, max: 60000, default: null },
    lastCheckSlow: { type: Boolean, default: false },
    tags: { type: [String], default: [] },
    // Link to the instructions for fixing this service; included in alerts.
    runbookUrl: { type: String, trim: true, maxlength: 500, default: '' },
    // Services with the same group are shown together on the public status page.
    group: { type: String, trim: true, maxlength: 30, default: '' },
    // Alerts are paused until this moment ("snooze"). Checks and incidents still happen.
    alertsMutedUntil: { type: Date, default: null },
    // Reminders are not sent between these UTC hours (both null = no quiet hours).
    quietHoursStart: { type: Number, min: 0, max: 23, default: null },
    quietHoursEnd: { type: Number, min: 0, max: 23, default: null },
    heartbeatToken: { type: String, default: undefined },
    lastHeartbeatAt: { type: Date, default: null },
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
    // How the webhook payload is shaped, and an optional secret used to sign it.
    alertWebhookType: {
      type: String,
      enum: ['generic', 'slack', 'discord', 'teams', 'telegram'],
      default: 'generic',
    },
    webhookSecret: { type: String, select: false, maxlength: 100 },
    webhookSecretSet: { type: Boolean, default: false },
    // If nobody acknowledges an incident within this many minutes, alert the escalation contacts.
    escalationMinutes: { type: Number, min: 0, max: 240, default: 0 },
    escalationWebhookUrl: { type: String, trim: true, default: '' },
    escalationEmail: { type: String, trim: true, lowercase: true, default: '' },
    // Repeat the alert every N minutes while an incident stays open and unacknowledged (0 = off).
    reminderMinutes: { type: Number, min: 0, max: 1440, default: 0 },
    // Uptime goal in percent, used for the error budget in reports.
    slaTargetPercent: { type: Number, min: 90, max: 100, default: null },
    alertEmail: { type: String, trim: true, lowercase: true, default: '' },
    // Public services appear on the owner's public status page.
    isPublic: { type: Boolean, default: false },
    sslExpiresAt: { type: Date, default: null },
    domainExpiresAt: { type: Date, default: null },
    domainCheckedAt: { type: Date, default: null },
    sslCheckedAt: { type: Date, default: null },
    currentStatus: { type: String, enum: ['UP', 'DOWN', 'UNKNOWN'], default: 'UNKNOWN' },
    lastCheckedAt: { type: Date, default: null },
    lastResponseTimeMs: { type: Number, default: null },
  },
  { timestamps: true }
);

// Each user can monitor a URL once; different users may monitor the same URL.
serviceSchema.index({ owner: 1, url: 1 }, { unique: true });
serviceSchema.index({ heartbeatToken: 1 }, { unique: true, sparse: true });

// The signing secret is write-only: it is never included when a service is sent to a client.
serviceSchema.set('toJSON', {
  transform: (_doc, ret) => {
    delete ret.webhookSecret;
    return ret;
  },
});

const Service = mongoose.model('Service', serviceSchema);
Service.INTERVALS = INTERVALS;

module.exports = Service;

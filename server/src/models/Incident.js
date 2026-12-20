const mongoose = require('mongoose');

const noteSchema = new mongoose.Schema({
  text: { type: String, required: true, trim: true, minlength: 1, maxlength: 500 },
  createdAt: { type: Date, default: Date.now },
});

// Public updates are shown on the status page (unlike private notes).
const updateSchema = new mongoose.Schema({
  status: {
    type: String,
    enum: ['investigating', 'identified', 'monitoring', 'resolved'],
    required: true,
  },
  message: { type: String, required: true, trim: true, minlength: 1, maxlength: 500 },
  createdAt: { type: Date, default: Date.now },
});

const incidentSchema = new mongoose.Schema(
  {
    service: { type: mongoose.Schema.Types.ObjectId, ref: 'Service', required: true },
    status: { type: String, enum: ['OPEN', 'RESOLVED'], default: 'OPEN' },
    startedAt: { type: Date, default: Date.now },
    resolvedAt: { type: Date, default: null },
    durationSeconds: { type: Number, default: null },
    reason: { type: String, default: '' },
    acknowledgedAt: { type: Date, default: null },
    acknowledgedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    escalatedAt: { type: Date, default: null },
    lastReminderAt: { type: Date, default: null },
    // Written after the incident is over: what happened, why, and what changes now.
    postmortem: { type: String, default: '', maxlength: 5000 },
    postmortemAt: { type: Date, default: null },
    // What happened to each alert for this incident (sent, failed or skipped, and why).
    deliveries: {
      type: [
        {
          _id: false,
          event: String,
          channel: String,
          ok: Boolean,
          skipped: Boolean,
          message: { type: String, maxlength: 200 },
          at: { type: Date, default: Date.now },
        },
      ],
      default: [],
    },
    notes: [noteSchema],
    updates: [updateSchema],
  },
  { timestamps: true }
);

// Fast lookup of a service's incidents, newest first.
incidentSchema.index({ service: 1, startedAt: -1 });
// Database-level guarantee: only one OPEN incident per service.
incidentSchema.index(
  { service: 1 },
  {
    unique: true,
    partialFilterExpression: { status: 'OPEN' },
    name: 'one_open_incident_per_service',
  }
);

module.exports = mongoose.model('Incident', incidentSchema);

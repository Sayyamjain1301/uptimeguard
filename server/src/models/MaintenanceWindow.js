const mongoose = require('mongoose');

const maintenanceSchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    title: { type: String, required: true, trim: true, minlength: 2, maxlength: 80 },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    // none: one time. daily/weekly: the same slot repeats forever from startsAt.
    repeat: { type: String, enum: ['none', 'daily', 'weekly'], default: 'none' },
    // Empty list means every service of the owner.
    services: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Service' }],
  },
  { timestamps: true }
);

module.exports = mongoose.model('MaintenanceWindow', maintenanceSchema);

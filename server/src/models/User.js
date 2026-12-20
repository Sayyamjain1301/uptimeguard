const crypto = require('crypto');
const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 60 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    // Branding of the public status page.
    statusTitle: { type: String, trim: true, maxlength: 80, default: '' },
    statusDescription: { type: String, trim: true, maxlength: 300, default: '' },
    // Tokens issued before this moment are no longer accepted (set when the password changes).
    passwordChangedAt: { type: Date, default: null },
    // Public status page address: /status/<statusSlug>
    statusSlug: {
      type: String,
      unique: true,
      default: () => crypto.randomBytes(5).toString('hex'),
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('User', userSchema);

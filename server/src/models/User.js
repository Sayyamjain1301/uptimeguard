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
    // Banner at the top of the public page, and its accent colour (#rrggbb or empty).
    statusAnnouncement: { type: String, trim: true, maxlength: 300, default: '' },
    statusAccent: {
      type: String,
      trim: true,
      default: '',
      match: /^(#[0-9a-fA-F]{6})?$/,
    },
    // Two-factor login (TOTP). The secret is never returned by the API or selected by default.
    totpSecret: { type: String, select: false, default: '' },
    totpEnabled: { type: Boolean, default: false },
    totpLastStep: { type: Number, default: 0 },
    // Weekly summary email (needs SMTP).
    weeklyDigest: { type: Boolean, default: false },
    lastDigestAt: { type: Date, default: null },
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

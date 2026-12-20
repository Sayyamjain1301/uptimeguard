const crypto = require('crypto');
const mongoose = require('mongoose');

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, minlength: 2, maxlength: 60 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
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

const crypto = require('crypto');
const mongoose = require('mongoose');

const token = () => crypto.randomBytes(20).toString('hex');

const subscriberSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    email: { type: String, required: true, lowercase: true, trim: true, maxlength: 120 },
    // Double opt-in: nobody gets emails until they click the link sent to their address.
    status: { type: String, enum: ['pending', 'confirmed'], default: 'pending' },
    confirmToken: { type: String, default: token, unique: true },
    unsubscribeToken: { type: String, default: token, unique: true },
  },
  { timestamps: true }
);

subscriberSchema.index({ owner: 1, email: 1 }, { unique: true });

module.exports = mongoose.model('Subscriber', subscriberSchema);

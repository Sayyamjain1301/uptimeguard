const crypto = require('crypto');

// Time-based one-time passwords (RFC 6238) as used by Google Authenticator and friends:
// HMAC-SHA1 over the current 30 second step, truncated to 6 digits.
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const STEP_SECONDS = 30;

const base32Encode = (buffer) => {
  let bits = '';
  for (const byte of buffer) bits += byte.toString(2).padStart(8, '0');
  let out = '';
  for (let i = 0; i < bits.length; i += 5) {
    out += ALPHABET[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)];
  }
  return out;
};

const base32Decode = (text) => {
  let bits = '';
  for (const char of text.replace(/=+$/, '').toUpperCase()) {
    const index = ALPHABET.indexOf(char);
    if (index === -1) throw new Error('Invalid base32 character');
    bits += index.toString(2).padStart(5, '0');
  }
  const bytes = [];
  for (let i = 0; i + 8 <= bits.length; i += 8)
    bytes.push(parseInt(bits.slice(i, i + 8), 2));
  return Buffer.from(bytes);
};

const generateSecret = () => base32Encode(crypto.randomBytes(20));

const stepAt = (time = Date.now()) => Math.floor(time / 1000 / STEP_SECONDS);

const codeForStep = (secret, step) => {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hmac = crypto.createHmac('sha1', base32Decode(secret)).update(counter).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const value = hmac.readUInt32BE(offset) & 0x7fffffff;
  return String(value % 1000000).padStart(6, '0');
};

// Accepts the previous, current and next step so small clock differences do not lock people
// out. Returns the matching step (so the caller can refuse to accept it twice) or null.
const verify = (secret, code, time = Date.now()) => {
  const clean = String(code || '').trim();
  if (!/^\d{6}$/.test(clean)) return null;
  const now = stepAt(time);
  for (const step of [now - 1, now, now + 1]) {
    const expected = Buffer.from(codeForStep(secret, step));
    if (crypto.timingSafeEqual(expected, Buffer.from(clean))) return step;
  }
  return null;
};

const otpauthUrl = (secret, email) =>
  `otpauth://totp/UptimeGuard:${encodeURIComponent(email)}?secret=${secret}&issuer=UptimeGuard`;

module.exports = {
  generateSecret,
  verify,
  codeForStep,
  stepAt,
  otpauthUrl,
  base32Decode,
};

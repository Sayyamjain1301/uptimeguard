const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const ApiError = require('../utils/ApiError');

const SALT_ROUNDS = 10;

const signToken = (userId) =>
  jwt.sign({ sub: String(userId) }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d',
  });

const toPublicUser = (user) => ({
  id: user._id,
  name: user.name,
  email: user.email,
  statusSlug: user.statusSlug,
});

const register = async ({ name, email, password }) => {
  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);
  try {
    const user = await User.create({ name, email, passwordHash });
    return { user: toPublicUser(user), token: signToken(user._id) };
  } catch (err) {
    if (err.code === 11000)
      throw new ApiError(409, 'An account with this email already exists');
    throw err;
  }
};

// Same message for unknown email and wrong password, so attackers cannot find valid emails.
const login = async ({ email, password }) => {
  const user = await User.findOne({ email: email.toLowerCase() }).select('+passwordHash');
  const ok = user && (await bcrypt.compare(password, user.passwordHash));
  if (!ok) throw new ApiError(401, 'Invalid email or password');
  return { user: toPublicUser(user), token: signToken(user._id) };
};

const getUser = async (id) => {
  const user = await User.findById(id);
  if (!user) throw new ApiError(401, 'Account no longer exists');
  return toPublicUser(user);
};

module.exports = { register, login, getUser, signToken };

const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Service = require('../models/Service');
const Check = require('../models/Check');
const Incident = require('../models/Incident');
const MaintenanceWindow = require('../models/MaintenanceWindow');
const totp = require('../utils/totp');
const ApiKey = require('../models/ApiKey');
const Subscriber = require('../models/Subscriber');
const AuditLog = require('../models/AuditLog');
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
  statusTitle: user.statusTitle,
  statusDescription: user.statusDescription,
  statusAnnouncement: user.statusAnnouncement,
  statusAccent: user.statusAccent,
  twoFactorEnabled: user.totpEnabled,
  weeklyDigest: user.weeklyDigest,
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
// With two-factor login on, a correct password alone only answers "code needed".
const login = async ({ email, password, code }) => {
  const user = await User.findOne({ email: email.toLowerCase() }).select(
    '+passwordHash +totpSecret'
  );
  const ok = user && (await bcrypt.compare(password, user.passwordHash));
  if (!ok) throw new ApiError(401, 'Invalid email or password');
  if (user.totpEnabled) {
    if (!code) return { twoFactorRequired: true };
    await consumeCode(user, code);
  }
  return { user: toPublicUser(user), token: signToken(user._id) };
};

// Checks a code and refuses to accept the same 30 second step twice (replay protection).
const consumeCode = async (user, code) => {
  const step = totp.verify(user.totpSecret, code);
  if (step === null || step <= user.totpLastStep) {
    throw new ApiError(401, 'Invalid authentication code');
  }
  user.totpLastStep = step;
  await user.save();
};

const loadWithSecret = async (userId) => {
  const user = await User.findById(userId).select('+passwordHash +totpSecret');
  if (!user) throw new ApiError(401, 'Account no longer exists');
  return user;
};

// Step 1: make a secret. It does nothing until a valid code proves the app is set up.
const startTwoFactor = async (userId) => {
  const user = await loadWithSecret(userId);
  if (user.totpEnabled) throw new ApiError(409, 'Two-factor login is already on');
  user.totpSecret = totp.generateSecret();
  await user.save();
  return {
    secret: user.totpSecret,
    otpauthUrl: totp.otpauthUrl(user.totpSecret, user.email),
  };
};

// Step 2: the first valid code switches it on.
const enableTwoFactor = async (userId, code) => {
  const user = await loadWithSecret(userId);
  if (user.totpEnabled) throw new ApiError(409, 'Two-factor login is already on');
  if (!user.totpSecret) throw new ApiError(400, 'Start the setup first');
  await consumeCode(user, code);
  user.totpEnabled = true;
  await user.save();
  return toPublicUser(user);
};

// Turning it off needs both factors, so a stolen session cannot remove it.
const disableTwoFactor = async (userId, password, code) => {
  const user = await loadWithSecret(userId);
  if (!(await bcrypt.compare(password, user.passwordHash))) {
    throw new ApiError(400, 'Validation failed', [
      { field: 'password', message: 'Wrong password' },
    ]);
  }
  if (!user.totpEnabled) throw new ApiError(409, 'Two-factor login is not on');
  await consumeCode(user, code);
  user.totpEnabled = false;
  user.totpSecret = '';
  user.totpLastStep = 0;
  await user.save();
  return toPublicUser(user);
};

const getUser = async (id) => {
  const user = await User.findById(id);
  if (!user) throw new ApiError(401, 'Account no longer exists');
  return toPublicUser(user);
};

const updateProfile = async (
  userId,
  {
    name,
    statusTitle,
    statusDescription,
    statusAnnouncement,
    statusAccent,
    statusSlug,
    weeklyDigest,
  }
) => {
  const user = await User.findById(userId);
  if (!user) throw new ApiError(401, 'Account no longer exists');
  if (name !== undefined) user.name = name;
  if (statusTitle !== undefined) user.statusTitle = statusTitle;
  if (statusDescription !== undefined) user.statusDescription = statusDescription;
  if (statusAnnouncement !== undefined) user.statusAnnouncement = statusAnnouncement;
  if (statusAccent !== undefined) user.statusAccent = statusAccent;
  if (weeklyDigest !== undefined) user.weeklyDigest = weeklyDigest;
  if (statusSlug !== undefined) user.statusSlug = statusSlug;
  try {
    await user.save();
  } catch (err) {
    if (err.code === 11000) {
      throw new ApiError(400, 'Validation failed', [
        { field: 'statusSlug', message: 'This address is already taken' },
      ]);
    }
    throw err;
  }
  return toPublicUser(user);
};

const checkPassword = async (userId, password) => {
  const user = await User.findById(userId).select('+passwordHash');
  if (!user) throw new ApiError(401, 'Account no longer exists');
  if (!(await bcrypt.compare(password, user.passwordHash))) {
    throw new ApiError(400, 'Validation failed', [
      { field: 'password', message: 'Wrong password' },
    ]);
  }
  return user;
};

// Old tokens stop working (see requireJwt); the caller gets a fresh one.
const changePassword = async (userId, { currentPassword, newPassword }) => {
  const user = await checkPassword(userId, currentPassword);
  user.passwordHash = await bcrypt.hash(newPassword, SALT_ROUNDS);
  user.passwordChangedAt = new Date();
  await user.save();
  return { user: toPublicUser(user), token: signToken(user._id) };
};

// Permanently removes the account and everything that belongs to it.
const deleteAccount = async (userId, password) => {
  const user = await checkPassword(userId, password);
  const serviceIds = await Service.find({ owner: user._id }).distinct('_id');
  await Promise.all([
    Check.deleteMany({ service: { $in: serviceIds } }),
    Incident.deleteMany({ service: { $in: serviceIds } }),
    Service.deleteMany({ owner: user._id }),
    MaintenanceWindow.deleteMany({ owner: user._id }),
    ApiKey.deleteMany({ owner: user._id }),
    Subscriber.deleteMany({ owner: user._id }),
    AuditLog.deleteMany({ owner: user._id }),
  ]);
  await user.deleteOne();
};

module.exports = {
  register,
  login,
  getUser,
  signToken,
  updateProfile,
  startTwoFactor,
  enableTwoFactor,
  disableTwoFactor,
  changePassword,
  deleteAccount,
};

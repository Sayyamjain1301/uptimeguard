const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const Service = require('../models/Service');
const Check = require('../models/Check');
const Incident = require('../models/Incident');
const MaintenanceWindow = require('../models/MaintenanceWindow');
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

const updateProfile = async (
  userId,
  { name, statusTitle, statusDescription, statusAnnouncement, statusAccent }
) => {
  const user = await User.findById(userId);
  if (!user) throw new ApiError(401, 'Account no longer exists');
  if (name !== undefined) user.name = name;
  if (statusTitle !== undefined) user.statusTitle = statusTitle;
  if (statusDescription !== undefined) user.statusDescription = statusDescription;
  if (statusAnnouncement !== undefined) user.statusAnnouncement = statusAnnouncement;
  if (statusAccent !== undefined) user.statusAccent = statusAccent;
  await user.save();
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
  changePassword,
  deleteAccount,
};

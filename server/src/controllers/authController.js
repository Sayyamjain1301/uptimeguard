const digestService = require('../services/digestService');
const dataExportService = require('../services/dataExportService');
const asyncHandler = require('../utils/asyncHandler');
const authService = require('../services/authService');
const auditService = require('../services/auditService');

const register = asyncHandler(async (req, res) => {
  res.status(201).json({ success: true, data: await authService.register(req.body) });
});

const login = asyncHandler(async (req, res) => {
  const result = await authService.login(req.body);
  if (!result.twoFactorRequired) {
    auditService.record(result.user.id, 'auth.login', result.user.email, req.ip);
  }
  res.json({ success: true, data: result });
});

const me = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await authService.getUser(req.userId) });
});

const startTwoFactor = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await authService.startTwoFactor(req.userId) });
});

const enableTwoFactor = asyncHandler(async (req, res) => {
  const user = await authService.enableTwoFactor(req.userId, req.body.code);
  auditService.record(req.userId, 'twofactor.enabled', '', req.ip);
  res.json({ success: true, data: user });
});

const disableTwoFactor = asyncHandler(async (req, res) => {
  const user = await authService.disableTwoFactor(
    req.userId,
    req.body.password,
    req.body.code
  );
  auditService.record(req.userId, 'twofactor.disabled', '', req.ip);
  res.json({ success: true, data: user });
});

const sendDigest = asyncHandler(async (req, res) => {
  const sent = await digestService.sendNow(req.userId);
  res.json({ success: true, data: sent });
});

const exportMe = asyncHandler(async (req, res) => {
  const data = await dataExportService.exportAll(req.userId);
  res.setHeader('Content-Disposition', 'attachment; filename="uptimeguard-my-data.json"');
  res.json({ success: true, data });
});

const updateMe = asyncHandler(async (req, res) => {
  const user = await authService.updateProfile(req.userId, req.body);
  auditService.record(req.userId, 'profile.updated', user.name, req.ip);
  res.json({ success: true, data: user });
});

const changePassword = asyncHandler(async (req, res) => {
  const result = await authService.changePassword(req.userId, req.body);
  auditService.record(req.userId, 'password.changed', '', req.ip);
  res.json({ success: true, data: result });
});

const deleteMe = asyncHandler(async (req, res) => {
  await authService.deleteAccount(req.userId, req.body.password);
  res.json({ success: true, data: { deleted: true } });
});

module.exports = {
  startTwoFactor,
  enableTwoFactor,
  disableTwoFactor,
  sendDigest,
  exportMe,
  register,
  login,
  me,
  updateMe,
  changePassword,
  deleteMe,
};

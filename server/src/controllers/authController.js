const asyncHandler = require('../utils/asyncHandler');
const authService = require('../services/authService');

const register = asyncHandler(async (req, res) => {
  res.status(201).json({ success: true, data: await authService.register(req.body) });
});

const login = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await authService.login(req.body) });
});

const me = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await authService.getUser(req.userId) });
});

module.exports = { register, login, me };

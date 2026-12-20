const asyncHandler = require('../utils/asyncHandler');
const statsService = require('../services/statsService');

const getSummary = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await statsService.getSummary(req.userId) });
});

module.exports = { getSummary };

const asyncHandler = require('../utils/asyncHandler');
const statsService = require('../services/statsService');

const getSummary = asyncHandler(async (_req, res) => {
  res.json({ success: true, data: await statsService.getSummary() });
});

module.exports = { getSummary };

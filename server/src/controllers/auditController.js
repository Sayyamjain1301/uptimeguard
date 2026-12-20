const asyncHandler = require('../utils/asyncHandler');
const auditService = require('../services/auditService');

const list = asyncHandler(async (req, res) => {
  const { entries, meta } = await auditService.list(req.userId, req.query);
  res.json({ success: true, data: entries, meta });
});

module.exports = { list };

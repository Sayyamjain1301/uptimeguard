const asyncHandler = require('../utils/asyncHandler');
const maintenanceService = require('../services/maintenanceService');

const list = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await maintenanceService.list(req.userId) });
});

const create = asyncHandler(async (req, res) => {
  const window = await maintenanceService.create(req.userId, req.body);
  res.status(201).json({ success: true, data: window });
});

const remove = asyncHandler(async (req, res) => {
  await maintenanceService.remove(req.params.id, req.userId);
  res.json({ success: true, data: { id: req.params.id } });
});

module.exports = { list, create, remove };

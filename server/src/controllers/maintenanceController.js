const asyncHandler = require('../utils/asyncHandler');
const maintenanceService = require('../services/maintenanceService');
const auditService = require('../services/auditService');

const list = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await maintenanceService.list(req.userId) });
});

const create = asyncHandler(async (req, res) => {
  const window = await maintenanceService.create(req.userId, req.body);
  auditService.record(req.userId, 'maintenance.created', window.title, req.ip);
  res.status(201).json({ success: true, data: window });
});

const remove = asyncHandler(async (req, res) => {
  await maintenanceService.remove(req.params.id, req.userId);
  auditService.record(req.userId, 'maintenance.deleted', req.params.id, req.ip);
  res.json({ success: true, data: { id: req.params.id } });
});

module.exports = { list, create, remove };

const asyncHandler = require('../utils/asyncHandler');
const apiKeyService = require('../services/apiKeyService');
const auditService = require('../services/auditService');

const list = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await apiKeyService.list(req.userId) });
});

const create = asyncHandler(async (req, res) => {
  const created = await apiKeyService.create(req.userId, req.body.name, req.body.scope);
  auditService.record(req.userId, 'apikey.created', created.name, req.ip);
  res.status(201).json({ success: true, data: created });
});

const remove = asyncHandler(async (req, res) => {
  await apiKeyService.remove(req.params.id, req.userId);
  auditService.record(req.userId, 'apikey.deleted', req.params.id, req.ip);
  res.json({ success: true, data: { id: req.params.id } });
});

module.exports = { list, create, remove };

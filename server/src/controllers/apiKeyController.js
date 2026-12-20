const asyncHandler = require('../utils/asyncHandler');
const apiKeyService = require('../services/apiKeyService');

const list = asyncHandler(async (req, res) => {
  res.json({ success: true, data: await apiKeyService.list(req.userId) });
});

const create = asyncHandler(async (req, res) => {
  res
    .status(201)
    .json({ success: true, data: await apiKeyService.create(req.userId, req.body.name) });
});

const remove = asyncHandler(async (req, res) => {
  await apiKeyService.remove(req.params.id, req.userId);
  res.json({ success: true, data: { id: req.params.id } });
});

module.exports = { list, create, remove };

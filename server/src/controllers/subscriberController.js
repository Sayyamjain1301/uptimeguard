const asyncHandler = require('../utils/asyncHandler');
const subscriberService = require('../services/subscriberService');
const auditService = require('../services/auditService');

const list = asyncHandler(async (req, res) => {
  const subscribers = await subscriberService.listForOwner(req.userId);
  res.json({
    success: true,
    data: subscribers.map((s) => ({
      id: s._id,
      email: s.email,
      status: s.status,
      createdAt: s.createdAt,
    })),
  });
});

const remove = asyncHandler(async (req, res) => {
  await subscriberService.removeById(req.params.id, req.userId);
  auditService.record(req.userId, 'subscriber.removed', req.params.id, req.ip);
  res.json({ success: true, data: { id: req.params.id } });
});

module.exports = { list, remove };

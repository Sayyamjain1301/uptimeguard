const asyncHandler = require('../utils/asyncHandler');
const checkService = require('../services/checkService');
const statsService = require('../services/statsService');
const { findServiceOrFail } = require('./serviceController');
const { parsePagination, buildMeta } = require('../utils/pagination');

const runCheck = asyncHandler(async (req, res) => {
  const service = await findServiceOrFail(req.params.id, req.userId);
  const result = await checkService.performCheck(service);
  res.status(201).json({ success: true, data: result });
});

const listChecks = asyncHandler(async (req, res) => {
  const service = await findServiceOrFail(req.params.id, req.userId);
  const paging = parsePagination(req.query, 50);
  const { checks, total } = await checkService.listChecks(service._id, {
    limit: paging.limit,
    page: paging.page,
    status: req.query.status,
  });
  res.json({ success: true, data: checks, meta: buildMeta(paging, total) });
});

const getUptime = asyncHandler(async (req, res) => {
  const service = await findServiceOrFail(req.params.id, req.userId);
  const hours = Number(req.query.hours) || 24;
  const data = await statsService.getUptime(service._id, hours);
  res.json({ success: true, data });
});

const getUptimeHistory = asyncHandler(async (req, res) => {
  const service = await findServiceOrFail(req.params.id, req.userId);
  const days = Number(req.query.days) || 30;
  const data = await statsService.getDailyUptime(service._id, days);
  res.json({ success: true, data });
});

module.exports = { runCheck, listChecks, getUptime, getUptimeHistory };

const Service = require('../models/Service');
const Check = require('../models/Check');
const Incident = require('../models/Incident');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const crypto = require('crypto');
const { validateTarget } = require('../utils/targets');
const maintenanceService = require('../services/maintenanceService');
const notificationService = require('../services/notificationService');
const auditService = require('../services/auditService');
const { parsePagination, buildMeta } = require('../utils/pagination');

const ALLOWED_FIELDS = [
  'name',
  'url',
  'method',
  'requestHeaders',
  'requestBody',
  'keyword',
  'keywordMode',
  'slowThresholdMs',
  'tags',
  'intervalMinutes',
  'expectedStatus',
  'timeoutSeconds',
  'isActive',
  'failureThreshold',
  'alertWebhookUrl',
  'alertWebhookType',
  'webhookSecret',
  'escalationMinutes',
  'escalationWebhookUrl',
  'escalationEmail',
  'reminderMinutes',
  'slaTargetPercent',
  'alertEmail',
  'isPublic',
];

// Copy only the fields a client is allowed to set (blocks e.g. currentStatus or owner).
const pickAllowed = (body) =>
  Object.fromEntries(
    ALLOWED_FIELDS.filter((key) => body[key] !== undefined).map((key) => [key, body[key]])
  );

const fieldError = (field, message) =>
  new ApiError(400, 'Validation failed', [{ field, message }]);

// Rules that depend on several fields at once.
const assertConsistent = (type, data) => {
  const targetError = validateTarget(type, data.url);
  if (targetError) throw fieldError('url', targetError);
  if (data.escalationMinutes > 0 && !data.escalationWebhookUrl && !data.escalationEmail) {
    throw fieldError('escalationMinutes', 'Add an escalation webhook or email first');
  }
  if (data.keywordMode && !data.keyword)
    throw fieldError('keyword', 'Enter the keyword to look for');
  if (data.keywordMode && data.method === 'HEAD') {
    throw fieldError('keywordMode', 'Keyword checks need the GET or POST method');
  }
};

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Only finds services owned by this user. Other users' ids look like "not found".
const findServiceOrFail = async (id, ownerId) => {
  const service = await Service.findOne({ _id: id, owner: ownerId });
  if (!service) throw new ApiError(404, 'Service not found');
  return service;
};

// Adds `underMaintenance` to each service so the UI can show a badge.
const markMaintenance = async (services, ownerId) => {
  const windows = await maintenanceService.activeWindows(ownerId);
  return services.map((service) => ({
    ...service.toJSON(),
    underMaintenance: windows.some((window) =>
      maintenanceService.appliesTo(window, service._id)
    ),
  }));
};

const listServices = asyncHandler(async (req, res) => {
  const filter = { owner: req.userId };
  if (req.query.status) filter.currentStatus = req.query.status;
  if (req.query.search) filter.name = new RegExp(escapeRegex(req.query.search), 'i');
  if (req.query.tag) filter.tags = req.query.tag.toLowerCase();
  const paging = parsePagination(req.query);
  const [services, total] = await Promise.all([
    Service.find(filter).sort({ createdAt: -1 }).skip(paging.skip).limit(paging.limit),
    Service.countDocuments(filter),
  ]);
  const data = await markMaintenance(services, req.userId);
  res.json({ success: true, data, meta: buildMeta(paging, total) });
});

const createService = asyncHandler(async (req, res) => {
  const type = req.body.type || 'http';
  const data = pickAllowed(req.body);
  assertConsistent(type, data);
  if (type === 'heartbeat') {
    // The URL of a heartbeat service is made up by us; the real address is /api/heartbeat/<token>.
    data.heartbeatToken = crypto.randomBytes(16).toString('hex');
    data.url = `heartbeat://${data.heartbeatToken}`;
  }
  data.webhookSecretSet = Boolean(data.webhookSecret);
  const service = await Service.create({ ...data, type, owner: req.userId });
  auditService.record(req.userId, 'service.created', service.name, req.ip);
  res.status(201).json({ success: true, data: service });
});

const testAlert = asyncHandler(async (req, res) => {
  const service = await findServiceOrFail(req.params.id, req.userId);
  const results = await notificationService.sendTest(service);
  res.json({ success: true, data: results });
});

const listTags = asyncHandler(async (req, res) => {
  const tags = await Service.find({ owner: req.userId }).distinct('tags');
  res.json({ success: true, data: tags.sort() });
});

const getService = asyncHandler(async (req, res) => {
  const service = await findServiceOrFail(req.params.id, req.userId);
  const [data] = await markMaintenance([service], req.userId);
  res.json({ success: true, data });
});

const updateService = asyncHandler(async (req, res) => {
  const service = await findServiceOrFail(req.params.id, req.userId);
  const data = pickAllowed(req.body);
  if (service.type === 'heartbeat') delete data.url; // its address cannot change
  assertConsistent(service.type, { ...service.toObject(), ...data });
  if (data.webhookSecret !== undefined) data.webhookSecretSet = data.webhookSecret !== '';
  service.set(data);
  await service.save();
  auditService.record(req.userId, 'service.updated', service.name, req.ip);
  res.json({ success: true, data: service });
});

const deleteService = asyncHandler(async (req, res) => {
  const service = await findServiceOrFail(req.params.id, req.userId);
  await Promise.all([
    Check.deleteMany({ service: service._id }),
    Incident.deleteMany({ service: service._id }),
  ]);
  await service.deleteOne();
  auditService.record(req.userId, 'service.deleted', service.name, req.ip);
  res.json({ success: true, data: { id: service._id } });
});

module.exports = {
  listServices,
  createService,
  listTags,
  testAlert,
  getService,
  updateService,
  deleteService,
  findServiceOrFail,
};

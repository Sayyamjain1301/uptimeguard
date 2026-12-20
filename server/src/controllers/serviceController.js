const Service = require('../models/Service');
const Check = require('../models/Check');
const Incident = require('../models/Incident');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const crypto = require('crypto');
const { validationResult } = require('express-validator');
const validators = require('../routes/validators/serviceValidators');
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
  'runbookUrl',
  'group',
  'quietHoursStart',
  'quietHoursEnd',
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
  if ((data.quietHoursStart == null) !== (data.quietHoursEnd == null)) {
    throw fieldError('quietHoursStart', 'Set both the start and the end of quiet hours');
  }
  if (data.keywordMode && !data.keyword)
    throw fieldError('keyword', 'Enter the keyword to look for');
  if (data.keywordMode && data.method === 'HEAD') {
    throw fieldError('keywordMode', 'Keyword checks need the GET or POST method');
  }
};

// Status sorts alphabetically on purpose: DOWN, then UNKNOWN, then UP puts problems first.
const SORTS = {
  newest: { createdAt: -1 },
  oldest: { createdAt: 1 },
  name: { name: 1 },
  status: { currentStatus: 1, name: 1 },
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
    Service.find(filter)
      .sort(SORTS[req.query.sort] || SORTS.newest)
      .skip(paging.skip)
      .limit(paging.limit),
    Service.countDocuments(filter),
  ]);
  const data = await markMaintenance(services, req.userId);
  res.json({ success: true, data, meta: buildMeta(paging, total) });
});

// Shared by "add service" and "import": checks the cross-field rules and saves the service.
const createForOwner = async (ownerId, body) => {
  const type = body.type || 'http';
  const data = pickAllowed(body);
  assertConsistent(type, data);
  if (type === 'heartbeat') {
    // The URL of a heartbeat service is made up by us; the real address is /api/heartbeat/<token>.
    data.heartbeatToken = crypto.randomBytes(16).toString('hex');
    data.url = `heartbeat://${data.heartbeatToken}`;
  }
  data.webhookSecretSet = Boolean(data.webhookSecret);
  return Service.create({ ...data, type, owner: ownerId });
};

const createService = asyncHandler(async (req, res) => {
  const service = await createForOwner(req.userId, req.body);
  auditService.record(req.userId, 'service.created', service.name, req.ip);
  res.status(201).json({ success: true, data: service });
});

// Pause, resume or delete several services in one request. Ids owned by someone else are
// simply not matched, so they can never be touched.
const bulkAction = asyncHandler(async (req, res) => {
  const { action, ids, tag } = req.body;
  const owned = await Service.find({ _id: { $in: ids }, owner: req.userId }).select(
    '_id'
  );
  const ownedIds = owned.map((s) => s._id);
  let affected = ownedIds.length;
  if (action === 'delete') {
    await Promise.all([
      Check.deleteMany({ service: { $in: ownedIds } }),
      Incident.deleteMany({ service: { $in: ownedIds } }),
    ]);
    await Service.deleteMany({ _id: { $in: ownedIds }, owner: req.userId });
  } else if (action === 'tag') {
    // A service holds at most 5 tags: those that are full or already tagged are left alone.
    const res2 = await Service.updateMany(
      {
        _id: { $in: ownedIds },
        owner: req.userId,
        tags: { $ne: tag },
        'tags.4': { $exists: false },
      },
      { $addToSet: { tags: tag } }
    );
    affected = res2.modifiedCount;
  } else if (action === 'untag') {
    const res2 = await Service.updateMany(
      { _id: { $in: ownedIds }, owner: req.userId, tags: tag },
      { $pull: { tags: tag } }
    );
    affected = res2.modifiedCount;
  } else {
    await Service.updateMany(
      { _id: { $in: ownedIds }, owner: req.userId },
      { isActive: action === 'resume' }
    );
  }
  auditService.record(
    req.userId,
    `service.bulk_${action}`,
    `${affected} services`,
    req.ip
  );
  res.json({ success: true, data: { action, affected } });
});

// Settings only: no ids, status, history or signing secrets, so the file is safe to share.
const EXPORT_FIELDS = ALLOWED_FIELDS.filter((f) => f !== 'webhookSecret');

const exportServices = asyncHandler(async (req, res) => {
  const services = await Service.find({ owner: req.userId }).sort({ name: 1 });
  const items = services.map((service) => {
    const item = { type: service.type };
    EXPORT_FIELDS.forEach((field) => {
      if (field === 'url' && service.type === 'heartbeat') return;
      item[field] = service[field];
    });
    return item;
  });
  res.setHeader(
    'Content-Disposition',
    'attachment; filename="uptimeguard-services.json"'
  );
  res.json({
    success: true,
    data: { version: 1, exportedAt: new Date(), services: items },
  });
});

// Creates every valid service in the file and reports the rest, so one bad row does not lose the batch.
const importServices = asyncHandler(async (req, res) => {
  const created = [];
  const skipped = [];
  for (const [index, item] of req.body.services.entries()) {
    const label = (item && item.name) || `Row ${index + 1}`;
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      skipped.push({ name: label, reason: 'Not a service object' });
      continue;
    }
    // Run the same validators as "add service" against this single item.
    const fake = { body: item };
    for (const chain of validators.createService) await chain.run(fake);
    const problems = validationResult(fake);
    if (!problems.isEmpty()) {
      skipped.push({ name: label, reason: problems.array()[0].msg });
      continue;
    }
    // Heartbeat monitors get a made-up address, so the unique URL rule cannot catch a repeat.
    if (
      fake.body.type === 'heartbeat' &&
      (await Service.exists({
        owner: req.userId,
        type: 'heartbeat',
        name: fake.body.name,
      }))
    ) {
      skipped.push({ name: label, reason: 'Already exists' });
      continue;
    }
    try {
      const service = await createForOwner(req.userId, fake.body);
      created.push(service.name);
    } catch (err) {
      if (err.code === 11000) skipped.push({ name: label, reason: 'Already exists' });
      else if (err instanceof ApiError || err.name === 'ValidationError')
        skipped.push({ name: label, reason: err.errors?.[0]?.message || err.message });
      else throw err;
    }
  }
  auditService.record(
    req.userId,
    'service.imported',
    `${created.length} services`,
    req.ip
  );
  res.status(created.length ? 201 : 200).json({
    success: true,
    data: { created: created.length, skipped },
  });
});

const testAlert = asyncHandler(async (req, res) => {
  const service = await findServiceOrFail(req.params.id, req.userId);
  const results = await notificationService.sendTest(service);
  res.json({ success: true, data: results });
});

// Pause alerts for N minutes (0 clears). Checks and incidents keep working.
const snooze = asyncHandler(async (req, res) => {
  const service = await findServiceOrFail(req.params.id, req.userId);
  const { minutes } = req.body;
  service.alertsMutedUntil = minutes ? new Date(Date.now() + minutes * 60 * 1000) : null;
  await service.save();
  auditService.record(
    req.userId,
    minutes ? 'service.snoozed' : 'service.unsnoozed',
    service.name,
    req.ip
  );
  res.json({ success: true, data: service });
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
  bulkAction,
  exportServices,
  importServices,
  listTags,
  snooze,
  testAlert,
  getService,
  updateService,
  deleteService,
  findServiceOrFail,
};

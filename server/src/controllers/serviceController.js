const Service = require('../models/Service');
const Check = require('../models/Check');
const Incident = require('../models/Incident');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { parsePagination, buildMeta } = require('../utils/pagination');

const ALLOWED_FIELDS = [
  'name',
  'url',
  'intervalMinutes',
  'expectedStatus',
  'timeoutSeconds',
  'isActive',
  'failureThreshold',
  'alertWebhookUrl',
  'alertEmail',
  'isPublic',
];

// Copy only the fields a client is allowed to set (blocks e.g. currentStatus or owner).
const pickAllowed = (body) =>
  Object.fromEntries(
    ALLOWED_FIELDS.filter((key) => body[key] !== undefined).map((key) => [key, body[key]])
  );

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Only finds services owned by this user. Other users' ids look like "not found".
const findServiceOrFail = async (id, ownerId) => {
  const service = await Service.findOne({ _id: id, owner: ownerId });
  if (!service) throw new ApiError(404, 'Service not found');
  return service;
};

const listServices = asyncHandler(async (req, res) => {
  const filter = { owner: req.userId };
  if (req.query.status) filter.currentStatus = req.query.status;
  if (req.query.search) filter.name = new RegExp(escapeRegex(req.query.search), 'i');
  const paging = parsePagination(req.query);
  const [services, total] = await Promise.all([
    Service.find(filter).sort({ createdAt: -1 }).skip(paging.skip).limit(paging.limit),
    Service.countDocuments(filter),
  ]);
  res.json({ success: true, data: services, meta: buildMeta(paging, total) });
});

const createService = asyncHandler(async (req, res) => {
  const service = await Service.create({ ...pickAllowed(req.body), owner: req.userId });
  res.status(201).json({ success: true, data: service });
});

const getService = asyncHandler(async (req, res) => {
  const service = await findServiceOrFail(req.params.id, req.userId);
  res.json({ success: true, data: service });
});

const updateService = asyncHandler(async (req, res) => {
  const service = await findServiceOrFail(req.params.id, req.userId);
  service.set(pickAllowed(req.body));
  await service.save();
  res.json({ success: true, data: service });
});

const deleteService = asyncHandler(async (req, res) => {
  const service = await findServiceOrFail(req.params.id, req.userId);
  await Promise.all([
    Check.deleteMany({ service: service._id }),
    Incident.deleteMany({ service: service._id }),
  ]);
  await service.deleteOne();
  res.json({ success: true, data: { id: service._id } });
});

module.exports = {
  listServices,
  createService,
  getService,
  updateService,
  deleteService,
  findServiceOrFail,
};

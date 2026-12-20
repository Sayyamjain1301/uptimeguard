const Service = require('../models/Service');
const Check = require('../models/Check');
const Incident = require('../models/Incident');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

const ALLOWED_FIELDS = [
  'name',
  'url',
  'intervalMinutes',
  'expectedStatus',
  'timeoutSeconds',
  'isActive',
];

// Copy only the fields a client is allowed to set (blocks e.g. currentStatus).
const pickAllowed = (body) =>
  Object.fromEntries(
    ALLOWED_FIELDS.filter((key) => body[key] !== undefined).map((key) => [key, body[key]])
  );

const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const findServiceOrFail = async (id) => {
  const service = await Service.findById(id);
  if (!service) throw new ApiError(404, 'Service not found');
  return service;
};

const listServices = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.status) filter.currentStatus = req.query.status;
  if (req.query.search) filter.name = new RegExp(escapeRegex(req.query.search), 'i');
  const services = await Service.find(filter).sort({ createdAt: -1 });
  res.json({ success: true, data: services });
});

const createService = asyncHandler(async (req, res) => {
  const service = await Service.create(pickAllowed(req.body));
  res.status(201).json({ success: true, data: service });
});

const getService = asyncHandler(async (req, res) => {
  const service = await findServiceOrFail(req.params.id);
  res.json({ success: true, data: service });
});

const updateService = asyncHandler(async (req, res) => {
  const service = await findServiceOrFail(req.params.id);
  service.set(pickAllowed(req.body));
  await service.save();
  res.json({ success: true, data: service });
});

const deleteService = asyncHandler(async (req, res) => {
  const service = await findServiceOrFail(req.params.id);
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

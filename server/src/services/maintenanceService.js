const MaintenanceWindow = require('../models/MaintenanceWindow');
const Service = require('../models/Service');
const ApiError = require('../utils/ApiError');

const appliesTo = (window, serviceId) =>
  window.services.length === 0 ||
  window.services.some((id) => String(id) === String(serviceId));

const activeWindows = (ownerId, now = new Date()) =>
  MaintenanceWindow.find({
    owner: ownerId,
    startsAt: { $lte: now },
    endsAt: { $gte: now },
  });

// Checks, incidents and alerts are paused for a service while a window covers it.
const isUnderMaintenance = async (service, now = new Date()) => {
  const windows = await activeWindows(service.owner, now);
  return windows.some((window) => appliesTo(window, service._id));
};

const list = (ownerId) =>
  MaintenanceWindow.find({ owner: ownerId }).sort({ startsAt: -1 }).limit(100);

const create = async (ownerId, { title, startsAt, endsAt, services = [] }) => {
  if (services.length > 0) {
    const owned = await Service.countDocuments({
      owner: ownerId,
      _id: { $in: services },
    });
    if (owned !== new Set(services.map(String)).size) {
      throw new ApiError(400, 'Validation failed', [
        { field: 'services', message: 'One or more services were not found' },
      ]);
    }
  }
  return MaintenanceWindow.create({ owner: ownerId, title, startsAt, endsAt, services });
};

const remove = async (id, ownerId) => {
  const window = await MaintenanceWindow.findOneAndDelete({ _id: id, owner: ownerId });
  if (!window) throw new ApiError(404, 'Maintenance window not found');
};

module.exports = { activeWindows, appliesTo, isUnderMaintenance, list, create, remove };

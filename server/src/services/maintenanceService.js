const MaintenanceWindow = require('../models/MaintenanceWindow');
const Service = require('../models/Service');
const ApiError = require('../utils/ApiError');

const appliesTo = (window, serviceId) =>
  window.services.length === 0 ||
  window.services.some((id) => String(id) === String(serviceId));

const DAY_MS = 24 * 60 * 60 * 1000;
const PERIOD_MS = { daily: DAY_MS, weekly: 7 * DAY_MS };

// The occurrence of a window that is running now, or else the next one to start.
// One-time windows have exactly one occurrence. Repeating ones repeat from startsAt, in UTC.
const occurrence = (window, now = new Date()) => {
  const start = window.startsAt.getTime();
  const end = window.endsAt.getTime();
  const period = PERIOD_MS[window.repeat];
  const t = now.getTime();
  if (!period || t < start) return { start: new Date(start), end: new Date(end) };
  let k = Math.floor((t - start) / period);
  if (end + k * period < t) k += 1; // this slot is over, take the next one
  return { start: new Date(start + k * period), end: new Date(end + k * period) };
};

const isActiveAt = (window, now = new Date()) => {
  const { start, end } = occurrence(window, now);
  return start <= now && end >= now;
};

// One-time windows that are over are skipped by the query; repeating ones never expire.
const activeWindows = async (ownerId, now = new Date()) => {
  const windows = await MaintenanceWindow.find({
    owner: ownerId,
    startsAt: { $lte: now },
    $or: [{ endsAt: { $gte: now } }, { repeat: { $ne: 'none' } }],
  });
  return windows.filter((window) => isActiveAt(window, now));
};

// Checks, incidents and alerts are paused for a service while a window covers it.
const isUnderMaintenance = async (service, now = new Date()) => {
  const windows = await activeWindows(service.owner, now);
  return windows.some((window) => appliesTo(window, service._id));
};

const list = (ownerId) =>
  MaintenanceWindow.find({ owner: ownerId }).sort({ startsAt: -1 }).limit(100);

const create = async (
  ownerId,
  { title, startsAt, endsAt, services = [], repeat = 'none' }
) => {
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
  return MaintenanceWindow.create({
    owner: ownerId,
    title,
    startsAt,
    endsAt,
    services,
    repeat,
  });
};

const remove = async (id, ownerId) => {
  const window = await MaintenanceWindow.findOneAndDelete({ _id: id, owner: ownerId });
  if (!window) throw new ApiError(404, 'Maintenance window not found');
};

module.exports = {
  occurrence,
  isActiveAt,
  activeWindows,
  appliesTo,
  isUnderMaintenance,
  list,
  create,
  remove,
};

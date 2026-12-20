const Check = require('../models/Check');
const Service = require('../models/Service');
const Incident = require('../models/Incident');

const round2 = (n) => Math.round(n * 100) / 100;

// Uptime = UP checks / all checks in the window. With no checks it is null ("unknown"),
// because reporting 100% for a service that was never checked would be misleading.
const getUptime = async (serviceId, hours) => {
  const since = new Date(Date.now() - hours * 60 * 60 * 1000);
  const [stats] = await Check.aggregate([
    { $match: { service: serviceId, checkedAt: { $gte: since } } },
    {
      $group: {
        _id: null,
        total: { $sum: 1 },
        up: { $sum: { $cond: [{ $eq: ['$status', 'UP'] }, 1, 0] } },
        avgResponse: { $avg: '$responseTimeMs' },
      },
    },
  ]);
  if (!stats) {
    return {
      hours,
      totalChecks: 0,
      upChecks: 0,
      uptimePercent: null,
      avgResponseTimeMs: null,
    };
  }
  return {
    hours,
    totalChecks: stats.total,
    upChecks: stats.up,
    uptimePercent: round2((stats.up / stats.total) * 100),
    avgResponseTimeMs: stats.avgResponse === null ? null : Math.round(stats.avgResponse),
  };
};

// One entry per UTC day for the last `days` days (oldest first). Days with no checks have
// uptimePercent null, so the UI can show them as "no data" instead of 100% or 0%.
const getDailyUptime = async (serviceId, days) => {
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  start.setUTCDate(start.getUTCDate() - (days - 1));

  const rows = await Check.aggregate([
    { $match: { service: serviceId, checkedAt: { $gte: start } } },
    {
      $group: {
        _id: {
          $dateToString: { format: '%Y-%m-%d', date: '$checkedAt', timezone: 'UTC' },
        },
        total: { $sum: 1 },
        up: { $sum: { $cond: [{ $eq: ['$status', 'UP'] }, 1, 0] } },
      },
    },
  ]);
  const byDate = new Map(rows.map((row) => [row._id, row]));

  return Array.from({ length: days }, (_, index) => {
    const day = new Date(start);
    day.setUTCDate(start.getUTCDate() + index);
    const date = day.toISOString().slice(0, 10);
    const row = byDate.get(date);
    return {
      date,
      total: row ? row.total : 0,
      up: row ? row.up : 0,
      uptimePercent: row ? round2((row.up / row.total) * 100) : null,
    };
  });
};

const getSummary = async (ownerId) => {
  const ids = await Service.find({ owner: ownerId }).distinct('_id');
  const [total, up, down, unknown, openIncidents] = await Promise.all([
    Service.countDocuments({ owner: ownerId }),
    Service.countDocuments({ owner: ownerId, currentStatus: 'UP' }),
    Service.countDocuments({ owner: ownerId, currentStatus: 'DOWN' }),
    Service.countDocuments({ owner: ownerId, currentStatus: 'UNKNOWN' }),
    Incident.countDocuments({ service: { $in: ids }, status: 'OPEN' }),
  ]);
  return { totalServices: total, up, down, unknown, openIncidents };
};

module.exports = { getUptime, getDailyUptime, getSummary };

const Check = require('../models/Check');
const Service = require('../models/Service');
const Incident = require('../models/Incident');

const round2 = (n) => Math.round(n * 100) / 100;

// Nearest-rank percentile of a sorted list: p95 means "95% of checks were this fast or faster".
const percentile = (sorted, p) =>
  sorted.length ? sorted[Math.max(0, Math.ceil((p / 100) * sorted.length) - 1)] : null;

// Uptime = UP checks / all checks in the window. With no checks it is null ("unknown"),
// because reporting 100% for a service that was never checked would be misleading.
const getUptime = async (serviceId, hours) => {
  const since = new Date(Date.now() - hours * 60 * 60 * 1000);
  const [[stats], times] = await Promise.all([
    Check.aggregate([
      { $match: { service: serviceId, checkedAt: { $gte: since } } },
      {
        $group: {
          _id: null,
          total: { $sum: 1 },
          up: { $sum: { $cond: [{ $eq: ['$status', 'UP'] }, 1, 0] } },
          avgResponse: { $avg: '$responseTimeMs' },
        },
      },
    ]),
    Check.find({
      service: serviceId,
      checkedAt: { $gte: since },
      responseTimeMs: { $ne: null },
    })
      .select('responseTimeMs')
      .limit(20000)
      .lean(),
  ]);
  const sorted = times.map((t) => t.responseTimeMs).sort((a, b) => a - b);
  if (!stats) {
    return {
      hours,
      totalChecks: 0,
      upChecks: 0,
      uptimePercent: null,
      avgResponseTimeMs: null,
      p50ResponseTimeMs: null,
      p95ResponseTimeMs: null,
    };
  }
  return {
    hours,
    totalChecks: stats.total,
    upChecks: stats.up,
    uptimePercent: round2((stats.up / stats.total) * 100),
    avgResponseTimeMs: stats.avgResponse === null ? null : Math.round(stats.avgResponse),
    p50ResponseTimeMs: percentile(sorted, 50),
    p95ResponseTimeMs: percentile(sorted, 95),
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

// SLA = the uptime goal. The error budget is how much downtime the goal allows;
// "remaining" shows how much of that allowance is still unused (0 = used up).
const slaFigures = (target, uptime) => {
  if (target === null || target === undefined) {
    return { slaTargetPercent: null, slaMet: null, errorBudgetRemainingPercent: null };
  }
  if (uptime === null)
    return { slaTargetPercent: target, slaMet: null, errorBudgetRemainingPercent: null };
  const allowed = 100 - target;
  const used = 100 - uptime;
  const remaining =
    allowed === 0 ? (used === 0 ? 100 : 0) : Math.max(0, 1 - used / allowed) * 100;
  return {
    slaTargetPercent: target,
    slaMet: uptime >= target,
    errorBudgetRemainingPercent: Math.round(remaining * 10) / 10,
  };
};

// Per-service report for a period: uptime, incidents, downtime and MTTR (mean time to recover).
const getReport = async (ownerId, days) => {
  const services = await Service.find({ owner: ownerId }).sort({ name: 1 });
  const ids = services.map((service) => service._id);
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  const now = new Date();

  const [checkRows, incidentRows] = await Promise.all([
    Check.aggregate([
      { $match: { service: { $in: ids }, checkedAt: { $gte: since } } },
      {
        $group: {
          _id: '$service',
          total: { $sum: 1 },
          up: { $sum: { $cond: [{ $eq: ['$status', 'UP'] }, 1, 0] } },
          avgResponse: { $avg: '$responseTimeMs' },
        },
      },
    ]),
    Incident.aggregate([
      { $match: { service: { $in: ids }, startedAt: { $gte: since } } },
      {
        $project: {
          service: 1,
          resolved: { $eq: ['$status', 'RESOLVED'] },
          // An open incident has been down until now.
          seconds: {
            $ifNull: [
              '$durationSeconds',
              { $divide: [{ $subtract: [now, '$startedAt'] }, 1000] },
            ],
          },
          durationSeconds: 1,
          // Seconds until someone acknowledged the incident (null if nobody did).
          ackSeconds: {
            $cond: [
              { $ifNull: ['$acknowledgedAt', false] },
              { $divide: [{ $subtract: ['$acknowledgedAt', '$startedAt'] }, 1000] },
              null,
            ],
          },
        },
      },
      {
        $group: {
          _id: '$service',
          incidents: { $sum: 1 },
          downtimeSeconds: { $sum: '$seconds' },
          longestSeconds: { $max: '$seconds' },
          resolvedCount: { $sum: { $cond: ['$resolved', 1, 0] } },
          resolvedSeconds: { $sum: { $cond: ['$resolved', '$durationSeconds', 0] } },
          ackCount: { $sum: { $cond: [{ $ne: ['$ackSeconds', null] }, 1, 0] } },
          ackSeconds: { $sum: { $ifNull: ['$ackSeconds', 0] } },
        },
      },
    ]),
  ]);
  const checks = new Map(checkRows.map((row) => [String(row._id), row]));
  const incidents = new Map(incidentRows.map((row) => [String(row._id), row]));

  const rows = services.map((service) => {
    const c = checks.get(String(service._id));
    const i = incidents.get(String(service._id));
    return {
      serviceId: service._id,
      name: service.name,
      type: service.type,
      checks: c ? c.total : 0,
      uptimePercent: c ? round2((c.up / c.total) * 100) : null,
      avgResponseTimeMs: c && c.avgResponse !== null ? Math.round(c.avgResponse) : null,
      incidents: i ? i.incidents : 0,
      downtimeSeconds: i ? Math.round(i.downtimeSeconds) : 0,
      longestOutageSeconds: i ? Math.round(i.longestSeconds) : 0,
      mttrSeconds:
        i && i.resolvedCount ? Math.round(i.resolvedSeconds / i.resolvedCount) : null,
      mttaSeconds: i && i.ackCount ? Math.round(i.ackSeconds / i.ackCount) : null,
      ...slaFigures(service.slaTargetPercent, c ? round2((c.up / c.total) * 100) : null),
    };
  });

  const totalChecks = rows.reduce((sum, row) => sum + row.checks, 0);
  const upChecks = checkRows.reduce((sum, row) => sum + row.up, 0);
  const resolvedCount = incidentRows.reduce((sum, row) => sum + row.resolvedCount, 0);
  const resolvedSeconds = incidentRows.reduce((sum, row) => sum + row.resolvedSeconds, 0);
  const ackCount = incidentRows.reduce((sum, row) => sum + row.ackCount, 0);
  const ackSeconds = incidentRows.reduce((sum, row) => sum + row.ackSeconds, 0);
  return {
    days,
    totals: {
      services: rows.length,
      checks: totalChecks,
      uptimePercent: totalChecks ? round2((upChecks / totalChecks) * 100) : null,
      incidents: rows.reduce((sum, row) => sum + row.incidents, 0),
      downtimeSeconds: rows.reduce((sum, row) => sum + row.downtimeSeconds, 0),
      mttrSeconds: resolvedCount ? Math.round(resolvedSeconds / resolvedCount) : null,
      mttaSeconds: ackCount ? Math.round(ackSeconds / ackCount) : null,
    },
    services: rows,
  };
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

module.exports = { percentile, getUptime, getDailyUptime, getReport, getSummary };

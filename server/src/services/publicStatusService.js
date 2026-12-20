const User = require('../models/User');
const Service = require('../models/Service');
const Incident = require('../models/Incident');
const ApiError = require('../utils/ApiError');
const statsService = require('./statsService');

const DAYS = 90;
const RECENT_INCIDENT_DAYS = 14;

// Combines service statuses into one headline for the page.
const overallStatus = (services) => {
  if (services.length === 0) return 'no_services';
  const down = services.filter((s) => s.currentStatus === 'DOWN').length;
  if (down === 0) return 'operational';
  return down === services.length ? 'major_outage' : 'partial_outage';
};

// Data for the public page. It never exposes URLs, notes, emails or owner details.
const getStatusPage = async (slug) => {
  const user = await User.findOne({ statusSlug: slug });
  if (!user) throw new ApiError(404, 'Status page not found');

  const services = await Service.find({ owner: user._id, isPublic: true }).sort({
    name: 1,
  });
  const ids = services.map((s) => s._id);
  const since = new Date(Date.now() - RECENT_INCIDENT_DAYS * 24 * 60 * 60 * 1000);

  const [histories, incidents] = await Promise.all([
    Promise.all(services.map((s) => statsService.getDailyUptime(s._id, DAYS))),
    Incident.find({
      service: { $in: ids },
      $or: [{ status: 'OPEN' }, { startedAt: { $gte: since } }],
    })
      .sort({ startedAt: -1 })
      .populate('service', 'name'),
  ]);

  return {
    name: user.name,
    overallStatus: overallStatus(services),
    updatedAt: new Date(),
    services: services.map((service, index) => {
      const days = histories[index];
      const total = days.reduce((sum, d) => sum + d.total, 0);
      const up = days.reduce((sum, d) => sum + d.up, 0);
      return {
        name: service.name,
        currentStatus: service.currentStatus,
        uptimePercent: total ? Math.round((up / total) * 10000) / 100 : null,
        days,
      };
    }),
    incidents: incidents.map((incident) => ({
      service: incident.service.name,
      status: incident.status,
      reason: incident.reason,
      startedAt: incident.startedAt,
      resolvedAt: incident.resolvedAt,
      durationSeconds: incident.durationSeconds,
    })),
  };
};

module.exports = { getStatusPage };

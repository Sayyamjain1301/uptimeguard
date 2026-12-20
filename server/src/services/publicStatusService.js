const User = require('../models/User');
const Service = require('../models/Service');
const Incident = require('../models/Incident');
const MaintenanceWindow = require('../models/MaintenanceWindow');
const ApiError = require('../utils/ApiError');
const statsService = require('./statsService');
const subscriberService = require('./subscriberService');

const DAYS = 90;
const UPCOMING_MAINTENANCE_DAYS = 14;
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

  const until = new Date(Date.now() + UPCOMING_MAINTENANCE_DAYS * 24 * 60 * 60 * 1000);
  const now = new Date();
  const [histories, incidents, windows] = await Promise.all([
    Promise.all(services.map((s) => statsService.getDailyUptime(s._id, DAYS))),
    Incident.find({
      service: { $in: ids },
      $or: [{ status: 'OPEN' }, { startedAt: { $gte: since } }],
    })
      .sort({ startedAt: -1 })
      .populate('service', 'name'),
    MaintenanceWindow.find({
      owner: user._id,
      endsAt: { $gte: now },
      startsAt: { $lte: until },
    }).sort({
      startsAt: 1,
    }),
  ]);
  const isActive = (window) => window.startsAt <= now && window.endsAt >= now;
  const covers = (window, service) =>
    window.services.length === 0 ||
    window.services.some((id) => String(id) === String(service._id));

  return {
    name: user.statusTitle || user.name,
    description: user.statusDescription,
    announcement: user.statusAnnouncement,
    accent: user.statusAccent,
    subscriptionsEnabled: subscriberService.smtpEnabled(),
    overallStatus: overallStatus(services),
    updatedAt: new Date(),
    services: services.map((service, index) => {
      const days = histories[index];
      const total = days.reduce((sum, d) => sum + d.total, 0);
      const up = days.reduce((sum, d) => sum + d.up, 0);
      return {
        name: service.name,
        group: service.group,
        currentStatus: service.currentStatus,
        underMaintenance: windows.some((w) => isActive(w) && covers(w, service)),
        uptimePercent: total ? Math.round((up / total) * 10000) / 100 : null,
        days,
      };
    }),
    incidents: incidents.map((incident) => ({
      id: String(incident._id),
      service: incident.service.name,
      status: incident.status,
      reason: incident.reason,
      startedAt: incident.startedAt,
      resolvedAt: incident.resolvedAt,
      durationSeconds: incident.durationSeconds,
      postmortem: incident.postmortem,
      updates: [...incident.updates]
        .sort((a, b) => b.createdAt - a.createdAt)
        .map((u) => ({ status: u.status, message: u.message, createdAt: u.createdAt })),
    })),
    // Only windows that touch at least one public service are shown.
    maintenance: windows
      .map((window) => ({
        title: window.title,
        startsAt: window.startsAt,
        endsAt: window.endsAt,
        active: isActive(window),
        services: services
          .filter((service) => covers(window, service))
          .map((service) => service.name),
      }))
      .filter((window) => window.services.length > 0),
  };
};

const xml = (text) =>
  String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');

// RSS 2.0 feed of recent incidents, so people can follow a status page in a feed reader.
const getRssFeed = async (slug, siteUrl) => {
  const page = await getStatusPage(slug);
  const link = `${siteUrl}/status/${slug}`;
  const items = page.incidents.map((incident) => {
    const label = incident.status === 'OPEN' ? 'Ongoing' : 'Resolved';
    const lines = [incident.reason];
    incident.updates.forEach((u) =>
      lines.push(`${u.status.toUpperCase()}: ${u.message}`)
    );
    if (incident.postmortem) lines.push(`Postmortem: ${incident.postmortem}`);
    return `    <item>
      <title>${xml(`[${label}] ${incident.service}`)}</title>
      <link>${xml(link)}</link>
      <guid isPermaLink="false">${xml(`${slug}-${incident.id}`)}</guid>
      <pubDate>${new Date(incident.startedAt).toUTCString()}</pubDate>
      <description>${xml(lines.join('\n'))}</description>
    </item>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>${xml(page.name)} status</title>
    <link>${xml(link)}</link>
    <description>${xml(page.description || `Incidents for ${page.name}`)}</description>
${items.join('\n')}
  </channel>
</rss>
`;
};

module.exports = { getStatusPage, getRssFeed, xml };

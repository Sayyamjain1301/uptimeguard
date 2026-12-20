const User = require('../models/User');
const Service = require('../models/Service');
const Incident = require('../models/Incident');
const MaintenanceWindow = require('../models/MaintenanceWindow');
const ApiError = require('../utils/ApiError');
const statsService = require('./statsService');
const subscriberService = require('./subscriberService');
const maintenanceService = require('./maintenanceService');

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
  const [histories, incidents, rawWindows] = await Promise.all([
    Promise.all(services.map((s) => statsService.getDailyUptime(s._id, DAYS))),
    Incident.find({
      service: { $in: ids },
      $or: [{ status: 'OPEN' }, { startedAt: { $gte: since } }],
    })
      .sort({ startedAt: -1 })
      .populate('service', 'name'),
    MaintenanceWindow.find({
      owner: user._id,
      startsAt: { $lte: until },
      $or: [{ endsAt: { $gte: now } }, { repeat: { $ne: 'none' } }],
    }),
  ]);
  // Show the running or next occurrence of each window, if it falls in the next 14 days.
  const windows = rawWindows
    .map((window) => ({ window, ...maintenanceService.occurrence(window, now) }))
    .filter((o) => o.end >= now && o.start <= until)
    .sort((a, b) => a.start - b.start);
  const isActive = (o) => o.start <= now && o.end >= now;
  const covers = (o, service) => maintenanceService.appliesTo(o.window, service._id);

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
    incidents: incidents.map(shapeIncident),
    // Only windows that touch at least one public service are shown.
    maintenance: windows
      .map((o) => ({
        title: o.window.title,
        startsAt: o.start,
        endsAt: o.end,
        repeat: o.window.repeat,
        active: isActive(o),
        services: services
          .filter((service) => covers(o, service))
          .map((service) => service.name),
      }))
      .filter((window) => window.services.length > 0),
  };
};

const shapeIncident = (incident) => ({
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
});

// One incident of a public service, for sharing a link. Private services look like "not found".
const getPublicIncident = async (slug, id) => {
  const user = await User.findOne({ statusSlug: slug });
  if (!user) throw new ApiError(404, 'Status page not found');
  const incident = await Incident.findById(id).populate('service', 'name owner isPublic');
  if (
    !incident ||
    !incident.service ||
    !incident.service.isPublic ||
    String(incident.service.owner) !== String(user._id)
  ) {
    throw new ApiError(404, 'Incident not found');
  }
  return { pageName: user.statusTitle || user.name, incident: shapeIncident(incident) };
};

const BADGE = {
  operational: ['operational', '#16a34a'],
  partial_outage: ['partial outage', '#d97706'],
  major_outage: ['major outage', '#dc2626'],
  no_services: ['no services', '#64748b'],
};

// Flat two-part badge: grey label, coloured value. Widths are estimated from text length.
const getBadge = async (slug) => {
  const { overallStatus } = await getStatusPage(slug);
  const [value, color] = BADGE[overallStatus];
  const label = 'status';
  const lw = label.length * 7 + 14;
  const vw = value.length * 7 + 14;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${lw + vw}" height="20" role="img" aria-label="${label}: ${value}">
  <rect width="${lw}" height="20" fill="#475569"/>
  <rect x="${lw}" width="${vw}" height="20" fill="${color}"/>
  <g fill="#fff" font-family="Verdana,DejaVu Sans,sans-serif" font-size="11" text-anchor="middle">
    <text x="${lw / 2}" y="14">${label}</text>
    <text x="${lw + vw / 2}" y="14">${value}</text>
  </g>
</svg>
`;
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
      <link>${xml(`${link}/incidents/${incident.id}`)}</link>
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

module.exports = { getStatusPage, getRssFeed, getPublicIncident, getBadge, xml };

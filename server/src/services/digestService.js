const User = require('../models/User');
const Service = require('../models/Service');
const Incident = require('../models/Incident');
const ApiError = require('../utils/ApiError');
const logger = require('../utils/logger');
const statsService = require('./statsService');
const subscriberService = require('./subscriberService');

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const DIGEST_HOUR_UTC = 8; // Mondays, 08:00 UTC

// Plain-text summary of the last 7 days.
const buildDigest = async (user, now = new Date()) => {
  const since = new Date(now.getTime() - WEEK_MS);
  const services = await Service.find({ owner: user._id }).sort({ name: 1 });
  const ids = services.map((s) => s._id);
  const [stats, incidents] = await Promise.all([
    Promise.all(services.map((s) => statsService.getUptime(s._id, 168))),
    Incident.find({ service: { $in: ids }, startedAt: { $gte: since } }),
  ]);
  const lines = services.map((service, i) => {
    const s = stats[i];
    const count = incidents.filter(
      (inc) => String(inc.service) === String(service._id)
    ).length;
    const uptime = s.uptimePercent === null ? 'no data' : `${s.uptimePercent}%`;
    const p95 = s.p95ResponseTimeMs === null ? '-' : `${s.p95ResponseTimeMs} ms`;
    return `- ${service.name}: ${uptime} uptime, p95 ${p95}, ${count} incident${count === 1 ? '' : 's'}`;
  });
  const open = incidents.filter((i) => i.status === 'OPEN').length;
  const text = [
    `Hi ${user.name.split(' ')[0]}, here is your UptimeGuard week.`,
    '',
    `${services.length} services, ${incidents.length} incidents (${open} still open).`,
    '',
    ...(lines.length ? lines : ['You have no services yet.']),
  ].join('\n');
  return { subject: 'Your UptimeGuard weekly summary', text };
};

const sendNow = async (userId) => {
  if (!subscriberService.smtpEnabled()) {
    throw new ApiError(503, 'Email is not enabled on this server');
  }
  const user = await User.findById(userId);
  if (!user) throw new ApiError(401, 'Account no longer exists');
  const { subject, text } = await buildDigest(user);
  await subscriberService.sendMail(user.email, subject, text);
  user.lastDigestAt = new Date();
  await user.save();
  return { sent: true };
};

// Called every minute by the scheduler; only does work on Monday morning (UTC).
// lastDigestAt stops a second email in the same week.
const runWeeklyDigests = async (now = new Date()) => {
  if (!subscriberService.smtpEnabled()) return 0;
  if (now.getUTCDay() !== 1 || now.getUTCHours() < DIGEST_HOUR_UTC) return 0;
  let sent = 0;
  const users = await User.find({ weeklyDigest: true });
  for (const user of users) {
    if (user.lastDigestAt && now - user.lastDigestAt < 6 * 24 * 60 * 60 * 1000) continue;
    try {
      const { subject, text } = await buildDigest(user, now);
      await subscriberService.sendMail(user.email, subject, text);
      user.lastDigestAt = now;
      await user.save();
      sent += 1;
    } catch (err) {
      logger.error(`Weekly digest failed for a user: ${err.message}`);
    }
  }
  return sent;
};

module.exports = { buildDigest, sendNow, runWeeklyDigests };

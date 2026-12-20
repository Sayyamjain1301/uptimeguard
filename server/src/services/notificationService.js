const axios = require('axios');
const nodemailer = require('nodemailer');
const logger = require('../utils/logger');
const { isPrivateUrl, allowPrivateUrls } = require('../utils/urlSafety');

const formatDuration = (seconds) => {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`;
};

const buildMessage = (service, event, incident) =>
  event === 'opened'
    ? `🔴 ${service.name} is DOWN: ${incident.reason}`
    : `✅ ${service.name} is back UP after ${formatDuration(incident.durationSeconds || 0)}`;

// "text" makes the webhook work with Slack and Discord-style incoming webhooks as well.
const buildPayload = (service, event, incident) => ({
  event: `incident.${event}`,
  text: buildMessage(service, event, incident),
  service: { id: String(service._id), name: service.name, url: service.url },
  incident: {
    id: String(incident._id),
    status: incident.status,
    startedAt: incident.startedAt,
    resolvedAt: incident.resolvedAt,
    durationSeconds: incident.durationSeconds,
    reason: incident.reason,
  },
});

const sendWebhook = async (service, payload) => {
  const url = service.alertWebhookUrl;
  if (!url) return;
  // Re-check at send time: the saved URL could have been stored before a rule change.
  if (!allowPrivateUrls() && isPrivateUrl(url)) {
    throw new Error('Webhook points to a private address, not sent');
  }
  await axios.post(url, payload, { timeout: 5000 });
};

const sendEmail = async (service, payload) => {
  if (!service.alertEmail || !process.env.SMTP_HOST) return;
  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT) || 587,
    secure: process.env.SMTP_SECURE === 'true',
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
      : undefined,
  });
  await transport.sendMail({
    from: process.env.SMTP_FROM || 'UptimeGuard <alerts@uptimeguard.local>',
    to: service.alertEmail,
    subject: payload.text,
    text: `${payload.text}\n\nService: ${service.name} (${service.url})\nStarted: ${payload.incident.startedAt}`,
  });
};

// Never throws: a broken webhook or mail server must not break the health check.
const notifyIncident = async (service, event, incident) => {
  const payload = buildPayload(service, event, incident);
  const results = await Promise.allSettled([
    sendWebhook(service, payload),
    sendEmail(service, payload),
  ]);
  results
    .filter((result) => result.status === 'rejected')
    .forEach((result) =>
      logger.error(`Alert failed for ${service.name}: ${result.reason.message}`)
    );
};

module.exports = { notifyIncident, buildPayload };

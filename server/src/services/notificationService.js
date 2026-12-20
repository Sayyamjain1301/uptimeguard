const crypto = require('crypto');
const axios = require('axios');
const nodemailer = require('nodemailer');
const Service = require('../models/Service');
const Incident = require('../models/Incident');
const logger = require('../utils/logger');
const { isPrivateUrl, allowPrivateUrls } = require('../utils/urlSafety');

const formatDuration = (seconds) => {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
  return `${Math.floor(seconds / 3600)}h ${Math.floor((seconds % 3600) / 60)}m`;
};

const minutesSince = (date) =>
  Math.max(0, Math.round((Date.now() - new Date(date).getTime()) / 60000));

// Events: opened, resolved, escalated, reminder, test
const buildMessage = (service, event, incident) => {
  switch (event) {
    case 'opened':
      return `🔴 ${service.name} is DOWN: ${incident.reason}`;
    case 'resolved':
      return `✅ ${service.name} is back UP after ${formatDuration(incident.durationSeconds || 0)}`;
    case 'escalated':
      return `🚨 ${service.name} has been down for ${minutesSince(incident.startedAt)} min and nobody acknowledged it: ${incident.reason}`;
    case 'reminder':
      return `⏰ Reminder: ${service.name} is still DOWN (${minutesSince(incident.startedAt)} min): ${incident.reason}`;
    default:
      return `🔔 Test alert from UptimeGuard for ${service.name}`;
  }
};

const COLORS = {
  opened: 0xdc2626,
  escalated: 0xdc2626,
  reminder: 0xd97706,
  resolved: 0x16a34a,
  test: 0x4f46e5,
};
const hex = (event) => `#${COLORS[event].toString(16).padStart(6, '0')}`;

// The generic payload carries everything; other formats are shaped for each chat tool.
const buildPayload = (service, event, incident) => ({
  event: `incident.${event}`,
  text: buildMessage(service, event, incident),
  service: {
    id: String(service._id),
    name: service.name,
    url: service.url,
    runbookUrl: service.runbookUrl || '',
  },
  incident: {
    id: String(incident._id),
    status: incident.status,
    startedAt: incident.startedAt,
    resolvedAt: incident.resolvedAt,
    durationSeconds: incident.durationSeconds,
    reason: incident.reason,
  },
});

const runbookLine = (service) =>
  service.runbookUrl ? `\nRunbook: ${service.runbookUrl}` : '';

const shapePayload = (type, service, event, incident) => {
  const payload = buildPayload(service, event, incident);
  const detail = `Service: ${service.name}\nStarted: ${new Date(incident.startedAt).toISOString()}${runbookLine(service)}`;
  switch (type) {
    case 'slack':
      return { text: payload.text, attachments: [{ color: hex(event), text: detail }] };
    case 'discord':
      return {
        content: payload.text,
        embeds: [{ title: service.name, description: detail, color: COLORS[event] }],
      };
    case 'teams':
      return {
        '@type': 'MessageCard',
        '@context': 'https://schema.org/extensions',
        summary: payload.text,
        themeColor: hex(event).slice(1),
        title: payload.text,
        text: detail.replace(/\n/g, '  \n'),
      };
    case 'telegram':
      // The chat id travels in the webhook URL (?chat_id=...), the Bot API only needs the text.
      return { text: `${payload.text}\n${detail}` };
    default:
      return payload;
  }
};

const readSecret = async (service) => {
  if (!service.webhookSecretSet) return '';
  const withSecret = await Service.findById(service._id).select('+webhookSecret');
  return (withSecret && withSecret.webhookSecret) || '';
};

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// One retry for failures that may pass on their own: no response at all, 5xx, or 429.
// A 4xx answer (wrong URL, bad token) would fail again, so it is not retried.
const isRetryable = (err) => {
  const status = err.response && err.response.status;
  return !status || status >= 500 || status === 429;
};

const postWithRetry = async (url, body, headers) => {
  try {
    await axios.post(url, body, { timeout: 5000, headers });
  } catch (err) {
    if (!isRetryable(err)) throw err;
    await sleep(Number(process.env.WEBHOOK_RETRY_DELAY_MS ?? 1500));
    await axios.post(url, body, { timeout: 5000, headers });
  }
};

const sendWebhook = async (url, service, event, incident) => {
  // Re-check at send time: the saved URL could have been stored before a rule change.
  if (!allowPrivateUrls() && isPrivateUrl(url)) {
    throw new Error('Webhook points to a private address, not sent');
  }
  const body = JSON.stringify(
    shapePayload(service.alertWebhookType, service, event, incident)
  );
  const headers = {
    'Content-Type': 'application/json',
    'X-UptimeGuard-Event': `incident.${event}`,
  };
  const secret = await readSecret(service);
  if (secret) {
    // The receiver can recompute this HMAC to prove the request came from us and was not changed.
    headers['X-UptimeGuard-Signature'] =
      `sha256=${crypto.createHmac('sha256', secret).update(body).digest('hex')}`;
  }
  await postWithRetry(url, body, headers);
};

const sendEmail = async (to, service, event, incident) => {
  const text = buildMessage(service, event, incident);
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
    to,
    subject: text,
    text: `${text}\n\nService: ${service.name} (${service.url})\nStarted: ${new Date(incident.startedAt).toISOString()}${runbookLine(service)}`,
  });
};

// Escalations go to the escalation contacts, everything else to the normal alert contacts.
const targetsFor = (service, event) =>
  event === 'escalated'
    ? { webhook: service.escalationWebhookUrl, email: service.escalationEmail }
    : { webhook: service.alertWebhookUrl, email: service.alertEmail };

// True when `date` falls inside the service's quiet hours (UTC). The window may wrap midnight.
const isQuietHours = (service, date = new Date()) => {
  const { quietHoursStart: start, quietHoursEnd: end } = service;
  if (start == null || end == null || start === end) return false;
  const hour = date.getUTCHours();
  return start < end ? hour >= start && hour < end : hour >= start || hour < end;
};

// Why an alert should not be sent right now, or '' if it should. Test alerts and escalations
// always go out: an escalation fires only once and goes to a separate on-call contact, so
// muting it would mean the incident never escalates at all.
const muteReason = (service, event) => {
  if (event === 'test' || event === 'escalated') return '';
  if (service.alertsMutedUntil && new Date(service.alertsMutedUntil) > new Date()) {
    return `Alerts are snoozed until ${new Date(service.alertsMutedUntil).toISOString()}`;
  }
  if (event === 'reminder' && isQuietHours(service))
    return 'Quiet hours: reminders are muted';
  return '';
};

// Keeps a record of what happened to each alert so the incident page can show it.
const recordDeliveries = async (incident, event, results) => {
  if (event === 'test' || !/^[a-f0-9]{24}$/i.test(String(incident._id))) return;
  try {
    const entries = results.map((r) => ({
      event,
      channel: r.channel,
      ok: r.ok,
      skipped: Boolean(r.skipped),
      message: String(r.message || '').slice(0, 200),
      at: new Date(),
    }));
    await Incident.updateOne(
      { _id: incident._id },
      { $push: { deliveries: { $each: entries, $slice: -40 } } }
    );
  } catch (err) {
    logger.error(`Could not record alert deliveries: ${err.message}`);
  }
};

// Never throws: a broken webhook or mail server must not break monitoring.
// Returns one result per channel so the "test alert" button can show what happened.
const notifyIncident = async (service, event, incident) => {
  const muted = muteReason(service, event);
  if (muted) {
    const results = [{ channel: 'all', ok: false, skipped: true, message: muted }];
    await recordDeliveries(incident, event, results);
    return results;
  }
  const results = await deliver(service, event, incident);
  await recordDeliveries(incident, event, results);
  return results;
};

const deliver = async (service, event, incident) => {
  const targets = targetsFor(service, event);
  const smtpOn = Boolean(process.env.SMTP_HOST);
  const jobs = [
    {
      channel: 'webhook',
      skip: !targets.webhook && 'No webhook URL set',
      run: () => sendWebhook(targets.webhook, service, event, incident),
    },
    {
      channel: 'email',
      skip:
        (!targets.email && 'No alert email set') ||
        (!smtpOn && 'Email is not enabled on this server (SMTP_HOST)'),
      run: () => sendEmail(targets.email, service, event, incident),
    },
  ];
  return Promise.all(
    jobs.map(async (job) => {
      if (job.skip)
        return { channel: job.channel, ok: false, skipped: true, message: job.skip };
      try {
        await job.run();
        return { channel: job.channel, ok: true, message: 'Sent' };
      } catch (err) {
        logger.error(`Alert failed for ${service.name}: ${err.message}`);
        return { channel: job.channel, ok: false, message: err.message };
      }
    })
  );
};

const sendTest = (service) =>
  notifyIncident(service, 'test', {
    _id: 'test',
    status: 'OPEN',
    startedAt: new Date(),
    resolvedAt: null,
    durationSeconds: null,
    reason: 'This is a test alert',
  });

module.exports = {
  isQuietHours,
  notifyIncident,
  sendTest,
  buildPayload,
  shapePayload,
  buildMessage,
};

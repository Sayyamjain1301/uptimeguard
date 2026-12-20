const Incident = require('../models/Incident');
const notificationService = require('../services/notificationService');
const logger = require('../utils/logger');

const MINUTE = 60 * 1000;
let isRunning = false;

// For every open incident that nobody has acknowledged yet: escalate once if nobody reacted
// in time, and send a reminder every `reminderMinutes`. Acknowledging stops both on purpose.
const runIncidentJobs = async (now = Date.now()) => {
  if (isRunning) return { escalated: 0, reminded: 0 };
  isRunning = true;
  let escalated = 0;
  let reminded = 0;
  try {
    const open = await Incident.find({ status: 'OPEN', acknowledgedAt: null }).populate(
      'service'
    );
    for (const incident of open) {
      const service = incident.service;
      if (!service || !service.isActive) continue;
      const age = now - incident.startedAt.getTime();
      try {
        const wantsEscalation =
          service.escalationMinutes > 0 &&
          !incident.escalatedAt &&
          age >= service.escalationMinutes * MINUTE &&
          (service.escalationWebhookUrl || service.escalationEmail);
        if (wantsEscalation) {
          await notificationService.notifyIncident(service, 'escalated', incident);
          incident.escalatedAt = new Date(now);
          escalated += 1;
        }
        const lastSignal = (incident.lastReminderAt || incident.startedAt).getTime();
        if (
          service.reminderMinutes > 0 &&
          now - lastSignal >= service.reminderMinutes * MINUTE
        ) {
          await notificationService.notifyIncident(service, 'reminder', incident);
          incident.lastReminderAt = new Date(now);
          reminded += 1;
        }
        if (incident.isModified()) await incident.save();
      } catch (err) {
        // One incident failing must not stop the others.
        logger.error(`Incident job failed for ${service.name}: ${err.message}`);
      }
    }
  } catch (err) {
    logger.error(`Incident jobs failed: ${err.message}`);
  } finally {
    isRunning = false;
  }
  return { escalated, reminded };
};

module.exports = { runIncidentJobs };

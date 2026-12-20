const cron = require('node-cron');
const Service = require('../models/Service');
const checkService = require('../services/checkService');
const heartbeatService = require('../services/heartbeatService');
const { runIncidentJobs } = require('./incidentJobs');
const { runWeeklyDigests } = require('../services/digestService');
const logger = require('../utils/logger');

const MAX_CONCURRENT_CHECKS = 10;
// Cron fires on the minute but a check ends a few seconds later, so without this
// slack a 1-minute service would only be checked every 2 minutes.
const SLACK_MS = 10 * 1000;

let isRunning = false;

const isDue = (service, now) => {
  if (service.type === 'heartbeat') {
    // Only look when a ping is overdue, and at most once a minute while it stays missing.
    if (!heartbeatService.isOverdue(service, now)) return false;
    return !service.lastCheckedAt || now - service.lastCheckedAt.getTime() >= 55 * 1000;
  }
  if (!service.lastCheckedAt) return true;
  const elapsed = now - service.lastCheckedAt.getTime();
  return elapsed >= service.intervalMinutes * 60 * 1000 - SLACK_MS;
};

const checkOne = async (service) => {
  try {
    await checkService.performCheck(service);
  } catch (err) {
    // One failing service must not stop the others.
    logger.error(`Check failed for ${service.name}: ${err.message}`);
  }
};

// Finds services whose interval has elapsed and checks them in small batches.
const runDueChecks = async (now = Date.now()) => {
  if (isRunning) return 0; // previous run still going, skip this tick
  isRunning = true;
  try {
    const services = await Service.find({ isActive: true });
    const due = services.filter((service) => isDue(service, now));
    for (let i = 0; i < due.length; i += MAX_CONCURRENT_CHECKS) {
      const batch = due.slice(i, i + MAX_CONCURRENT_CHECKS);
      await Promise.allSettled(batch.map(checkOne));
    }
    return due.length;
  } catch (err) {
    logger.error(`Scheduler run failed: ${err.message}`);
    return 0;
  } finally {
    isRunning = false;
  }
};

const startScheduler = () => {
  const task = cron.schedule('* * * * *', async () => {
    await runDueChecks();
    await runIncidentJobs();
    await runWeeklyDigests().catch((err) =>
      logger.error(`Digest run failed: ${err.message}`)
    );
  });
  logger.info('Scheduler started (every minute)');
  return task;
};

module.exports = { startScheduler, runDueChecks, isDue };

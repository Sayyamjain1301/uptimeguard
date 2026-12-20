const axios = require('axios');
const Check = require('../models/Check');
const Service = require('../models/Service');
const incidentService = require('./incidentService');
const notificationService = require('./notificationService');
const sslService = require('./sslService');
const logger = require('../utils/logger');

const MAX_ERROR_LENGTH = 300;
const SSL_RECHECK_MS = 6 * 60 * 60 * 1000;

// Sends one HTTP GET and describes the outcome. Never throws: failures become DOWN.
const requestService = async (service) => {
  const startedAt = Date.now();
  try {
    const response = await axios.get(service.url, {
      timeout: service.timeoutSeconds * 1000,
      validateStatus: () => true, // we judge the status code ourselves
      maxRedirects: 5,
      maxContentLength: 1024 * 1024,
      headers: { 'User-Agent': 'UptimeGuard/1.0' },
    });
    const isUp = response.status === service.expectedStatus;
    return {
      status: isUp ? 'UP' : 'DOWN',
      statusCode: response.status,
      responseTimeMs: Date.now() - startedAt,
      error: isUp
        ? null
        : `Expected status ${service.expectedStatus} but got ${response.status}`,
    };
  } catch (err) {
    const detail = err.code ? `${err.code}: ${err.message}` : err.message;
    return {
      status: 'DOWN',
      statusCode: null,
      responseTimeMs: null,
      error: detail.slice(0, MAX_ERROR_LENGTH),
    };
  }
};

// A single failure only marks the service DOWN once failureThreshold failures happen in a row.
const decideStatus = (service, result) => {
  if (result.status === 'UP') return { status: 'UP', failures: 0 };
  const failures = (service.consecutiveFailures || 0) + 1;
  const reached = failures >= (service.failureThreshold || 1);
  return { status: reached ? 'DOWN' : service.currentStatus, failures };
};

// Certificates change rarely, so we look at most every 6 hours per service.
const readCertificate = async (service) => {
  const enabled = process.env.SSL_CHECK_ENABLED !== 'false';
  const stale =
    !service.sslCheckedAt || Date.now() - service.sslCheckedAt > SSL_RECHECK_MS;
  if (!enabled || !stale || !service.url.startsWith('https://')) return {};
  return {
    sslExpiresAt: await sslService.getCertExpiry(service.url),
    sslCheckedAt: new Date(),
  };
};

// Runs a check, saves it, updates the service and opens/closes incidents.
const performCheck = async (service) => {
  const previousStatus = service.currentStatus;
  const result = await requestService(service);
  const check = await Check.create({
    service: service._id,
    ...result,
    checkedAt: new Date(),
  });
  const { status, failures } = decideStatus(service, result);

  const updated = await Service.findByIdAndUpdate(
    service._id,
    {
      currentStatus: status,
      consecutiveFailures: failures,
      lastCheckedAt: check.checkedAt,
      lastResponseTimeMs: check.responseTimeMs,
      ...(await readCertificate(service)),
    },
    { new: true }
  );
  if (updated) {
    const outcome = await incidentService.handleCheckResult(
      updated,
      check,
      previousStatus,
      status
    );
    if (outcome) {
      await notificationService
        .notifyIncident(updated, outcome.event, outcome.incident)
        .catch((err) => logger.error(`Notification error: ${err.message}`));
    }
  }
  return { check, service: updated };
};

const listChecks = (serviceId, limit) =>
  Check.find({ service: serviceId }).sort({ checkedAt: -1 }).limit(limit);

module.exports = { performCheck, listChecks };

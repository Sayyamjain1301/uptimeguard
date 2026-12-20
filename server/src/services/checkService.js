const axios = require('axios');
const Check = require('../models/Check');
const Service = require('../models/Service');
const incidentService = require('./incidentService');

const MAX_ERROR_LENGTH = 300;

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

// Runs a check, saves it, updates the service and opens/closes incidents.
const performCheck = async (service) => {
  const previousStatus = service.currentStatus;
  const result = await requestService(service);
  const check = await Check.create({
    service: service._id,
    ...result,
    checkedAt: new Date(),
  });

  const updated = await Service.findByIdAndUpdate(
    service._id,
    {
      currentStatus: check.status,
      lastCheckedAt: check.checkedAt,
      lastResponseTimeMs: check.responseTimeMs,
    },
    { new: true }
  );
  if (updated) await incidentService.handleCheckResult(updated, check, previousStatus);
  return { check, service: updated };
};

const listChecks = (serviceId, limit) =>
  Check.find({ service: serviceId }).sort({ checkedAt: -1 }).limit(limit);

module.exports = { performCheck, listChecks };

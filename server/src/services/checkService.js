const axios = require('axios');
const Check = require('../models/Check');
const Service = require('../models/Service');
const incidentService = require('./incidentService');
const notificationService = require('./notificationService');
const subscriberService = require('./subscriberService');
const maintenanceService = require('./maintenanceService');
const heartbeatService = require('./heartbeatService');
const sslService = require('./sslService');
const domainService = require('./domainService');
const tcpService = require('./tcpService');
const { parseTcpTarget } = require('../utils/targets');
const logger = require('../utils/logger');

const MAX_ERROR_LENGTH = 300;
const SSL_RECHECK_MS = 6 * 60 * 60 * 1000;
const DOMAIN_RECHECK_MS = 24 * 60 * 60 * 1000;

const buildRequestHeaders = (service) => ({
  'User-Agent': 'UptimeGuard/1.0',
  ...Object.fromEntries((service.requestHeaders || []).map((h) => [h.name, h.value])),
});

// Returns an error message when the response body breaks the keyword rule, otherwise null.
const keywordProblem = (service, body) => {
  if (!service.keyword || !service.keywordMode) return null;
  const found = String(body ?? '').includes(service.keyword);
  if (service.keywordMode === 'contains' && !found) {
    return `Keyword "${service.keyword}" not found in the response`;
  }
  if (service.keywordMode === 'absent' && found) {
    return `Forbidden keyword "${service.keyword}" found in the response`;
  }
  return null;
};

const MAX_BODY_BYTES = 1024 * 1024;
const BODY_READ_TIMEOUT_MS = 10 * 1000;

// Reads at most 1 MB of a response stream, then stops. A huge page is a healthy page, so the
// size of the body must never turn a check DOWN. (Plain strings are returned as they are.)
const readBody = (stream) =>
  new Promise((resolve) => {
    if (!stream || typeof stream.on !== 'function') {
      return resolve(typeof stream === 'string' ? stream : '');
    }
    const chunks = [];
    let size = 0;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      resolve(Buffer.concat(chunks).toString('utf8'));
    };
    const timer = setTimeout(() => {
      stream.destroy();
      finish();
    }, BODY_READ_TIMEOUT_MS);
    stream.on('data', (chunk) => {
      // Keep exactly the first MAX_BODY_BYTES, even if more chunks arrive before destroy().
      if (size >= MAX_BODY_BYTES) return;
      const room = MAX_BODY_BYTES - size;
      chunks.push(chunk.length > room ? chunk.subarray(0, room) : chunk);
      size += chunk.length;
      if (size >= MAX_BODY_BYTES) stream.destroy();
    });
    stream.on('end', finish);
    stream.on('close', finish);
    stream.on('error', finish);
  });

// Sends one HTTP request and describes the outcome. Never throws: failures become DOWN.
const requestService = async (service) => {
  const startedAt = Date.now();
  try {
    const response = await axios.request({
      url: service.url,
      method: service.method || 'GET',
      headers: buildRequestHeaders(service),
      data:
        service.method === 'POST' && service.requestBody
          ? service.requestBody
          : undefined,
      timeout: service.timeoutSeconds * 1000,
      validateStatus: () => true, // we judge the status code ourselves
      maxRedirects: 5,
      // Stream the body: we only read it when a keyword check needs it.
      responseType: 'stream',
    });
    const responseTimeMs = Date.now() - startedAt;
    const base = { statusCode: response.status, responseTimeMs };
    if (response.status !== service.expectedStatus) {
      return {
        ...base,
        status: 'DOWN',
        error: `Expected status ${service.expectedStatus} but got ${response.status}`,
      };
    }
    let body = '';
    if (service.keyword && service.keywordMode) body = await readBody(response.data);
    else if (response.data && typeof response.data.destroy === 'function')
      response.data.destroy();
    const problem = keywordProblem(service, body);
    return { ...base, status: problem ? 'DOWN' : 'UP', error: problem };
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

const runCheck = (service) => {
  if (service.type === 'tcp') {
    const { host, port } = parseTcpTarget(service.url);
    return tcpService.checkPort(host, port, service.timeoutSeconds * 1000);
  }
  if (service.type === 'heartbeat')
    return Promise.resolve(heartbeatService.evaluate(service));
  return requestService(service);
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

// Domain registration changes even more rarely: look once a day. Heartbeats have no hostname.
const readDomain = async (service) => {
  const enabled = process.env.DOMAIN_CHECK_ENABLED !== 'false';
  const stale =
    !service.domainCheckedAt || Date.now() - service.domainCheckedAt > DOMAIN_RECHECK_MS;
  if (!enabled || !stale || service.type === 'heartbeat') return {};
  let hostname;
  try {
    hostname = new URL(service.url).hostname;
  } catch {
    return {};
  }
  return {
    domainExpiresAt: await domainService.getDomainExpiry(hostname),
    domainCheckedAt: new Date(),
  };
};

// Saves a check result, updates the service and opens/closes incidents and alerts.
const recordResult = async (service, result) => {
  const previousStatus = service.currentStatus;
  const slow = Boolean(
    result.status === 'UP' &&
    service.slowThresholdMs &&
    result.responseTimeMs > service.slowThresholdMs
  );
  const check = await Check.create({
    service: service._id,
    ...result,
    slow,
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
      lastCheckSlow: slow,
      ...(await readCertificate(service)),
      ...(await readDomain(service)),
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
      await subscriberService
        .notifyIncident(updated, outcome.event, outcome.incident)
        .catch((err) => logger.error(`Subscriber notification error: ${err.message}`));
    }
  }
  return { check, service: updated };
};

// Runs a check. While a maintenance window covers the service nothing is recorded.
const performCheck = async (service) => {
  if (await maintenanceService.isUnderMaintenance(service)) {
    return { skipped: true, reason: 'maintenance', service };
  }
  return recordResult(service, await runCheck(service));
};

// A heartbeat ping proves the job ran, so it counts as an UP check right away.
const recordHeartbeat = async (service) => {
  const fresh = await Service.findByIdAndUpdate(
    service._id,
    { lastHeartbeatAt: new Date() },
    { new: true }
  );
  if (await maintenanceService.isUnderMaintenance(fresh)) return { skipped: true };
  return recordResult(fresh, heartbeatService.evaluate(fresh));
};

// Newest first. `status` narrows to UP or DOWN checks; page/limit page through the history.
const listChecks = async (serviceId, { limit = 50, page = 1, status } = {}) => {
  const filter = { service: serviceId };
  if (status) filter.status = status;
  const [checks, total] = await Promise.all([
    Check.find(filter)
      .sort({ checkedAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit),
    Check.countDocuments(filter),
  ]);
  return { checks, total };
};

module.exports = { performCheck, recordHeartbeat, listChecks };

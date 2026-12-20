const GRACE_MS = 60 * 1000;

// A heartbeat service must be pinged every intervalMinutes (plus one minute of grace).
const lastSignalAt = (service) => service.lastHeartbeatAt || service.createdAt;

const isOverdue = (service, now = Date.now()) =>
  now - new Date(lastSignalAt(service)).getTime() >
  service.intervalMinutes * 60 * 1000 + GRACE_MS;

// Turns "did the job ping in time?" into the same result shape as an HTTP check.
const evaluate = (service, now = Date.now()) => {
  if (!isOverdue(service, now)) {
    return { status: 'UP', statusCode: null, responseTimeMs: null, error: null };
  }
  const minutes = Math.round((now - new Date(lastSignalAt(service)).getTime()) / 60000);
  return {
    status: 'DOWN',
    statusCode: null,
    responseTimeMs: null,
    error: `No heartbeat for ${minutes} min (expected every ${service.intervalMinutes} min)`,
  };
};

module.exports = { isOverdue, evaluate, GRACE_MS };

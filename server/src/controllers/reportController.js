const asyncHandler = require('../utils/asyncHandler');
const statsService = require('../services/statsService');
const incidentService = require('../services/incidentService');
const { toCsv } = require('../utils/csv');

const getReport = asyncHandler(async (req, res) => {
  const days = Number(req.query.days) || 30;
  res.json({ success: true, data: await statsService.getReport(req.userId, days) });
});

const SERVICE_COLUMNS = [
  { key: 'name', label: 'Service' },
  { key: 'type', label: 'Type' },
  { key: 'checks', label: 'Checks' },
  { key: 'uptimePercent', label: 'Uptime %' },
  { key: 'avgResponseTimeMs', label: 'Avg response (ms)' },
  { key: 'incidents', label: 'Incidents' },
  { key: 'downtimeSeconds', label: 'Downtime (s)' },
  { key: 'longestOutageSeconds', label: 'Longest outage (s)' },
  { key: 'mttrSeconds', label: 'MTTR (s)' },
  { key: 'mttaSeconds', label: 'MTTA (s)' },
  { key: 'slaTargetPercent', label: 'SLA target %' },
  { key: 'errorBudgetRemainingPercent', label: 'Error budget left %' },
];

const INCIDENT_COLUMNS = [
  { key: 'service', label: 'Service' },
  { key: 'status', label: 'Status' },
  { key: 'startedAt', label: 'Started' },
  { key: 'resolvedAt', label: 'Resolved' },
  { key: 'durationSeconds', label: 'Duration (s)' },
  { key: 'reason', label: 'Reason' },
];

const exportCsv = asyncHandler(async (req, res) => {
  const days = Number(req.query.days) || 30;
  let csv;
  if (req.query.type === 'incidents') {
    const since = Date.now() - days * 24 * 60 * 60 * 1000;
    const { incidents } = await incidentService.listIncidents(req.userId, { limit: 100 });
    const rows = incidents
      .filter((incident) => incident.startedAt.getTime() >= since)
      .map((incident) => ({
        service: incident.service ? incident.service.name : 'Deleted service',
        status: incident.status,
        startedAt: incident.startedAt.toISOString(),
        resolvedAt: incident.resolvedAt ? incident.resolvedAt.toISOString() : '',
        durationSeconds: incident.durationSeconds,
        reason: incident.reason,
      }));
    csv = toCsv(INCIDENT_COLUMNS, rows);
  } else {
    const report = await statsService.getReport(req.userId, days);
    csv = toCsv(SERVICE_COLUMNS, report.services);
  }
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader(
    'Content-Disposition',
    `attachment; filename="uptimeguard-${req.query.type || 'services'}-${days}d.csv"`
  );
  res.send(csv);
});

module.exports = { getReport, exportCsv };

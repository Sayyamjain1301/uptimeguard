const asyncHandler = require('../utils/asyncHandler');
const incidentService = require('../services/incidentService');
const auditService = require('../services/auditService');
const subscriberService = require('../services/subscriberService');
const logger = require('../utils/logger');

const listIncidents = asyncHandler(async (req, res) => {
  const { incidents, meta } = await incidentService.listIncidents(req.userId, req.query);
  res.json({ success: true, data: incidents, meta });
});

const getIncident = asyncHandler(async (req, res) => {
  const incident = await incidentService.getIncident(req.params.id, req.userId);
  res.json({ success: true, data: incident });
});

const addNote = asyncHandler(async (req, res) => {
  const incident = await incidentService.addNote(
    req.params.id,
    req.userId,
    req.body.text
  );
  res.status(201).json({ success: true, data: incident });
});

const addUpdate = asyncHandler(async (req, res) => {
  const incident = await incidentService.addUpdate(req.params.id, req.userId, req.body);
  const update = incident.updates[incident.updates.length - 1];
  await subscriberService
    .notifyUpdate(incident, update)
    .catch((err) => logger.error(`Subscriber notification error: ${err.message}`));
  res.status(201).json({ success: true, data: incident });
});

const acknowledge = asyncHandler(async (req, res) => {
  const incident = await incidentService.acknowledge(
    req.params.id,
    req.userId,
    req.userId
  );
  auditService.record(
    req.userId,
    'incident.acknowledged',
    incident.service ? incident.service.name : '',
    req.ip
  );
  res.json({ success: true, data: incident });
});

const setPostmortem = asyncHandler(async (req, res) => {
  const incident = await incidentService.setPostmortem(
    req.params.id,
    req.userId,
    req.body.text
  );
  auditService.record(
    req.userId,
    'incident.postmortem',
    incident.service ? incident.service.name : '',
    req.ip
  );
  res.json({ success: true, data: incident });
});

module.exports = {
  setPostmortem,
  listIncidents,
  getIncident,
  addNote,
  addUpdate,
  acknowledge,
};

const asyncHandler = require('../utils/asyncHandler');
const incidentService = require('../services/incidentService');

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
  res.status(201).json({ success: true, data: incident });
});

module.exports = { listIncidents, getIncident, addNote, addUpdate };

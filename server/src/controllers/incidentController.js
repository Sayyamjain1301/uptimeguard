const asyncHandler = require('../utils/asyncHandler');
const incidentService = require('../services/incidentService');

const listIncidents = asyncHandler(async (req, res) => {
  const incidents = await incidentService.listIncidents(req.query);
  res.json({ success: true, data: incidents });
});

const getIncident = asyncHandler(async (req, res) => {
  const incident = await incidentService.getIncident(req.params.id);
  res.json({ success: true, data: incident });
});

const addNote = asyncHandler(async (req, res) => {
  const incident = await incidentService.addNote(req.params.id, req.body.text);
  res.status(201).json({ success: true, data: incident });
});

module.exports = { listIncidents, getIncident, addNote };

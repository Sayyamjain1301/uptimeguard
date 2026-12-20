const Incident = require('../models/Incident');
const ApiError = require('../utils/ApiError');

const isDuplicateKeyError = (err) => err && err.code === 11000;

// Open an incident. The partial unique index guarantees only one OPEN per service,
// so if two checks race, the second insert fails and we just ignore it.
const openIncident = async (service, check) => {
  const reason = check.error || `Unexpected status code ${check.statusCode}`;
  try {
    return await Incident.create({
      service: service._id,
      startedAt: check.checkedAt,
      reason,
    });
  } catch (err) {
    if (isDuplicateKeyError(err))
      return Incident.findOne({ service: service._id, status: 'OPEN' });
    throw err;
  }
};

const resolveIncident = async (service, check) => {
  const incident = await Incident.findOne({ service: service._id, status: 'OPEN' });
  if (!incident) return null;
  incident.status = 'RESOLVED';
  incident.resolvedAt = check.checkedAt;
  incident.durationSeconds = Math.max(
    0,
    Math.round((incident.resolvedAt - incident.startedAt) / 1000)
  );
  await incident.save();
  return incident;
};

// previousStatus is the service status BEFORE this check was applied.
const handleCheckResult = async (service, check, previousStatus) => {
  if (check.status === 'DOWN' && previousStatus !== 'DOWN') {
    return openIncident(service, check);
  }
  if (check.status === 'UP') {
    return resolveIncident(service, check);
  }
  return null;
};

const listIncidents = ({ status, service }) => {
  const filter = {};
  if (status) filter.status = status;
  if (service) filter.service = service;
  return Incident.find(filter).sort({ startedAt: -1 }).populate('service', 'name url');
};

const getIncident = async (id) => {
  const incident = await Incident.findById(id).populate('service', 'name url');
  if (!incident) throw new ApiError(404, 'Incident not found');
  return incident;
};

const addNote = async (id, text) => {
  const incident = await getIncident(id);
  incident.notes.push({ text });
  await incident.save();
  return incident;
};

module.exports = { handleCheckResult, listIncidents, getIncident, addNote };

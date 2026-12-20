const Incident = require('../models/Incident');
const Service = require('../models/Service');
const ApiError = require('../utils/ApiError');
const { parsePagination, buildMeta } = require('../utils/pagination');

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

// previousStatus / newStatus are the SERVICE status before and after this check.
const handleCheckResult = async (
  service,
  check,
  previousStatus,
  newStatus = check.status
) => {
  if (newStatus === 'DOWN' && previousStatus !== 'DOWN') {
    return { event: 'opened', incident: await openIncident(service, check) };
  }
  if (newStatus === 'UP') {
    const incident = await resolveIncident(service, check);
    return incident ? { event: 'resolved', incident } : null;
  }
  return null;
};

const ownedServiceIds = (ownerId) => Service.find({ owner: ownerId }).distinct('_id');

const listIncidents = async (ownerId, query) => {
  const ids = await ownedServiceIds(ownerId);
  const filter = { service: { $in: ids } };
  if (query.status) filter.status = query.status;
  if (query.service) {
    const allowed = ids.some((id) => String(id) === String(query.service));
    filter.service = allowed ? query.service : { $in: [] };
  }
  if (query.q) {
    // Match the reason text, or the name of the service.
    const pattern = new RegExp(
      String(query.q).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),
      'i'
    );
    const named = await Service.find({ owner: ownerId, name: pattern }).distinct('_id');
    // filter.service already limits results to this user's services; $or narrows within that.
    filter.$or = [{ reason: pattern }, { service: { $in: named } }];
  }
  const paging = parsePagination(query);
  const [incidents, total] = await Promise.all([
    Incident.find(filter)
      .sort({ startedAt: -1 })
      .skip(paging.skip)
      .limit(paging.limit)
      .populate('service', 'name url')
      .populate('acknowledgedBy', 'name'),
    Incident.countDocuments(filter),
  ]);
  return { incidents, meta: buildMeta(paging, total) };
};

const getIncident = async (id, ownerId) => {
  const incident = await Incident.findById(id)
    .populate('service', 'name url owner isPublic')
    .populate('acknowledgedBy', 'name');
  if (
    !incident ||
    !incident.service ||
    String(incident.service.owner) !== String(ownerId)
  ) {
    throw new ApiError(404, 'Incident not found');
  }
  return incident;
};

const addNote = async (id, ownerId, text) => {
  const incident = await getIncident(id, ownerId);
  incident.notes.push({ text });
  await incident.save();
  return incident;
};

const addUpdate = async (id, ownerId, { status, message }) => {
  const incident = await getIncident(id, ownerId);
  incident.updates.push({ status, message });
  await incident.save();
  return incident;
};

// "I am looking at it": stops escalation and reminders and records who reacted and how fast.
const acknowledge = async (id, ownerId, userId) => {
  const incident = await getIncident(id, ownerId);
  if (incident.status !== 'OPEN')
    throw new ApiError(409, 'This incident is already resolved');
  if (incident.acknowledgedAt)
    throw new ApiError(409, 'This incident is already acknowledged');
  incident.acknowledgedAt = new Date();
  incident.acknowledgedBy = userId;
  await incident.save();
  return getIncident(id, ownerId);
};

// Written once the incident is over. An empty text clears it.
const setPostmortem = async (id, ownerId, text) => {
  const incident = await getIncident(id, ownerId);
  if (incident.status !== 'RESOLVED')
    throw new ApiError(409, 'Write the postmortem after the incident is resolved');
  incident.postmortem = text;
  incident.postmortemAt = text ? new Date() : null;
  await incident.save();
  return incident;
};

module.exports = {
  setPostmortem,
  handleCheckResult,
  listIncidents,
  getIncident,
  addNote,
  addUpdate,
  acknowledge,
};

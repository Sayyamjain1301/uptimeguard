const User = require('../models/User');
const Service = require('../models/Service');
const Incident = require('../models/Incident');
const MaintenanceWindow = require('../models/MaintenanceWindow');
const ApiKey = require('../models/ApiKey');
const AuditLog = require('../models/AuditLog');
const Subscriber = require('../models/Subscriber');
const ApiError = require('../utils/ApiError');

// Everything we store about one user, as one JSON document ("download my data").
// Password hash, API key hashes, webhook secrets and subscriber emails are left out.
const exportAll = async (userId) => {
  const user = await User.findById(userId);
  if (!user) throw new ApiError(401, 'Account no longer exists');
  const services = await Service.find({ owner: userId }).sort({ name: 1 });
  const ids = services.map((s) => s._id);
  const [incidents, maintenance, apiKeys, audit, subscribers] = await Promise.all([
    Incident.find({ service: { $in: ids } }).sort({ startedAt: -1 }),
    MaintenanceWindow.find({ owner: userId }),
    ApiKey.find({ owner: userId }),
    AuditLog.find({ owner: userId }).sort({ createdAt: -1 }),
    Subscriber.countDocuments({ owner: userId, status: 'confirmed' }),
  ]);
  return {
    exportedAt: new Date(),
    account: {
      name: user.name,
      email: user.email,
      statusSlug: user.statusSlug,
      statusTitle: user.statusTitle,
      statusDescription: user.statusDescription,
      statusAnnouncement: user.statusAnnouncement,
      statusAccent: user.statusAccent,
      createdAt: user.createdAt,
    },
    services,
    incidents,
    maintenanceWindows: maintenance,
    apiKeys: apiKeys.map((k) => ({
      name: k.name,
      prefix: k.prefix,
      scope: k.scope,
      createdAt: k.createdAt,
      lastUsedAt: k.lastUsedAt,
    })),
    activity: audit,
    confirmedSubscribers: subscribers,
  };
};

module.exports = { exportAll };

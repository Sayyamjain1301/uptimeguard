const AuditLog = require('../models/AuditLog');
const logger = require('../utils/logger');
const { parsePagination, buildMeta } = require('../utils/pagination');

// Records who did what. Never throws: a logging problem must not break the action itself.
const record = async (ownerId, action, target = '', ip = '') => {
  try {
    // Node reports IPv4 clients as ::ffff:1.2.3.4; store the plain address.
    const cleanIp = String(ip || '').replace(/^::ffff:/, '');
    await AuditLog.create({
      owner: ownerId,
      action,
      target: String(target).slice(0, 200),
      ip: cleanIp,
    });
  } catch (err) {
    logger.error(`Audit log failed: ${err.message}`);
  }
};

const list = async (ownerId, query) => {
  const paging = parsePagination(query, 25);
  const [entries, total] = await Promise.all([
    AuditLog.find({ owner: ownerId })
      .sort({ createdAt: -1 })
      .skip(paging.skip)
      .limit(paging.limit),
    AuditLog.countDocuments({ owner: ownerId }),
  ]);
  return { entries, meta: buildMeta(paging, total) };
};

module.exports = { record, list };

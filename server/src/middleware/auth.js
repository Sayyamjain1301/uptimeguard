const jwt = require('jsonwebtoken');
const ApiError = require('../utils/ApiError');
const ApiKey = require('../models/ApiKey');
const User = require('../models/User');
const apiKeyService = require('../services/apiKeyService');

const readBearer = (req) => {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token) throw new ApiError(401, 'Authentication required');
  try {
    return jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    throw new ApiError(401, 'Invalid or expired token');
  }
};

// Login token only. Also rejects tokens of deleted accounts and tokens issued before the
// last password change, so changing the password logs out every other device.
const requireJwt = async (req, _res, next) => {
  try {
    const payload = readBearer(req);
    const user = await User.findById(payload.sub).select('passwordChangedAt');
    if (!user) throw new ApiError(401, 'Account no longer exists');
    const changedAt =
      user.passwordChangedAt && Math.floor(user.passwordChangedAt.getTime() / 1000);
    if (changedAt && payload.iat < changedAt) {
      throw new ApiError(401, 'Password was changed, please log in again');
    }
    req.userId = String(user._id);
    next();
  } catch (err) {
    next(err);
  }
};

// Accepts "Authorization: Bearer <token>" or "X-API-Key: <key>" and stores the user id on req.
const requireAuth = async (req, res, next) => {
  const apiKey = req.headers['x-api-key'];
  if (!apiKey) return requireJwt(req, res, next);
  try {
    const found = await apiKeyService.findByKey(String(apiKey));
    if (!found) throw new ApiError(401, 'Invalid API key');
    if (found.scope === 'read' && !['GET', 'HEAD'].includes(req.method)) {
      throw new ApiError(403, 'This API key is read-only');
    }
    req.userId = String(found.owner);
    ApiKey.updateOne({ _id: found._id }, { lastUsedAt: new Date() }).catch(() => {});
    return next();
  } catch (err) {
    return next(err);
  }
};

module.exports = requireAuth;
module.exports.requireJwt = requireJwt;

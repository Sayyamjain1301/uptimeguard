const jwt = require('jsonwebtoken');
const ApiError = require('../utils/ApiError');
const ApiKey = require('../models/ApiKey');
const apiKeyService = require('../services/apiKeyService');

const verifyBearer = (req) => {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token) throw new ApiError(401, 'Authentication required');
  try {
    return jwt.verify(token, process.env.JWT_SECRET).sub;
  } catch {
    throw new ApiError(401, 'Invalid or expired token');
  }
};

// Login token only. Used for account-level actions such as managing API keys.
const requireJwt = (req, _res, next) => {
  try {
    req.userId = verifyBearer(req);
    next();
  } catch (err) {
    next(err);
  }
};

// Accepts "Authorization: Bearer <token>" or "X-API-Key: <key>" and stores the user id on req.
const requireAuth = async (req, _res, next) => {
  const apiKey = req.headers['x-api-key'];
  if (!apiKey) return requireJwt(req, _res, next);
  try {
    const found = await apiKeyService.findByKey(String(apiKey));
    if (!found) throw new ApiError(401, 'Invalid API key');
    req.userId = String(found.owner);
    ApiKey.updateOne({ _id: found._id }, { lastUsedAt: new Date() }).catch(() => {});
    return next();
  } catch (err) {
    return next(err);
  }
};

module.exports = requireAuth;
module.exports.requireJwt = requireJwt;

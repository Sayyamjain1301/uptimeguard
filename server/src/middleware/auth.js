const jwt = require('jsonwebtoken');
const ApiError = require('../utils/ApiError');

// Reads "Authorization: Bearer <token>", verifies it and stores the user id on req.
const requireAuth = (req, _res, next) => {
  const [scheme, token] = (req.headers.authorization || '').split(' ');
  if (scheme !== 'Bearer' || !token)
    return next(new ApiError(401, 'Authentication required'));
  try {
    req.userId = jwt.verify(token, process.env.JWT_SECRET).sub;
    return next();
  } catch {
    return next(new ApiError(401, 'Invalid or expired token'));
  }
};

module.exports = requireAuth;

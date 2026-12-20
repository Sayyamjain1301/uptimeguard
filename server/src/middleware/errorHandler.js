const ApiError = require('../utils/ApiError');
const logger = require('../utils/logger');

// Turn known error types into an ApiError so every response has the same shape.
const normalizeError = (err) => {
  if (err instanceof ApiError) return err;
  if (err.name === 'CastError') {
    return new ApiError(400, `Invalid value for ${err.path}`);
  }
  if (err.name === 'ValidationError') {
    const errors = Object.values(err.errors).map((e) => ({
      field: e.path,
      message: e.message,
    }));
    return new ApiError(400, 'Validation failed', errors);
  }
  if (err.code === 11000) {
    const keys = Object.keys(err.keyPattern || {});
    const field = keys.find((key) => key !== 'owner') || keys[0] || 'field';
    return new ApiError(409, `A record with this ${field} already exists`, [
      { field, message: 'Must be unique' },
    ]);
  }
  if (err.type === 'entity.parse.failed') {
    return new ApiError(400, 'Malformed JSON in request body');
  }
  if (err.type === 'entity.too.large') {
    return new ApiError(413, 'Request body too large');
  }
  return null;
};

// eslint-disable-next-line no-unused-vars
const errorHandler = (err, _req, res, _next) => {
  const known = normalizeError(err);
  if (known) {
    return res
      .status(known.statusCode)
      .json({ success: false, message: known.message, errors: known.errors });
  }
  logger.error(err.stack || err.message);
  const message =
    process.env.NODE_ENV === 'production' ? 'Internal server error' : err.message;
  return res.status(500).json({ success: false, message, errors: [] });
};

module.exports = errorHandler;

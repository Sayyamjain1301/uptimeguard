const { rateLimit } = require('express-rate-limit');

const isTest = () => process.env.NODE_ENV === 'test';
const message = {
  success: false,
  message: 'Too many requests, please try again later',
  errors: [],
};

// Strict limit on login/register to slow down password guessing.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: true,
  legacyHeaders: false,
  skip: isTest,
  message,
});

// General limit for the rest of the API.
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 300,
  standardHeaders: true,
  legacyHeaders: false,
  skip: isTest,
  message,
});

// Public subscribe form: stops people from using us to spam someone's inbox.
const subscribeLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skip: isTest,
  message,
});

module.exports = { authLimiter, apiLimiter, subscribeLimiter };

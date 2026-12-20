const express = require('express');
const controller = require('../controllers/authController');
const requireAuth = require('../middleware/auth');
const validate = require('../middleware/validate');
const { authLimiter } = require('../middleware/rateLimit');
const validators = require('./validators/authValidators');

const router = express.Router();

router.post(
  '/register',
  authLimiter,
  validators.registerBody,
  validate,
  controller.register
);
router.post('/login', authLimiter, validators.loginBody, validate, controller.login);
router.get('/me', requireAuth, controller.me);

module.exports = router;

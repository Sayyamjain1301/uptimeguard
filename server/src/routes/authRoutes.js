const express = require('express');
const controller = require('../controllers/authController');
const requireAuth = require('../middleware/auth');
const { requireJwt } = require('../middleware/auth');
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
// Account changes need the login token, never an API key.
router.get('/me/export', requireJwt, controller.exportMe);
router.put('/me', requireJwt, validators.profileBody, validate, controller.updateMe);
router.delete('/me', requireJwt, validators.deleteBody, validate, controller.deleteMe);
router.put(
  '/password',
  requireJwt,
  authLimiter,
  validators.passwordBody,
  validate,
  controller.changePassword
);

module.exports = router;

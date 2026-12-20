const express = require('express');
const { param } = require('express-validator');
const Service = require('../models/Service');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const validate = require('../middleware/validate');
const checkService = require('../services/checkService');

const router = express.Router();

// A cron job calls this URL when it finishes (GET or POST, no login: the token is the secret).
const ping = asyncHandler(async (req, res) => {
  const service = await Service.findOne({
    heartbeatToken: req.params.token,
    type: 'heartbeat',
  });
  if (!service) throw new ApiError(404, 'Unknown heartbeat');
  if (service.isActive) await checkService.recordHeartbeat(service);
  res.json({ success: true, data: { received: true } });
});

const tokenParam = param('token')
  .matches(/^[a-f0-9]{32}$/)
  .withMessage('Invalid heartbeat token');

router.get('/:token', tokenParam, validate, ping);
router.post('/:token', tokenParam, validate, ping);

module.exports = router;

const express = require('express');
const { param } = require('express-validator');
const asyncHandler = require('../utils/asyncHandler');
const validate = require('../middleware/validate');
const publicStatusService = require('../services/publicStatusService');

const router = express.Router();

router.get(
  '/status/:slug',
  param('slug')
    .matches(/^[a-z0-9]{10}$/)
    .withMessage('Invalid status page address'),
  validate,
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: await publicStatusService.getStatusPage(req.params.slug),
    });
  })
);

module.exports = router;

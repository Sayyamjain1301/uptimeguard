const express = require('express');
const { query } = require('express-validator');
const controller = require('../controllers/reportController');
const validate = require('../middleware/validate');

const router = express.Router();

const days = query('days')
  .optional()
  .isInt({ min: 1, max: 365 })
  .withMessage('Days must be 1-365');

router.get('/', days, validate, controller.getReport);
router.get(
  '/export',
  days,
  query('type')
    .optional()
    .isIn(['services', 'incidents'])
    .withMessage('Type must be services or incidents'),
  validate,
  controller.exportCsv
);

module.exports = router;

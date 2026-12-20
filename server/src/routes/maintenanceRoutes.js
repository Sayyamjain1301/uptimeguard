const express = require('express');
const { body } = require('express-validator');
const controller = require('../controllers/maintenanceController');
const validate = require('../middleware/validate');
const { idParam } = require('./validators/commonValidators');

const router = express.Router();
const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;

const createBody = [
  body('title')
    .isString()
    .withMessage('Title is required')
    .bail()
    .trim()
    .isLength({ min: 2, max: 80 })
    .withMessage('Title must be 2-80 characters'),
  body('startsAt').isISO8601().withMessage('Start must be a valid date').toDate(),
  body('endsAt')
    .isISO8601()
    .withMessage('End must be a valid date')
    .bail()
    .toDate()
    .custom((endsAt, { req }) => endsAt > req.body.startsAt)
    .withMessage('End must be after the start')
    .bail()
    .custom((endsAt, { req }) => endsAt - req.body.startsAt <= MAX_WINDOW_MS)
    .withMessage('A maintenance window can last at most 30 days')
    .bail()
    .custom((endsAt, { req }) => {
      // A repeating window must be shorter than its period, or occurrences would overlap.
      const limit = { daily: DAY_MS, weekly: 7 * DAY_MS }[req.body.repeat];
      return !limit || endsAt - req.body.startsAt < limit;
    })
    .withMessage(
      'A repeating window must be shorter than one day (daily) or one week (weekly)'
    ),
  body('repeat')
    .optional()
    .isIn(['none', 'daily', 'weekly'])
    .withMessage('Repeat must be none, daily or weekly'),
  body('services')
    .optional()
    .isArray({ max: 100 })
    .withMessage('Services must be a list'),
  body('services.*').isMongoId().withMessage('Invalid service id'),
];

router.get('/', controller.list);
router.post('/', createBody, validate, controller.create);
router.delete('/:id', idParam, validate, controller.remove);

module.exports = router;

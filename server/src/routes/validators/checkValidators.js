const { query } = require('express-validator');

const listChecksQuery = [
  query('limit')
    .optional()
    .isInt({ min: 1, max: 200 })
    .withMessage('Limit must be 1-200'),
  query('page').optional().isInt({ min: 1 }).withMessage('Page must be 1 or more'),
  query('status')
    .optional()
    .isIn(['UP', 'DOWN'])
    .withMessage('Status must be UP or DOWN'),
];

const uptimeQuery = [
  query('hours')
    .optional()
    .isInt({ min: 1, max: 720 })
    .withMessage('Hours must be 1-720'),
];

const historyQuery = [
  query('days').optional().isInt({ min: 1, max: 90 }).withMessage('Days must be 1-90'),
];

module.exports = { listChecksQuery, uptimeQuery, historyQuery };

const { query } = require('express-validator');

const pagination = [
  query('page').optional().isInt({ min: 1 }).withMessage('Page must be 1 or more'),
  query('limit')
    .optional()
    .isInt({ min: 1, max: 100 })
    .withMessage('Limit must be 1-100'),
];

module.exports = { pagination };

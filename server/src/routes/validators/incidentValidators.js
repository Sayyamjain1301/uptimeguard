const { body, query } = require('express-validator');
const { pagination } = require('./paginationValidators');

const listIncidentsQuery = [
  ...pagination,
  query('status')
    .optional()
    .isIn(['OPEN', 'RESOLVED'])
    .withMessage('Status must be OPEN or RESOLVED'),
  query('q')
    .optional()
    .isString()
    .isLength({ max: 60 })
    .withMessage('Search is too long'),
  query('service').optional().isMongoId().withMessage('Invalid service id'),
];

const noteBody = [
  body('text')
    .isString()
    .withMessage('Note text is required')
    .bail()
    .trim()
    .isLength({ min: 1, max: 500 })
    .withMessage('Note must be 1-500 characters'),
];

const updateBody = [
  body('status')
    .isIn(['investigating', 'identified', 'monitoring', 'resolved'])
    .withMessage('Status must be investigating, identified, monitoring or resolved'),
  body('message')
    .isString()
    .withMessage('Message is required')
    .bail()
    .trim()
    .isLength({ min: 1, max: 500 })
    .withMessage('Message must be 1-500 characters'),
];

const postmortemBody = [
  body('text')
    .isString()
    .withMessage('Postmortem text is required')
    .bail()
    .trim()
    .isLength({ max: 5000 })
    .withMessage('Postmortem must be at most 5000 characters'),
];

module.exports = { listIncidentsQuery, noteBody, updateBody, postmortemBody };

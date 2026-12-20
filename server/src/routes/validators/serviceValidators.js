const { body, query } = require('express-validator');
const Service = require('../../models/Service');
const { pagination } = require('./paginationValidators');
const { isHttpUrl, isPrivateUrl, allowPrivateUrls } = require('../../utils/urlSafety');

const urlRules = (chain) =>
  chain
    .isString()
    .withMessage('URL must be a string')
    .bail()
    .trim()
    .custom((value) => isHttpUrl(value))
    .withMessage('URL must be a valid http or https URL')
    .bail()
    .custom((value) => allowPrivateUrls() || !isPrivateUrl(value))
    .withMessage('Private, localhost and link-local addresses are not allowed');

// `required` is true for create (POST) and false for update (PUT, partial).
const serviceBody = (required) => {
  const field = (name) => {
    const chain = body(name);
    return required
      ? chain.exists({ values: 'null' }).withMessage(`${name} is required`).bail()
      : chain.optional();
  };
  return [
    field('name')
      .isString()
      .withMessage('Name must be a string')
      .bail()
      .trim()
      .isLength({ min: 2, max: 60 })
      .withMessage('Name must be 2-60 characters'),
    urlRules(field('url')),
    body('intervalMinutes')
      .optional()
      .isIn(Service.INTERVALS)
      .withMessage(`Interval must be one of ${Service.INTERVALS.join(', ')}`)
      .bail()
      .toInt(),
    body('expectedStatus')
      .optional()
      .isInt({ min: 100, max: 599 })
      .withMessage('Expected status must be between 100 and 599')
      .bail()
      .toInt(),
    body('timeoutSeconds')
      .optional()
      .isInt({ min: 1, max: 30 })
      .withMessage('Timeout must be between 1 and 30 seconds')
      .bail()
      .toInt(),
    body('isActive')
      .optional()
      .isBoolean({ strict: true })
      .withMessage('isActive must be true or false'),
    body('isPublic')
      .optional()
      .isBoolean({ strict: true })
      .withMessage('isPublic must be true or false'),
    body('failureThreshold')
      .optional()
      .isInt({ min: 1, max: 5 })
      .withMessage('Failure threshold must be between 1 and 5')
      .bail()
      .toInt(),
    body('alertEmail')
      .optional({ values: 'falsy' })
      .isEmail()
      .withMessage('Alert email must be a valid email'),
    body('alertWebhookUrl')
      .optional({ values: 'falsy' })
      .custom((value) => isHttpUrl(value))
      .withMessage('Webhook must be a valid http or https URL')
      .bail()
      .custom((value) => allowPrivateUrls() || !isPrivateUrl(value))
      .withMessage('Private, localhost and link-local addresses are not allowed'),
  ];
};

const listQuery = [
  ...pagination,
  query('status')
    .optional()
    .isIn(['UP', 'DOWN', 'UNKNOWN'])
    .withMessage('Status must be UP, DOWN or UNKNOWN'),
  query('search')
    .optional()
    .isString()
    .isLength({ max: 100 })
    .withMessage('Search is too long'),
];

module.exports = {
  createService: serviceBody(true),
  updateService: serviceBody(false),
  listQuery,
};

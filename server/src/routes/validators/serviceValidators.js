const { body, query } = require('express-validator');
const Service = require('../../models/Service');
const { isHttpUrl, isPrivateUrl, allowPrivateUrls } = require('../../utils/urlSafety');
const { pagination } = require('./paginationValidators');

const FORBIDDEN_HEADERS = ['host', 'content-length', 'transfer-encoding', 'connection'];
const TAG_PATTERN = /^[a-z0-9][a-z0-9 _-]{1,19}$/i;

// The target (URL / tcp://host:port) is checked in the controller because the rule depends on
// the monitor type. Here we only check the basic shape.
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
    body('url')
      .optional({ values: 'null' })
      .isString()
      .withMessage('URL must be a string')
      .bail()
      .isLength({ max: 2048 })
      .withMessage('URL is too long'),
    body('type')
      .optional()
      .isIn(['http', 'tcp', 'heartbeat'])
      .withMessage('Type must be http, tcp or heartbeat'),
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
    body('method')
      .optional()
      .isIn(['GET', 'HEAD', 'POST'])
      .withMessage('Method must be GET, HEAD or POST'),
    body('requestHeaders')
      .optional()
      .isArray({ max: 5 })
      .withMessage('Use at most 5 request headers'),
    body('requestHeaders.*.name')
      .matches(/^[A-Za-z0-9-]{1,60}$/)
      .withMessage('Header names may only contain letters, digits and dashes')
      .bail()
      .custom((value) => !FORBIDDEN_HEADERS.includes(value.toLowerCase()))
      .withMessage('This header cannot be set'),
    body('requestHeaders.*.value')
      .isString()
      .withMessage('Header value must be text')
      .bail()
      .matches(/^[^\r\n]{0,300}$/)
      .withMessage('Header value must be one line of at most 300 characters'),
    body('requestBody')
      .optional()
      .isString()
      .isLength({ max: 1000 })
      .withMessage('Request body must be at most 1000 characters'),
    body('keyword')
      .optional()
      .isString()
      .isLength({ max: 100 })
      .withMessage('Keyword must be at most 100 characters'),
    body('keywordMode')
      .optional()
      .isIn(['', 'contains', 'absent'])
      .withMessage('Keyword mode must be contains or absent'),
    body('slowThresholdMs')
      .optional({ values: 'null' })
      .isInt({ min: 50, max: 60000 })
      .withMessage('Slow threshold must be between 50 and 60000 ms')
      .bail()
      .toInt(),
    body('runbookUrl')
      .optional({ values: 'falsy' })
      .custom((value) => isHttpUrl(value))
      .withMessage('Runbook must be a valid http or https URL')
      .bail()
      .isLength({ max: 500 })
      .withMessage('Runbook URL is too long'),
    body('group')
      .optional()
      .isString()
      .trim()
      .isLength({ max: 30 })
      .withMessage('Group must be at most 30 characters'),
    body('quietHoursStart')
      .optional({ values: 'null' })
      .isInt({ min: 0, max: 23 })
      .withMessage('Quiet hours start must be an hour from 0 to 23')
      .bail()
      .toInt(),
    body('quietHoursEnd')
      .optional({ values: 'null' })
      .isInt({ min: 0, max: 23 })
      .withMessage('Quiet hours end must be an hour from 0 to 23')
      .bail()
      .toInt(),
    body('tags').optional().isArray({ max: 5 }).withMessage('Use at most 5 tags'),
    body('tags.*')
      .isString()
      .trim()
      .matches(TAG_PATTERN)
      .withMessage(
        'Tags are 2-20 characters: letters, digits, spaces, dashes or underscores'
      )
      .customSanitizer((value) => value.toLowerCase()),
    body('alertEmail')
      .optional({ values: 'falsy' })
      .isEmail()
      .withMessage('Alert email must be a valid email'),
    body('alertWebhookType')
      .optional()
      .isIn(['generic', 'slack', 'discord', 'teams', 'telegram'])
      .withMessage('Webhook format must be generic, slack, discord, teams or telegram'),
    body('webhookSecret')
      .optional()
      .isString()
      .isLength({ max: 100 })
      .withMessage('Signing secret must be at most 100 characters'),
    body('escalationMinutes')
      .optional()
      .isInt({ min: 0, max: 240 })
      .withMessage('Escalation must be 0 (off) to 240 minutes')
      .bail()
      .toInt(),
    body('reminderMinutes')
      .optional()
      .custom(
        (value) => value === 0 || (Number.isInteger(value) && value >= 5 && value <= 1440)
      )
      .withMessage('Reminders must be off (0) or every 5 to 1440 minutes'),
    body('slaTargetPercent')
      .optional({ values: 'null' })
      .isFloat({ min: 90, max: 100 })
      .withMessage('SLA target must be between 90 and 100 percent')
      .bail()
      .toFloat(),
    body('escalationEmail')
      .optional({ values: 'falsy' })
      .isEmail()
      .withMessage('Escalation email must be a valid email'),
    body('escalationWebhookUrl')
      .optional({ values: 'falsy' })
      .custom((value) => isHttpUrl(value))
      .withMessage('Webhook must be a valid http or https URL')
      .bail()
      .custom((value) => allowPrivateUrls() || !isPrivateUrl(value))
      .withMessage('Private, localhost and link-local addresses are not allowed'),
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
  query('tag').optional().isString().isLength({ max: 20 }).withMessage('Tag is too long'),
  query('sort')
    .optional()
    .isIn(['newest', 'oldest', 'name', 'status'])
    .withMessage('Sort must be newest, oldest, name or status'),
];

const snoozeBody = [
  body('minutes')
    .isInt({ min: 0, max: 10080 })
    .withMessage('Minutes must be 0 (clear) to 10080 (one week)')
    .bail()
    .toInt(),
];

const bulkBody = [
  body('action')
    .isIn(['pause', 'resume', 'delete', 'tag', 'untag'])
    .withMessage('Action must be pause, resume, delete, tag or untag'),
  body('tag')
    .if(body('action').isIn(['tag', 'untag']))
    .isString()
    .trim()
    .matches(TAG_PATTERN)
    .withMessage(
      'Tags are 2-20 characters: letters, digits, spaces, dashes or underscores'
    )
    .customSanitizer((value) => value.toLowerCase()),
  body('ids')
    .isArray({ min: 1, max: 100 })
    .withMessage('Select between 1 and 100 services'),
  body('ids.*').isMongoId().withMessage('Invalid service id'),
];

const importBody = [
  body('services')
    .isArray({ min: 1, max: 50 })
    .withMessage('Import between 1 and 50 services at a time'),
];

module.exports = {
  createService: serviceBody(true),
  updateService: serviceBody(false),
  listQuery,
  bulkBody,
  snoozeBody,
  importBody,
};

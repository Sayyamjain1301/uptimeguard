const { body } = require('express-validator');

const email = body('email')
  .isString()
  .withMessage('Email is required')
  .bail()
  .trim()
  .isEmail()
  .withMessage('Enter a valid email')
  .bail()
  .isLength({ max: 120 })
  .withMessage('Email is too long');

const registerBody = [
  body('name')
    .isString()
    .withMessage('Name is required')
    .bail()
    .trim()
    .isLength({ min: 2, max: 60 })
    .withMessage('Name must be 2-60 characters'),
  email,
  body('password')
    .isString()
    .withMessage('Password is required')
    .bail()
    .isLength({ min: 8, max: 72 })
    .withMessage('Password must be 8-72 characters'),
];

const loginBody = [
  email,
  body('password').isString().notEmpty().withMessage('Password is required'),
  body('code')
    .optional()
    .isString()
    .matches(/^\d{6}$/)
    .withMessage('Enter the 6 digit code from your authenticator app'),
];

const codeBody = [
  body('code')
    .isString()
    .matches(/^\d{6}$/)
    .withMessage('Enter the 6 digit code from your authenticator app'),
];

const disableTwoFactorBody = [
  body('password').isString().notEmpty().withMessage('Enter your password'),
  ...codeBody,
];

const profileBody = [
  body('name')
    .optional()
    .isString()
    .trim()
    .isLength({ min: 2, max: 60 })
    .withMessage('Name must be 2-60 characters'),
  body('statusTitle')
    .optional()
    .isString()
    .trim()
    .isLength({ max: 80 })
    .withMessage('Status page title must be at most 80 characters'),
  body('statusDescription')
    .optional()
    .isString()
    .trim()
    .isLength({ max: 300 })
    .withMessage('Description must be at most 300 characters'),
  body('statusAnnouncement')
    .optional()
    .isString()
    .trim()
    .isLength({ max: 300 })
    .withMessage('Announcement must be at most 300 characters'),
  body('statusAccent')
    .optional()
    .isString()
    .trim()
    .matches(/^(#[0-9a-fA-F]{6})?$/)
    .withMessage('Colour must look like #4f46e5, or be empty'),
  body('weeklyDigest')
    .optional()
    .isBoolean({ strict: true })
    .withMessage('weeklyDigest must be true or false'),
  body('statusSlug')
    .optional()
    .isString()
    .trim()
    .matches(/^[a-z0-9][a-z0-9-]{2,29}$/)
    .withMessage(
      'Use 3-30 lowercase letters, digits or dashes, starting with a letter or digit'
    ),
];

const passwordBody = [
  body('currentPassword')
    .isString()
    .notEmpty()
    .withMessage('Enter your current password'),
  body('newPassword')
    .isString()
    .withMessage('New password is required')
    .bail()
    .isLength({ min: 8, max: 72 })
    .withMessage('Password must be 8-72 characters'),
];

const deleteBody = [
  body('password').isString().notEmpty().withMessage('Enter your password'),
];

module.exports = {
  codeBody,
  disableTwoFactorBody,
  registerBody,
  loginBody,
  profileBody,
  passwordBody,
  deleteBody,
};

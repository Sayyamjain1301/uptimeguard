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
];

module.exports = { registerBody, loginBody };

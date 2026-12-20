const express = require('express');
const { body } = require('express-validator');
const controller = require('../controllers/apiKeyController');
const validate = require('../middleware/validate');
const { idParam } = require('./validators/commonValidators');

const router = express.Router();

const nameBody = [
  body('name')
    .isString()
    .withMessage('Name is required')
    .bail()
    .trim()
    .isLength({ min: 2, max: 40 })
    .withMessage('Name must be 2-40 characters'),
];

router.get('/', controller.list);
router.post('/', nameBody, validate, controller.create);
router.delete('/:id', idParam, validate, controller.remove);

module.exports = router;

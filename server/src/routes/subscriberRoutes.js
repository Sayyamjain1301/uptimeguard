const express = require('express');
const controller = require('../controllers/subscriberController');
const validate = require('../middleware/validate');
const { idParam } = require('./validators/commonValidators');

const router = express.Router();

router.get('/', controller.list);
router.delete('/:id', idParam, validate, controller.remove);

module.exports = router;

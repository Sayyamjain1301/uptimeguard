const express = require('express');
const controller = require('../controllers/auditController');
const validate = require('../middleware/validate');
const { pagination } = require('./validators/paginationValidators');

const router = express.Router();

router.get('/', pagination, validate, controller.list);

module.exports = router;

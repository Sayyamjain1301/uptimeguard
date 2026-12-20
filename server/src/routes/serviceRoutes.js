const express = require('express');
const controller = require('../controllers/serviceController');
const checkController = require('../controllers/checkController');
const validate = require('../middleware/validate');
const { idParam } = require('./validators/commonValidators');
const validators = require('./validators/serviceValidators');
const checkValidators = require('./validators/checkValidators');

const router = express.Router();

router.get('/', validators.listQuery, validate, controller.listServices);
router.get('/tags', controller.listTags);
router.get('/export', controller.exportServices);
router.post('/import', validators.importBody, validate, controller.importServices);
router.post('/bulk', validators.bulkBody, validate, controller.bulkAction);
router.post('/', validators.createService, validate, controller.createService);
router.get('/:id', idParam, validate, controller.getService);
router.put('/:id', idParam, validators.updateService, validate, controller.updateService);
router.delete('/:id', idParam, validate, controller.deleteService);
router.post('/:id/snooze', idParam, validators.snoozeBody, validate, controller.snooze);
router.post('/:id/test-alert', idParam, validate, controller.testAlert);
router.post('/:id/check', idParam, validate, checkController.runCheck);
router.get(
  '/:id/checks',
  idParam,
  checkValidators.listChecksQuery,
  validate,
  checkController.listChecks
);
router.get(
  '/:id/uptime',
  idParam,
  checkValidators.uptimeQuery,
  validate,
  checkController.getUptime
);
router.get(
  '/:id/uptime-history',
  idParam,
  checkValidators.historyQuery,
  validate,
  checkController.getUptimeHistory
);

module.exports = router;

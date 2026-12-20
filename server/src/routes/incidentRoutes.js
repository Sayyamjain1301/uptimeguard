const express = require('express');
const controller = require('../controllers/incidentController');
const validate = require('../middleware/validate');
const { idParam } = require('./validators/commonValidators');
const validators = require('./validators/incidentValidators');

const router = express.Router();

router.get('/', validators.listIncidentsQuery, validate, controller.listIncidents);
router.get('/:id', idParam, validate, controller.getIncident);
router.post('/:id/notes', idParam, validators.noteBody, validate, controller.addNote);
router.put(
  '/:id/postmortem',
  idParam,
  validators.postmortemBody,
  validate,
  controller.setPostmortem
);
router.post('/:id/acknowledge', idParam, validate, controller.acknowledge);
router.post(
  '/:id/updates',
  idParam,
  validators.updateBody,
  validate,
  controller.addUpdate
);

module.exports = router;

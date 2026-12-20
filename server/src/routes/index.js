const express = require('express');
const serviceRoutes = require('./serviceRoutes');
const incidentRoutes = require('./incidentRoutes');
const dashboardRoutes = require('./dashboardRoutes');

const router = express.Router();

router.use('/services', serviceRoutes);
router.use('/incidents', incidentRoutes);
router.use('/dashboard', dashboardRoutes);

module.exports = router;

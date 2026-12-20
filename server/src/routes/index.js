const express = require('express');
const authRoutes = require('./authRoutes');
const serviceRoutes = require('./serviceRoutes');
const incidentRoutes = require('./incidentRoutes');
const dashboardRoutes = require('./dashboardRoutes');
const requireAuth = require('../middleware/auth');

const router = express.Router();

router.use('/auth', authRoutes);
// Everything below needs a valid login token.
router.use('/services', requireAuth, serviceRoutes);
router.use('/incidents', requireAuth, incidentRoutes);
router.use('/dashboard', requireAuth, dashboardRoutes);

module.exports = router;

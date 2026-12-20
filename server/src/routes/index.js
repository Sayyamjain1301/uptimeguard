const express = require('express');
const authRoutes = require('./authRoutes');
const serviceRoutes = require('./serviceRoutes');
const incidentRoutes = require('./incidentRoutes');
const dashboardRoutes = require('./dashboardRoutes');
const publicRoutes = require('./publicRoutes');
const requireAuth = require('../middleware/auth');

const router = express.Router();

router.use('/auth', authRoutes);
// Public status pages need no login.
router.use('/public', publicRoutes);
// Everything below needs a valid login token.
router.use('/services', requireAuth, serviceRoutes);
router.use('/incidents', requireAuth, incidentRoutes);
router.use('/dashboard', requireAuth, dashboardRoutes);

module.exports = router;

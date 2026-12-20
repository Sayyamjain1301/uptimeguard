const express = require('express');
const authRoutes = require('./authRoutes');
const serviceRoutes = require('./serviceRoutes');
const incidentRoutes = require('./incidentRoutes');
const dashboardRoutes = require('./dashboardRoutes');
const maintenanceRoutes = require('./maintenanceRoutes');
const reportRoutes = require('./reportRoutes');
const apiKeyRoutes = require('./apiKeyRoutes');
const auditRoutes = require('./auditRoutes');
const subscriberRoutes = require('./subscriberRoutes');
const heartbeatRoutes = require('./heartbeatRoutes');
const publicRoutes = require('./publicRoutes');
const requireAuth = require('../middleware/auth');
const { requireJwt } = require('../middleware/auth');

const router = express.Router();

router.use('/auth', authRoutes);
// Public: status pages, and heartbeat pings (the token in the URL is the secret).
router.use('/public', publicRoutes);
router.use('/heartbeat', heartbeatRoutes);
// Everything below needs a login token or an API key.
router.use('/services', requireAuth, serviceRoutes);
router.use('/incidents', requireAuth, incidentRoutes);
router.use('/dashboard', requireAuth, dashboardRoutes);
router.use('/maintenance', requireAuth, maintenanceRoutes);
router.use('/reports', requireAuth, reportRoutes);
router.use('/audit', requireAuth, auditRoutes);
router.use('/subscribers', requireAuth, subscriberRoutes);
// API keys can only be managed with a login token, never with an API key.
router.use('/api-keys', requireJwt, apiKeyRoutes);

module.exports = router;

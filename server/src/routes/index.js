const express = require('express');
const serviceRoutes = require('./serviceRoutes');

const router = express.Router();

router.use('/services', serviceRoutes);

module.exports = router;

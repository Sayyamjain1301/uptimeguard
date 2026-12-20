const express = require('express');
const { body, param } = require('express-validator');
const asyncHandler = require('../utils/asyncHandler');
const validate = require('../middleware/validate');
const { subscribeLimiter } = require('../middleware/rateLimit');
const publicStatusService = require('../services/publicStatusService');
const subscriberService = require('../services/subscriberService');

const router = express.Router();

const slug = param('slug')
  .matches(/^[a-z0-9][a-z0-9-]{2,29}$/)
  .withMessage('Invalid status page address');
const token = param('token')
  .matches(/^[a-f0-9]{40}$/)
  .withMessage('Invalid link');

router.get(
  '/status/:slug',
  slug,
  validate,
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: await publicStatusService.getStatusPage(req.params.slug),
    });
  })
);

router.get(
  '/status/:slug/rss',
  slug,
  validate,
  asyncHandler(async (req, res) => {
    const siteUrl = (process.env.CLIENT_ORIGIN || 'http://localhost:5173').replace(
      /\/$/,
      ''
    );
    const feed = await publicStatusService.getRssFeed(req.params.slug, siteUrl);
    res.type('application/rss+xml; charset=utf-8').send(feed);
  })
);

// Small SVG badge for READMEs and websites. Other sites must be allowed to embed it.
router.get(
  '/status/:slug/badge.svg',
  slug,
  validate,
  asyncHandler(async (req, res) => {
    const svg = await publicStatusService.getBadge(req.params.slug);
    res.set('Cross-Origin-Resource-Policy', 'cross-origin');
    res.set('Cache-Control', 'public, max-age=60');
    res.type('image/svg+xml').send(svg);
  })
);

router.get(
  '/status/:slug/incidents/:id',
  slug,
  param('id').isMongoId().withMessage('Invalid incident id'),
  validate,
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      data: await publicStatusService.getPublicIncident(req.params.slug, req.params.id),
    });
  })
);

router.post(
  '/status/:slug/subscribe',
  subscribeLimiter,
  slug,
  body('email')
    .isString()
    .trim()
    .isEmail()
    .withMessage('Enter a valid email')
    .isLength({ max: 120 }),
  validate,
  asyncHandler(async (req, res) => {
    await subscriberService.subscribe(req.params.slug, req.body.email);
    res.json({
      success: true,
      data: { message: 'Check your inbox to confirm your subscription' },
    });
  })
);

router.post(
  '/subscribe/confirm/:token',
  token,
  validate,
  asyncHandler(async (req, res) => {
    res.json({ success: true, data: await subscriberService.confirm(req.params.token) });
  })
);

router.post(
  '/unsubscribe/:token',
  token,
  validate,
  asyncHandler(async (req, res) => {
    await subscriberService.unsubscribe(req.params.token);
    res.json({ success: true, data: { unsubscribed: true } });
  })
);

module.exports = router;

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const swaggerUi = require('swagger-ui-express');
const openapi = require('./docs/openapi');
const routes = require('./routes');
const { apiLimiter } = require('./middleware/rateLimit');
const notFound = require('./middleware/notFound');
const errorHandler = require('./middleware/errorHandler');

const app = express();

// Behind a reverse proxy (nginx, a load balancer) set TRUST_PROXY to the number of proxies so
// req.ip and the rate limiter see the real client address instead of the proxy.
if (process.env.TRUST_PROXY) app.set('trust proxy', Number(process.env.TRUST_PROXY));

app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_ORIGIN || 'http://localhost:5173' }));
// Importing settings sends many services at once, so that one route may carry a bigger body.
app.use('/api/services/import', express.json({ limit: '200kb' }));
app.use(express.json({ limit: '10kb' }));
if (process.env.NODE_ENV !== 'test') app.use(morgan('combined'));

app.get('/health', (_req, res) => {
  res.json({ success: true, data: { status: 'ok', uptime: process.uptime() } });
});

// Swagger UI needs inline scripts, so drop the strict CSP header for the docs page only.
const allowInlineScripts = (_req, res, next) => {
  res.removeHeader('Content-Security-Policy');
  next();
};
app.get('/api/openapi.json', (_req, res) => res.json(openapi));
app.use('/api/docs', allowInlineScripts, swaggerUi.serve, swaggerUi.setup(openapi));

app.use('/api', apiLimiter, routes);
app.use(notFound);
app.use(errorHandler);

module.exports = app;

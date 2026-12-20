// OpenAPI 3 description of the API, shown by Swagger UI at /api/docs.
const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
const idParam = { name: 'id', in: 'path', required: true, schema: { type: 'string' } };
const query = (name, schema, description) => ({ name, in: 'query', schema, description });
const paging = [
  query('page', { type: 'integer', minimum: 1 }, 'Page number (default 1)'),
  query(
    'limit',
    { type: 'integer', minimum: 1, maximum: 100 },
    'Items per page (default 20)'
  ),
];
const json = (schema) => ({ content: { 'application/json': { schema } } });
const ok = (description, schema) => ({ description, ...(schema ? json(schema) : {}) });
const secured = [{ bearerAuth: [] }];
const errors = {
  400: ok('Validation error', ref('Error')),
  401: ok('Missing or invalid token', ref('Error')),
  404: ok('Not found', ref('Error')),
};

const openapi = {
  openapi: '3.0.3',
  info: {
    title: 'UptimeGuard API',
    version: '1.0.0',
    description:
      'Monitor websites and APIs, record checks and track incidents. ' +
      'Every success response is `{ success: true, data, meta? }`; every error is `{ success: false, message, errors }`.',
  },
  servers: [{ url: '/' }],
  tags: [
    { name: 'Auth' },
    { name: 'Services' },
    { name: 'Incidents' },
    { name: 'Dashboard' },
    { name: 'Public' },
    { name: 'Maintenance' },
    { name: 'Reports' },
    { name: 'API keys' },
    { name: 'Heartbeat' },
    { name: 'Account' },
    { name: 'Subscribers' },
    { name: 'Audit' },
  ],
  components: {
    securitySchemes: {
      bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' },
    },
    schemas: {
      Error: {
        type: 'object',
        properties: {
          success: { type: 'boolean', example: false },
          message: { type: 'string' },
          errors: {
            type: 'array',
            items: {
              type: 'object',
              properties: { field: { type: 'string' }, message: { type: 'string' } },
            },
          },
        },
      },
      Credentials: {
        type: 'object',
        required: ['email', 'password'],
        properties: {
          email: { type: 'string' },
          password: { type: 'string', minLength: 8 },
        },
      },
      Register: {
        type: 'object',
        required: ['name', 'email', 'password'],
        properties: {
          name: { type: 'string' },
          email: { type: 'string' },
          password: { type: 'string', minLength: 8, maxLength: 72 },
        },
      },
      ServiceInput: {
        type: 'object',
        required: ['name', 'url'],
        properties: {
          name: { type: 'string', minLength: 2, maxLength: 60 },
          url: { type: 'string', example: 'https://example.com/health' },
          intervalMinutes: { type: 'integer', enum: [1, 5, 10, 15, 30, 60], default: 5 },
          expectedStatus: { type: 'integer', default: 200 },
          timeoutSeconds: { type: 'integer', minimum: 1, maximum: 30, default: 10 },
          isActive: { type: 'boolean', default: true },
          failureThreshold: { type: 'integer', minimum: 1, maximum: 5, default: 1 },
          alertWebhookUrl: { type: 'string' },
          alertEmail: { type: 'string' },
          isPublic: { type: 'boolean', default: false },
          type: {
            type: 'string',
            enum: ['http', 'tcp', 'heartbeat'],
            default: 'http',
            description:
              'Cannot be changed after creating. tcp uses url tcp://host:port. heartbeat needs no url.',
          },
          method: { type: 'string', enum: ['GET', 'HEAD', 'POST'], default: 'GET' },
          requestHeaders: {
            type: 'array',
            maxItems: 5,
            items: {
              type: 'object',
              properties: { name: { type: 'string' }, value: { type: 'string' } },
            },
          },
          requestBody: { type: 'string', maxLength: 1000 },
          keyword: { type: 'string', maxLength: 100 },
          keywordMode: { type: 'string', enum: ['', 'contains', 'absent'] },
          slowThresholdMs: {
            type: 'integer',
            minimum: 50,
            maximum: 60000,
            nullable: true,
          },
          tags: { type: 'array', maxItems: 5, items: { type: 'string' } },
          alertWebhookType: {
            type: 'string',
            enum: ['generic', 'slack', 'discord', 'teams', 'telegram'],
            default: 'generic',
          },
          webhookSecret: {
            type: 'string',
            writeOnly: true,
            description:
              'Signs webhook bodies with HMAC-SHA256 (X-UptimeGuard-Signature). Never returned.',
          },
          escalationMinutes: { type: 'integer', minimum: 0, maximum: 240, default: 0 },
          escalationWebhookUrl: { type: 'string' },
          escalationEmail: { type: 'string' },
          reminderMinutes: { type: 'integer', description: '0 (off) or 5 to 1440' },
          slaTargetPercent: { type: 'number', minimum: 90, maximum: 100, nullable: true },
        },
      },
      Service: {
        allOf: [
          ref('ServiceInput'),
          {
            type: 'object',
            properties: {
              _id: { type: 'string' },
              currentStatus: { type: 'string', enum: ['UP', 'DOWN', 'UNKNOWN'] },
              lastCheckedAt: { type: 'string', format: 'date-time', nullable: true },
              lastResponseTimeMs: { type: 'integer', nullable: true },
              sslExpiresAt: { type: 'string', format: 'date-time', nullable: true },
            },
          },
        ],
      },
      Check: {
        type: 'object',
        properties: {
          status: { type: 'string', enum: ['UP', 'DOWN'] },
          statusCode: { type: 'integer', nullable: true },
          responseTimeMs: { type: 'integer', nullable: true },
          error: { type: 'string', nullable: true },
          checkedAt: { type: 'string', format: 'date-time' },
        },
      },
      Incident: {
        type: 'object',
        properties: {
          _id: { type: 'string' },
          status: { type: 'string', enum: ['OPEN', 'RESOLVED'] },
          startedAt: { type: 'string', format: 'date-time' },
          resolvedAt: { type: 'string', format: 'date-time', nullable: true },
          durationSeconds: { type: 'integer', nullable: true },
          reason: { type: 'string' },
          notes: {
            type: 'array',
            items: {
              type: 'object',
              properties: { text: { type: 'string' }, createdAt: { type: 'string' } },
            },
          },
        },
      },
    },
  },
  paths: {
    '/health': {
      get: { summary: 'Health check', responses: { 200: ok('Service is running') } },
    },
    '/api/auth/register': {
      post: {
        tags: ['Auth'],
        summary: 'Create an account',
        requestBody: { required: true, ...json(ref('Register')) },
        responses: {
          201: ok('Account created, returns user and token'),
          409: ok('Email taken'),
        },
      },
    },
    '/api/auth/login': {
      post: {
        tags: ['Auth'],
        summary: 'Log in',
        requestBody: { required: true, ...json(ref('Credentials')) },
        responses: {
          200: ok('Returns user and token'),
          401: ok('Wrong email or password'),
        },
      },
    },
    '/api/auth/me': {
      get: {
        tags: ['Auth'],
        summary: 'Current user',
        security: secured,
        responses: { 200: ok('The logged-in user'), 401: errors[401] },
      },
      put: {
        tags: ['Account'],
        summary: 'Update your name and the title/description of your public status page',
        security: secured,
        requestBody: {
          required: true,
          ...json({
            type: 'object',
            properties: {
              name: { type: 'string' },
              statusTitle: { type: 'string', maxLength: 80 },
              statusDescription: { type: 'string', maxLength: 300 },
            },
          }),
        },
        responses: { 200: ok('The updated user'), 400: errors[400] },
      },
      delete: {
        tags: ['Account'],
        summary: 'Delete your account and all its data. Needs your password.',
        security: secured,
        requestBody: {
          required: true,
          ...json({
            type: 'object',
            required: ['password'],
            properties: { password: { type: 'string' } },
          }),
        },
        responses: { 200: ok('Deleted'), 400: errors[400] },
      },
    },
    '/api/services': {
      get: {
        tags: ['Services'],
        summary: 'List your services',
        security: secured,
        parameters: [
          ...paging,
          query('status', { type: 'string', enum: ['UP', 'DOWN', 'UNKNOWN'] }),
          query('search', { type: 'string' }, 'Match on name'),
          query(
            'sort',
            { type: 'string', enum: ['newest', 'oldest', 'name', 'status'] },
            'Order of the list'
          ),
        ],
        responses: { 200: ok('Services and paging meta'), 401: errors[401] },
      },
      post: {
        tags: ['Services'],
        summary: 'Create a service',
        security: secured,
        requestBody: { required: true, ...json(ref('ServiceInput')) },
        responses: {
          201: ok('Created', ref('Service')),
          400: errors[400],
          409: ok('Duplicate URL'),
        },
      },
    },
    '/api/services/{id}': {
      get: {
        tags: ['Services'],
        summary: 'Get one service',
        security: secured,
        parameters: [idParam],
        responses: { 200: ok('The service', ref('Service')), 404: errors[404] },
      },
      put: {
        tags: ['Services'],
        summary: 'Update a service (partial)',
        security: secured,
        parameters: [idParam],
        requestBody: { required: true, ...json(ref('ServiceInput')) },
        responses: {
          200: ok('Updated', ref('Service')),
          400: errors[400],
          404: errors[404],
        },
      },
      delete: {
        tags: ['Services'],
        summary: 'Delete a service with its checks and incidents',
        security: secured,
        parameters: [idParam],
        responses: { 200: ok('Deleted'), 404: errors[404] },
      },
    },
    '/api/services/{id}/check': {
      post: {
        tags: ['Services'],
        summary: 'Run a check now',
        security: secured,
        parameters: [idParam],
        responses: { 201: ok('The check and the updated service'), 404: errors[404] },
      },
    },
    '/api/services/{id}/checks': {
      get: {
        tags: ['Services'],
        summary: 'Recent checks, newest first',
        security: secured,
        parameters: [
          idParam,
          query('limit', { type: 'integer', minimum: 1, maximum: 200 }),
        ],
        responses: { 200: ok('Checks', { type: 'array', items: ref('Check') }) },
      },
    },
    '/api/services/{id}/uptime': {
      get: {
        tags: ['Services'],
        summary: 'Uptime % and average response time',
        security: secured,
        parameters: [
          idParam,
          query('hours', { type: 'integer', minimum: 1, maximum: 720 }),
        ],
        responses: { 200: ok('Uptime stats (null when there are no checks)') },
      },
    },
    '/api/services/{id}/uptime-history': {
      get: {
        tags: ['Services'],
        summary: 'Uptime per day (oldest first)',
        security: secured,
        parameters: [
          idParam,
          query('days', { type: 'integer', minimum: 1, maximum: 90 }),
        ],
        responses: { 200: ok('One entry per UTC day') },
      },
    },
    '/api/incidents': {
      get: {
        tags: ['Incidents'],
        summary: 'List incidents of your services',
        security: secured,
        parameters: [
          ...paging,
          query('status', { type: 'string', enum: ['OPEN', 'RESOLVED'] }),
          query('service', { type: 'string' }, 'Service id'),
        ],
        responses: { 200: ok('Incidents and paging meta') },
      },
    },
    '/api/incidents/{id}': {
      get: {
        tags: ['Incidents'],
        summary: 'Get one incident',
        security: secured,
        parameters: [idParam],
        responses: { 200: ok('The incident', ref('Incident')), 404: errors[404] },
      },
    },
    '/api/incidents/{id}/notes': {
      post: {
        tags: ['Incidents'],
        summary: 'Add a note',
        security: secured,
        parameters: [idParam],
        requestBody: {
          required: true,
          ...json({
            type: 'object',
            required: ['text'],
            properties: { text: { type: 'string', minLength: 1, maxLength: 500 } },
          }),
        },
        responses: {
          201: ok('Incident with the new note'),
          400: errors[400],
          404: errors[404],
        },
      },
    },
    '/api/services/{id}/test-alert': {
      post: {
        tags: ['Services'],
        summary:
          'Send a test alert through the webhook and email and report what happened',
        security: secured,
        parameters: [idParam],
        responses: {
          200: ok('One result per channel: { channel, ok, skipped?, message }'),
          404: errors[404],
        },
      },
    },
    '/api/incidents/{id}/acknowledge': {
      post: {
        tags: ['Incidents'],
        summary: 'Acknowledge an open incident (stops escalation and reminders)',
        security: secured,
        parameters: [idParam],
        responses: {
          200: ok('The incident'),
          404: errors[404],
          409: ok('Already acknowledged or resolved'),
        },
      },
    },
    '/api/auth/password': {
      put: {
        tags: ['Account'],
        summary: 'Change password. Signs out every older token. Login token only.',
        security: secured,
        requestBody: {
          required: true,
          ...json({
            type: 'object',
            required: ['currentPassword', 'newPassword'],
            properties: {
              currentPassword: { type: 'string' },
              newPassword: { type: 'string', minLength: 8 },
            },
          }),
        },
        responses: { 200: ok('{ user, token } with a fresh token'), 400: errors[400] },
      },
    },
    '/api/services/bulk': {
      post: {
        tags: ['Services'],
        summary: 'Pause, resume or delete up to 100 services at once',
        security: secured,
        requestBody: {
          required: true,
          ...json({
            type: 'object',
            required: ['action', 'ids'],
            properties: {
              action: { type: 'string', enum: ['pause', 'resume', 'delete'] },
              ids: { type: 'array', items: { type: 'string' } },
            },
          }),
        },
        responses: { 200: ok('{ action, affected }'), 400: errors[400] },
      },
    },
    '/api/services/export': {
      get: {
        tags: ['Services'],
        summary: 'Download your monitor settings as JSON (no secrets, no history)',
        security: secured,
        responses: { 200: ok('{ version, exportedAt, services }'), 401: errors[401] },
      },
    },
    '/api/services/import': {
      post: {
        tags: ['Services'],
        summary:
          'Create monitors from an export file. Invalid or duplicate rows are skipped and reported.',
        security: secured,
        requestBody: {
          required: true,
          ...json({
            type: 'object',
            required: ['services'],
            properties: { services: { type: 'array', items: { type: 'object' } } },
          }),
        },
        responses: {
          201: ok('{ created, skipped: [{ name, reason }] }'),
          400: errors[400],
        },
      },
    },
    '/api/incidents/{id}/postmortem': {
      put: {
        tags: ['Incidents'],
        summary:
          'Write or clear the postmortem of a resolved incident (shown on the status page)',
        security: secured,
        parameters: [idParam],
        requestBody: {
          required: true,
          ...json({
            type: 'object',
            required: ['text'],
            properties: { text: { type: 'string', maxLength: 5000 } },
          }),
        },
        responses: { 200: ok('The incident'), 409: ok('The incident is still open') },
      },
    },
    '/api/public/status/{slug}/rss': {
      get: {
        tags: ['Public'],
        summary: 'RSS 2.0 feed of recent incidents on a status page',
        parameters: [
          { name: 'slug', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { 200: ok('RSS XML'), 404: errors[404] },
      },
    },
    '/api/services/{id}/snooze': {
      post: {
        tags: ['Services'],
        summary:
          'Pause alerts for a service for N minutes (0 clears). Checks and incidents continue.',
        security: secured,
        parameters: [idParam],
        requestBody: {
          required: true,
          ...json({
            type: 'object',
            required: ['minutes'],
            properties: { minutes: { type: 'integer', minimum: 0, maximum: 10080 } },
          }),
        },
        responses: { 200: ok('The service'), 400: errors[400], 404: errors[404] },
      },
    },
    '/api/auth/me/export': {
      get: {
        tags: ['Account'],
        summary: 'Download all your data as JSON (login token only)',
        security: secured,
        responses: {
          200: ok('Account, services, incidents, maintenance, keys, activity'),
          401: errors[401],
        },
      },
    },
    '/api/auth/2fa/setup': {
      post: {
        tags: ['Account'],
        summary:
          'Start two-factor setup: returns the secret and an otpauth link (login token only)',
        security: secured,
        responses: { 200: ok('{ secret, otpauthUrl }'), 409: ok('Already on') },
      },
    },
    '/api/auth/2fa/enable': {
      post: {
        tags: ['Account'],
        summary: 'Switch two-factor login on with the first valid 6 digit code',
        security: secured,
        requestBody: {
          required: true,
          ...json({
            type: 'object',
            required: ['code'],
            properties: { code: { type: 'string' } },
          }),
        },
        responses: { 200: ok('The updated user'), 401: errors[401] },
      },
    },
    '/api/auth/2fa/disable': {
      post: {
        tags: ['Account'],
        summary: 'Switch two-factor login off. Needs your password and a valid code.',
        security: secured,
        requestBody: {
          required: true,
          ...json({
            type: 'object',
            required: ['password', 'code'],
            properties: { password: { type: 'string' }, code: { type: 'string' } },
          }),
        },
        responses: { 200: ok('The updated user'), 400: errors[400], 401: errors[401] },
      },
    },
    '/api/auth/digest/send': {
      post: {
        tags: ['Account'],
        summary: 'Email yourself the weekly summary now (needs SMTP)',
        security: secured,
        responses: { 200: ok('{ sent: true }'), 503: ok('Email is not enabled') },
      },
    },
    '/api/public/status/{slug}/badge.svg': {
      get: {
        tags: ['Public'],
        summary: 'SVG badge with the overall status, embeddable on other sites',
        parameters: [
          { name: 'slug', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { 200: ok('SVG image'), 404: errors[404] },
      },
    },
    '/api/public/status/{slug}/incidents/{id}': {
      get: {
        tags: ['Public'],
        summary:
          'One incident of a public service (updates and postmortem, no private notes)',
        parameters: [
          { name: 'slug', in: 'path', required: true, schema: { type: 'string' } },
          idParam,
        ],
        responses: { 200: ok('{ pageName, incident }'), 404: errors[404] },
      },
    },
    '/api/audit': {
      get: {
        tags: ['Audit'],
        summary: 'Your activity log (kept 90 days)',
        security: secured,
        parameters: paging,
        responses: { 200: ok('Entries, newest first, with paging meta') },
      },
    },
    '/api/subscribers': {
      get: {
        tags: ['Subscribers'],
        summary: 'People subscribed to your status page',
        security: secured,
        responses: { 200: ok('List of { id, email, status, createdAt }') },
      },
    },
    '/api/subscribers/{id}': {
      delete: {
        tags: ['Subscribers'],
        summary: 'Remove a subscriber',
        security: secured,
        parameters: [idParam],
        responses: { 200: ok('Removed'), 404: errors[404] },
      },
    },
    '/api/public/status/{slug}/subscribe': {
      post: {
        tags: ['Public'],
        summary:
          'Subscribe an email to status updates (double opt-in). 503 when the server has no SMTP.',
        parameters: [
          { name: 'slug', in: 'path', required: true, schema: { type: 'string' } },
        ],
        requestBody: {
          required: true,
          ...json({
            type: 'object',
            required: ['email'],
            properties: { email: { type: 'string' } },
          }),
        },
        responses: {
          200: ok('Confirmation email sent'),
          400: errors[400],
          503: ok('Email is not enabled'),
        },
      },
    },
    '/api/public/subscribe/confirm/{token}': {
      post: {
        tags: ['Public'],
        summary: 'Confirm a subscription (the link in the email)',
        parameters: [
          { name: 'token', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { 200: ok('Confirmed'), 404: errors[404] },
      },
    },
    '/api/public/unsubscribe/{token}': {
      post: {
        tags: ['Public'],
        summary: 'Unsubscribe (the link in every email)',
        parameters: [
          { name: 'token', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { 200: ok('Unsubscribed'), 404: errors[404] },
      },
    },
    '/api/services/tags': {
      get: {
        tags: ['Services'],
        summary: 'All tags used by your services',
        security: secured,
        responses: { 200: ok('Sorted list of tags') },
      },
    },
    '/api/incidents/{id}/updates': {
      post: {
        tags: ['Incidents'],
        summary: 'Post a public update (shown on the status page, unlike private notes)',
        security: secured,
        parameters: [idParam],
        requestBody: {
          required: true,
          ...json({
            type: 'object',
            required: ['status', 'message'],
            properties: {
              status: {
                type: 'string',
                enum: ['investigating', 'identified', 'monitoring', 'resolved'],
              },
              message: { type: 'string', minLength: 1, maxLength: 500 },
            },
          }),
        },
        responses: {
          201: ok('Incident with the new update'),
          400: errors[400],
          404: errors[404],
        },
      },
    },
    '/api/maintenance': {
      get: {
        tags: ['Maintenance'],
        summary: 'List maintenance windows',
        security: secured,
        responses: { 200: ok('Windows, newest first') },
      },
      post: {
        tags: ['Maintenance'],
        summary:
          'Schedule maintenance (checks, incidents and alerts pause while it is active)',
        security: secured,
        requestBody: {
          required: true,
          ...json({
            type: 'object',
            required: ['title', 'startsAt', 'endsAt'],
            properties: {
              title: { type: 'string' },
              startsAt: { type: 'string', format: 'date-time' },
              endsAt: { type: 'string', format: 'date-time' },
              services: {
                type: 'array',
                items: { type: 'string' },
                description: 'Empty = all services',
              },
            },
          }),
        },
        responses: { 201: ok('Created'), 400: errors[400] },
      },
    },
    '/api/maintenance/{id}': {
      delete: {
        tags: ['Maintenance'],
        summary: 'Delete a maintenance window',
        security: secured,
        parameters: [idParam],
        responses: { 200: ok('Deleted'), 404: errors[404] },
      },
    },
    '/api/reports': {
      get: {
        tags: ['Reports'],
        summary: 'Uptime, incidents, downtime and MTTR per service',
        security: secured,
        parameters: [
          query('days', { type: 'integer', minimum: 1, maximum: 365 }, 'Default 30'),
        ],
        responses: { 200: ok('Report with totals and one row per service') },
      },
    },
    '/api/reports/export': {
      get: {
        tags: ['Reports'],
        summary: 'Download a report as CSV',
        security: secured,
        parameters: [
          query('type', { type: 'string', enum: ['services', 'incidents'] }),
          query('days', { type: 'integer', minimum: 1, maximum: 365 }),
        ],
        responses: {
          200: {
            description: 'CSV file',
            content: { 'text/csv': { schema: { type: 'string' } } },
          },
        },
      },
    },
    '/api/api-keys': {
      get: {
        tags: ['API keys'],
        summary: 'List your API keys (prefix only). Needs a login token, not an API key.',
        security: secured,
        responses: { 200: ok('Keys without the secret') },
      },
      post: {
        tags: ['API keys'],
        summary: 'Create a key. The full key is returned once.',
        security: secured,
        requestBody: {
          required: true,
          ...json({
            type: 'object',
            required: ['name'],
            properties: { name: { type: 'string' } },
          }),
        },
        responses: { 201: ok('The key, shown once'), 400: errors[400] },
      },
    },
    '/api/api-keys/{id}': {
      delete: {
        tags: ['API keys'],
        summary: 'Revoke a key',
        security: secured,
        parameters: [idParam],
        responses: { 200: ok('Revoked'), 404: errors[404] },
      },
    },
    '/api/heartbeat/{token}': {
      get: {
        tags: ['Heartbeat'],
        summary:
          'Ping from a cron job (also accepts POST). The token is the secret; no login.',
        parameters: [
          { name: 'token', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: { 200: ok('Ping received'), 404: errors[404] },
      },
    },
    '/api/dashboard/summary': {
      get: {
        tags: ['Dashboard'],
        summary: 'Counts for the summary cards',
        security: secured,
        responses: { 200: ok('totalServices, up, down, unknown, openIncidents') },
      },
    },
    '/api/public/status/{slug}': {
      get: {
        tags: ['Public'],
        summary: 'Public status page data (no login)',
        parameters: [
          { name: 'slug', in: 'path', required: true, schema: { type: 'string' } },
        ],
        responses: {
          200: ok('Public services, 90-day history and recent incidents'),
          404: errors[404],
        },
      },
    },
  },
};

module.exports = openapi;

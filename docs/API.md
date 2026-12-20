# API Reference

Base URL: `http://localhost:5000` (Docker default). Interactive docs: **`/api/docs`** (Swagger UI), raw spec: `/api/openapi.json`.
All bodies are JSON.

**Success:** `{ "success": true, "data": ..., "meta": { "page", "limit", "total", "pages" } }` (`meta` only on lists)
**Error:** `{ "success": false, "message": "...", "errors": [ { "field": "...", "message": "..." } ] }`

| Status | Meaning |
|---|---|
| 200 / 201 | OK / created |
| 400 | Validation error, bad id, malformed JSON |
| 401 | Missing, invalid or expired token; wrong email or password |
| 404 | Not found (also used for other users' records) or unknown route |
| 409 | Duplicate (email already registered, or you already monitor that URL) |
| 413 | Body larger than 10 kb |
| 429 | Rate limit hit |
| 500 | Unexpected error (details hidden in production) |

## Authentication

Send `Authorization: Bearer <token>` **or** `X-API-Key: <key>` (see API keys) on every endpoint except `/health`,
`/api/auth/register`, `/api/auth/login`, `/api/public/*`, `/api/heartbeat/*` and `/api/docs`.
Account-level endpoints (`/api/api-keys`) accept the login token only.

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/auth/register` | `{ name, email, password }` (password 8-72 chars). Returns `{ user, token }` |
| POST | `/api/auth/login` | `{ email, password }`. Returns `{ user, token }` |
| GET | `/api/auth/me` | The logged-in user: `{ id, name, email, statusSlug, statusTitle, statusDescription }` |
| PUT | `/api/auth/me` | Update `name`, `statusTitle` (max 80), `statusDescription` (max 300). Login token only |
| PUT | `/api/auth/password` | `{ currentPassword, newPassword }`. Returns `{ user, token }`; every older token stops working. Login token only |
| DELETE | `/api/auth/me` | `{ password }`. Deletes the account, services, checks, incidents, keys, subscribers and audit log. Login token only |

```
POST /api/auth/login
{ "email": "me@example.com", "password": "supersecret1" }
-> { "success": true, "data": { "user": { "id": "...", "name": "Sayyam Jain", "email": "me@example.com",
     "statusSlug": "a1b2c3d4e5" }, "token": "eyJhbGciOi..." } }
```
Wrong email and wrong password return the same `401 Invalid email or password`.

## Services

All service endpoints only see the logged-in user's services.

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/services?status=&search=&tag=&page=1&limit=20` | List (limit 1-100). Each item has `underMaintenance` |
| GET | `/api/services/tags` | All tags you use |
| POST | `/api/services` | Create |
| GET | `/api/services/:id` | Get one |
| PUT | `/api/services/:id` | Update (partial) |
| DELETE | `/api/services/:id` | Delete with its checks and incidents |
| POST | `/api/services/:id/check` | Run a check now |
| GET | `/api/services/:id/checks?limit=50` | Recent checks, newest first (limit 1-200) |
| GET | `/api/services/:id/uptime?hours=24` | Uptime % and average response time (hours 1-720) |
| GET | `/api/services/:id/uptime-history?days=30` | Uptime per UTC day, oldest first (days 1-90) |

### Create a service
```
POST /api/services
{ "name": "Payments API", "url": "https://example.com/health", "intervalMinutes": 5,
  "expectedStatus": 200, "timeoutSeconds": 10, "failureThreshold": 2,
  "alertWebhookUrl": "https://hooks.slack.com/services/...", "alertEmail": "oncall@example.com",
  "isPublic": true, "isActive": true }
```
Only `name` and `url` are required. `intervalMinutes` is one of 1, 5, 10, 15, 30, 60.
`failureThreshold` (1-5, default 1) is how many failed checks in a row mark the service DOWN.
Localhost and private IPs (service URL and webhook URL) are rejected unless the server runs with
`ALLOW_PRIVATE_URLS=true`.

Response `201` (shortened):
```
{ "success": true, "data": { "_id": "...", "name": "Payments API", "url": "https://example.com/health",
  "intervalMinutes": 5, "failureThreshold": 2, "isPublic": true, "currentStatus": "UNKNOWN",
  "lastCheckedAt": null, "sslExpiresAt": null } }
```
Validation error `400`:
```
{ "success": false, "message": "Validation failed",
  "errors": [ { "field": "url", "message": "URL must be a valid http or https URL" } ] }
```

### Monitor types and extra options
| Field | Applies to | Meaning |
|---|---|---|
| `type` | create only | `http` (default), `tcp` (`url` is `tcp://host:port`) or `heartbeat` (no `url`; the server creates `heartbeatToken`) |
| `method`, `requestHeaders`, `requestBody` | http | Custom request. Up to 5 headers (`Host`, `Content-Length`, `Transfer-Encoding`, `Connection` are blocked), body up to 1000 chars and only sent with POST |
| `keyword` + `keywordMode` | http | `contains`: body must include the keyword. `absent`: body must not include it. Needs GET or POST |
| `slowThresholdMs` | http | A healthy response slower than this is flagged `slow` on the check (no incident) |
| `tags` | all | Up to 5 tags, 2-20 characters, stored lower case |
| `alertWebhookType` | all | `generic` (default), `slack`, `discord` or `teams`: shapes the webhook body for that tool |
| `webhookSecret` | all | Write-only. When set, every webhook carries `X-UptimeGuard-Signature: sha256=<hmac of the body>`. Responses only show `webhookSecretSet`. Send `""` to remove it |
| `escalationMinutes`, `escalationWebhookUrl`, `escalationEmail` | all | If nobody acknowledges an incident within N minutes (0 = off), alert these contacts once. Needs a webhook or an email |
| `reminderMinutes` | all | 0 (off) or 5-1440. Repeats the normal alert while the incident is open and not acknowledged |
| `slaTargetPercent` | all | 90-100 or `null`. Reports show if it was met and the error budget left |

### Send a test alert
`POST /api/services/:id/test-alert` -> one result per channel, for example
`[ { "channel": "webhook", "ok": true, "message": "Sent" }, { "channel": "email", "ok": false, "skipped": true, "message": "Email is not enabled on this server (SMTP_HOST)" } ]`.

### Run a check
`POST /api/services/:id/check` -> `201`
```
{ "success": true, "data": {
  "check": { "status": "DOWN", "statusCode": 500, "responseTimeMs": 84,
             "error": "Expected status 200 but got 500", "checkedAt": "..." },
  "service": { "currentStatus": "DOWN", "consecutiveFailures": 1, "...": "..." } } }
```
If a maintenance window covers the service the response is `{ "skipped": true, "reason": "maintenance" }` and nothing is recorded.
`check.status` is the result of this single check. `service.currentStatus` changes to DOWN only after
`failureThreshold` failures in a row.

### Uptime
`GET /api/services/:id/uptime?hours=24` ->
`{ "hours": 24, "totalChecks": 3, "upChecks": 2, "uptimePercent": 66.67, "avgResponseTimeMs": 150 }`
With no checks in the window, `uptimePercent` and `avgResponseTimeMs` are `null`.

`GET /api/services/:id/uptime-history?days=7` ->
`[ { "date": "2026-12-14", "total": 288, "up": 288, "uptimePercent": 100 }, { "date": "2026-12-15", "total": 0, "up": 0, "uptimePercent": null }, ... ]`

## Incidents

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/incidents?status=OPEN\|RESOLVED&service=<id>&page=1&limit=20` | List, newest first |
| GET | `/api/incidents/:id` | Get one |
| POST | `/api/incidents/:id/notes` | Add a note: `{ "text": "Restarted the pod" }` (1-500 chars) |

```
{ "_id": "...", "service": { "_id": "...", "name": "Payments API", "url": "https://..." },
  "status": "RESOLVED", "startedAt": "...", "resolvedAt": "...", "durationSeconds": 120,
  "reason": "Expected status 200 but got 500",
  "notes": [ { "_id": "...", "text": "Restarted the pod", "createdAt": "..." } ] }
```

### Acknowledge an incident
`POST /api/incidents/:id/acknowledge` (no body). Records who acknowledged and when, stops escalation and
reminders. `409` if it is already acknowledged or resolved. The incident then has `acknowledgedAt` and
`acknowledgedBy: { name }`.

### Post a public update
`POST /api/incidents/:id/updates` with `{ "status": "investigating | identified | monitoring | resolved", "message": "..." }`
(message 1-500 chars). Updates appear on the public status page; private notes never do.

## Batch 3 endpoints
- `GET /api/services?sort=newest|oldest|name|status` (status puts DOWN first).
- `POST /api/services/bulk` `{ action: "pause|resume|delete", ids: [..] }` (1-100 ids) -> `{ affected }`. Ids you do not own are ignored.
- `GET /api/services/export` -> `{ version, exportedAt, services }`. No ids, secrets or history.
- `POST /api/services/import` `{ services: [..] }` (1-50 per call) -> `{ created, skipped: [{ name, reason }] }`.
- `GET /api/services/:id/uptime` now also returns `p50ResponseTimeMs` and `p95ResponseTimeMs`.
- `GET /api/services/:id/checks?page=&limit=&status=UP|DOWN` -> checks plus `meta`.
- `alertWebhookType: "telegram"`: use `https://api.telegram.org/bot<token>/sendMessage?chat_id=<id>` as the webhook URL.
- `PUT /api/incidents/:id/postmortem` `{ text }` (max 5000, empty clears). `409` while the incident is open.
- `GET /api/public/status/:slug/rss` -> RSS 2.0 feed of recent incidents.

## Batch 4 endpoints
- `POST /api/services/:id/snooze` `{ minutes }` (0 clears, max 10080). Sets `alertsMutedUntil`.
- Service fields: `runbookUrl` (http/https), `group` (max 30), `quietHoursStart` / `quietHoursEnd` (UTC hours 0-23, set both or neither).
- Incidents now include `deliveries: [{ event, channel, ok, skipped, message, at }]` (latest 40).
- `GET /api/incidents?q=text` matches the reason or the service name.
- `POST /api/api-keys` accepts `scope: "write" | "read"`. Read keys get `403` on anything except GET/HEAD.
- `PUT /api/auth/me` also accepts `statusAnnouncement` (max 300) and `statusAccent` (`#rrggbb` or empty).
- Public status data now has `announcement`, `accent` and a `group` per service.
- `GET /api/auth/me/export` (login token only) downloads all your data.

## Batch 5 endpoints
- Login: `POST /api/auth/login` takes an optional `code`. With two-factor on and no code the answer is `{ twoFactorRequired: true }` (no token). A wrong or reused code is `401`.
- `POST /api/auth/2fa/setup` -> `{ secret, otpauthUrl }`; `POST /api/auth/2fa/enable` `{ code }`; `POST /api/auth/2fa/disable` `{ password, code }`. Login token only.
- `POST /api/auth/digest/send` emails you the weekly summary now (`503` without SMTP). `PUT /api/auth/me` accepts `weeklyDigest` and `statusSlug`.
- Services have `domainExpiresAt` (looked up through rdap.org at most once a day; `DOMAIN_CHECK_ENABLED=false` turns it off).
- `POST /api/maintenance` accepts `repeat: "none" | "daily" | "weekly"` (a repeating window must be shorter than its period).
- `POST /api/services/bulk` also takes `action: "tag" | "untag"` with `tag`.
- `GET /api/public/status/:slug/badge.svg` and `GET /api/public/status/:slug/incidents/:id`.

## Adding many websites
Both the web "Paste links" dialog and the browser extension call `POST /api/services/import` (see above) with `{ name, url, intervalMinutes }` per page. The extension authenticates with an API key (`X-API-Key`, full access) and reads `GET /api/services/export` to grey out pages that are already monitored.

## Activity log
`GET /api/audit?page=1&limit=25` -> your own entries, newest first: `{ action, target, ip, createdAt }`.
Actions: `twofactor.enabled|disabled`, `service.snoozed|unsnoozed`, `service.bulk_pause|bulk_resume|bulk_delete`, `service.imported`, `incident.postmortem`, `auth.login`, `service.created|updated|deleted`, `incident.acknowledged`, `maintenance.created|deleted`,
`apikey.created|deleted`, `password.changed`, `profile.updated`, `subscriber.removed`. Entries are deleted after 90 days.

## Status page subscribers
| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/public/status/:slug/subscribe` | `{ "email" }`. Public. Sends a confirmation email. `503` if the server has no SMTP |
| POST | `/api/public/subscribe/confirm/:token` | The link in the confirmation email |
| POST | `/api/public/unsubscribe/:token` | The link in every email |
| GET | `/api/subscribers` | Owner: list `{ id, email, status, createdAt }` |
| DELETE | `/api/subscribers/:id` | Owner: remove one |

Subscribers get an email when a **public** service goes down or recovers and when you post a public update.
Nothing is sent until the address is confirmed. The public page data has `subscriptionsEnabled` so the UI
only shows the form when email works.

## Maintenance windows
| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/maintenance` | List windows, newest first |
| POST | `/api/maintenance` | `{ title, startsAt, endsAt, services: [ids] }` (empty `services` = all). End after start, at most 30 days |
| DELETE | `/api/maintenance/:id` | Remove a window |

While a window is active, covered services get no checks, no incidents and no alerts, and the status page shows a notice.

## Reports
`GET /api/reports?days=30` (1-365) ->
```
{ "days": 30, "totals": { "services": 3, "checks": 8640, "uptimePercent": 99.8, "incidents": 2,
                          "downtimeSeconds": 800, "mttrSeconds": 400 },
  "services": [ { "serviceId": "...", "name": "Payments API", "type": "http", "checks": 2880,
                  "uptimePercent": 99.9, "avgResponseTimeMs": 150, "incidents": 2,
                  "downtimeSeconds": 800, "longestOutageSeconds": 600, "mttrSeconds": 400 } ] }
```
MTTR is the average duration of resolved incidents and MTTA the average time until acknowledgement (`null` if none). Each service row also has `slaTargetPercent`, `slaMet` and `errorBudgetRemainingPercent` (how much of the downtime your SLA allows is still unused). An open incident counts as downtime until now.

`GET /api/reports/export?type=services|incidents&days=30` downloads CSV. Cells starting with `= + - @` are
prefixed with a quote so spreadsheets do not run them as formulas.

## API keys
| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/api-keys` | List keys (name, prefix, last used) |
| POST | `/api/api-keys` | `{ "name": "CI pipeline" }`. Returns the full `key` **once** (`ug_...`). Max 10 keys |
| DELETE | `/api/api-keys/:id` | Revoke |

Use a key with `curl http://localhost:5000/api/services -H "X-API-Key: ug_..."`. Only a SHA-256 hash is stored.

## Heartbeat (cron job monitoring)
`GET` or `POST /api/heartbeat/:token` (no login, the 32-character token is the secret) records an UP check.
If no ping arrives within the interval plus one minute, the service goes DOWN and an incident opens.
```
0 2 * * * /usr/local/bin/backup.sh && curl -fsS http://localhost:5000/api/heartbeat/<token>
```

## Dashboard
`GET /api/dashboard/summary` ->
`{ "totalServices": 3, "up": 1, "down": 1, "unknown": 1, "openIncidents": 1 }`

## Public status page (no login)
`GET /api/public/status/:slug` where `slug` is the user's `statusSlug` (10 lowercase letters or digits).

```
{ "name": "Sayyam Jain", "maintenance": [ { "title": "...", "startsAt": "...", "endsAt": "...", "active": true, "services": ["Payments API"] } ],
  "overallStatus": "operational | partial_outage | major_outage | no_services",
  "services": [ { "name": "Payments API", "currentStatus": "UP", "uptimePercent": 99.95,
                  "days": [ { "date": "...", "total": 288, "up": 288, "uptimePercent": 100 } ] } ],
  "incidents": [ { "service": "Payments API", "status": "RESOLVED", "reason": "...",
                   "startedAt": "...", "resolvedAt": "...", "durationSeconds": 120,
                   "updates": [ { "status": "identified", "message": "...", "createdAt": "..." } ] } ] }
```
Only services with `isPublic: true` appear. URLs, notes, emails and webhook addresses are never returned.
`incidents` are open ones plus those from the last 14 days.

## Alert webhook payload
When an incident opens or resolves, UptimeGuard sends `POST <alertWebhookUrl>`:
```
{ "event": "incident.opened",   // or "incident.resolved"
  "text": "🔴 Payments API is DOWN: Expected status 200 but got 500",
  "service": { "id": "...", "name": "Payments API", "url": "https://..." },
  "incident": { "id": "...", "status": "OPEN", "startedAt": "...", "resolvedAt": null,
                "durationSeconds": null, "reason": "..." } }
```
The `text` field makes it work with Slack and Discord-style incoming webhooks. Email alerts use the same text
as the subject and need the server's `SMTP_*` settings.

## Health
`GET /health` -> `{ "success": true, "data": { "status": "ok", "uptime": 12.3 } }`

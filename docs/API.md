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

Send `Authorization: Bearer <token>` on every endpoint except `/health`, `/api/auth/register`,
`/api/auth/login`, `/api/public/*` and `/api/docs`.

| Method | Endpoint | Purpose |
|---|---|---|
| POST | `/api/auth/register` | `{ name, email, password }` (password 8-72 chars). Returns `{ user, token }` |
| POST | `/api/auth/login` | `{ email, password }`. Returns `{ user, token }` |
| GET | `/api/auth/me` | The logged-in user: `{ id, name, email, statusSlug }` |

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
| GET | `/api/services?status=&search=&page=1&limit=20` | List (limit 1-100) |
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

### Run a check
`POST /api/services/:id/check` -> `201`
```
{ "success": true, "data": {
  "check": { "status": "DOWN", "statusCode": 500, "responseTimeMs": 84,
             "error": "Expected status 200 but got 500", "checkedAt": "..." },
  "service": { "currentStatus": "DOWN", "consecutiveFailures": 1, "...": "..." } } }
```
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

## Dashboard
`GET /api/dashboard/summary` ->
`{ "totalServices": 3, "up": 1, "down": 1, "unknown": 1, "openIncidents": 1 }`

## Public status page (no login)
`GET /api/public/status/:slug` where `slug` is the user's `statusSlug` (10 lowercase letters or digits).

```
{ "name": "Sayyam Jain", "overallStatus": "operational | partial_outage | major_outage | no_services",
  "services": [ { "name": "Payments API", "currentStatus": "UP", "uptimePercent": 99.95,
                  "days": [ { "date": "...", "total": 288, "up": 288, "uptimePercent": 100 } ] } ],
  "incidents": [ { "service": "Payments API", "status": "RESOLVED", "reason": "...",
                   "startedAt": "...", "resolvedAt": "...", "durationSeconds": 120 } ] }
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

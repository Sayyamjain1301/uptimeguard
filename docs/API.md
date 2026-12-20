# API Reference

Base URL: `http://localhost:5000`. All bodies are JSON.

**Success:** `{ "success": true, "data": ... }`
**Error:** `{ "success": false, "message": "...", "errors": [ { "field": "...", "message": "..." } ] }`

| Status | Meaning |
|---|---|
| 200 / 201 | OK / created |
| 400 | Validation error, bad id, malformed JSON |
| 404 | Not found (record or route) |
| 409 | Duplicate (service URL already exists) |
| 413 | Body larger than 10 kb |
| 500 | Unexpected error (details hidden in production) |

## Health
`GET /health` -> `{ "success": true, "data": { "status": "ok", "uptime": 12.3 } }`

## Services

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/services?status=UP\|DOWN\|UNKNOWN&search=text` | List services |
| POST | `/api/services` | Create |
| GET | `/api/services/:id` | Get one |
| PUT | `/api/services/:id` | Update (partial) |
| DELETE | `/api/services/:id` | Delete with its checks and incidents |
| POST | `/api/services/:id/check` | Run a check now |
| GET | `/api/services/:id/checks?limit=50` | Recent checks, newest first (limit 1-200) |
| GET | `/api/services/:id/uptime?hours=24` | Uptime % and average response time (hours 1-720) |

### Create a service
```
POST /api/services
{ "name": "My API", "url": "https://example.com/health", "intervalMinutes": 5,
  "expectedStatus": 200, "timeoutSeconds": 10, "isActive": true }
```
Only `name` and `url` are required. `intervalMinutes` is one of 1, 5, 10, 15, 30, 60.
Localhost and private IPs are rejected unless the server runs with `ALLOW_PRIVATE_URLS=true`.

Response `201`:
```
{ "success": true, "data": { "_id": "...", "name": "My API", "url": "https://example.com/health",
  "intervalMinutes": 5, "expectedStatus": 200, "timeoutSeconds": 10, "isActive": true,
  "currentStatus": "UNKNOWN", "lastCheckedAt": null, "lastResponseTimeMs": null } }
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
  "service": { "currentStatus": "DOWN", "...": "..." } } }
```

### Uptime
`GET /api/services/:id/uptime?hours=24` ->
```
{ "success": true, "data": { "hours": 24, "totalChecks": 3, "upChecks": 2,
  "uptimePercent": 66.67, "avgResponseTimeMs": 150 } }
```
With no checks in the window, `uptimePercent` and `avgResponseTimeMs` are `null`.

## Incidents

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/incidents?status=OPEN\|RESOLVED&service=<id>` | List, newest first |
| GET | `/api/incidents/:id` | Get one |
| POST | `/api/incidents/:id/notes` | Add a note: `{ "text": "Restarted the pod" }` (1-500 chars) |

Incident example:
```
{ "_id": "...", "service": { "_id": "...", "name": "My API", "url": "https://..." },
  "status": "RESOLVED", "startedAt": "...", "resolvedAt": "...", "durationSeconds": 120,
  "reason": "Expected status 200 but got 500",
  "notes": [ { "_id": "...", "text": "Restarted the pod", "createdAt": "..." } ] }
```

## Dashboard
`GET /api/dashboard/summary` ->
`{ "success": true, "data": { "totalServices": 3, "up": 1, "down": 1, "unknown": 1, "openIncidents": 1 } }`

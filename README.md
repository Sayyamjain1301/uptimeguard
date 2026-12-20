# UptimeGuard

**A small MERN app that watches your websites and APIs, records every health check, and opens and closes incidents automatically.**

## 1. Description

Small teams need to know when a site or API goes down, how fast it responds, and what happened during an
outage. Checking by hand is unreliable. UptimeGuard checks your services on a schedule, stores the history,
opens an incident when a service goes down, closes it when the service recovers, and shows everything on a
simple dashboard.

## 2. Features

- **Services CRUD:** name, URL, check interval (1, 5, 10, 15, 30, 60 min), expected status code, timeout, pause/resume.
- **Automatic checks:** a `node-cron` scheduler checks every active service when its interval has passed.
- **Manual "Check now"** on the dashboard and on the detail page.
- **Automatic incidents:** UP -> DOWN opens one incident, DOWN -> UP resolves it and stores the duration.
- **Incident notes:** record the cause and the fix on any incident.
- **Dashboard:** summary cards (total, up, down, open incidents), service table with status, last response time and 24h uptime, search and status filter, auto refresh every 30 s.
- **Service detail:** response time chart, recent checks, that service's incidents, edit and delete.
- **Incidents page:** filter All / Open / Resolved.
- **Safe by default:** server and client validation, helmet, CORS allow-list, 10 kb body limit, blocking of localhost and private IPs (SSRF), no stack traces in production.
- **DevOps:** Dockerfiles, `docker-compose.yml`, GitHub Actions CI, graceful shutdown, config from environment variables, TTL index that deletes checks older than 30 days.

**Main workflow:** add a service -> scheduler checks it -> it fails -> an incident opens -> you add a note -> it recovers -> the incident resolves with its duration.

## 3. Technologies

| Area | Tools |
|---|---|
| Frontend | React 18, Vite, React Router, Axios, Recharts |
| Backend | Node.js 20, Express 4, express-validator, helmet, cors, morgan, node-cron, axios |
| Database | MongoDB 7 with Mongoose 8 |
| Testing | Jest, Supertest, mongodb-memory-server, Vitest, React Testing Library |
| Quality | ESLint, Prettier |
| DevOps | Docker, docker-compose, nginx, GitHub Actions |

## 4. Architecture

```
 Browser (React)  --HTTP/JSON-->  Express API  -->  MongoDB
                                      ^
 node-cron (every minute) --> scheduler --> checkService --> incidentService --> MongoDB
```

Backend layers: **route -> controller -> service -> model**. Routes declare URLs and validation,
controllers are thin (read the request, call a service, send JSON), services hold the business logic,
models define the data and indexes.

```
server/src
  app.js, server.js        Express app (exported for tests) and process start / graceful shutdown
  config/db.js             MongoDB connection
  models/                  Service, Check, Incident
  routes/ + validators/    URL map and express-validator rules
  controllers/             thin request handlers
  services/                checkService, incidentService, statsService
  jobs/scheduler.js        node-cron job
  middleware/              errorHandler, notFound, validate
  utils/                   ApiError, asyncHandler, urlSafety, logger
client/src
  api/client.js            Axios instance and API functions
  pages/                   Dashboard, ServiceDetail, Incidents, NotFound
  components/              StatusBadge, ServiceForm, ServiceTable, SummaryCards, ResponseChart, IncidentCard, ...
```

**How a check works** (`checkService.performCheck`): send an HTTP GET with the service's timeout; it is UP only
if the status code equals `expectedStatus`; timeouts, DNS failures, refused connections and SSL errors become a
DOWN check with an error message and never crash the server; the check is saved, the service's current status is
updated, then `incidentService.handleCheckResult` opens or resolves an incident.

**How incidents avoid duplicates:** an incident opens only on a transition into DOWN, and a MongoDB partial
unique index (`service` where `status = OPEN`) makes a second open incident impossible even if two checks race.

**Scheduler:** runs every minute, loads active services whose interval has elapsed (10 s slack, because a check
finishes a few seconds after the cron tick), checks them in batches of 10 with `Promise.allSettled`, logs a
failure per service so one bad service does not stop the rest, and an `isRunning` flag stops overlapping runs.

**Design decisions**
- Uptime % = UP checks / all checks in the window, 2 decimals. With no checks it is `null` (shown as "-") rather than a misleading 100%.
- Private and localhost URLs are rejected when creating or editing a service (SSRF protection). Set `ALLOW_PRIVATE_URLS=true` to monitor internal services on purpose.
- Plain JavaScript and simple structure so every file is easy to read and explain.

## 5. Data model and API

- **Service:** name, url (unique), intervalMinutes, expectedStatus, timeoutSeconds, isActive, currentStatus, lastCheckedAt, lastResponseTimeMs.
- **Check:** service, status, statusCode, responseTimeMs, error, checkedAt (TTL index).
- **Incident:** service, status, startedAt, resolvedAt, durationSeconds, reason, notes[].

Every endpoint with examples is in [docs/API.md](docs/API.md).

## 6. Setup

Prerequisites: Node.js 20+, and either MongoDB 7 (local or Atlas) or Docker.

```bash
git clone https://github.com/Sayyamjain1301/uptimeguard.git
cd uptimeguard
cp server/.env.example server/.env
cp client/.env.example client/.env
cd server && npm install
cd ../client && npm install
```

## 7. Run

**Local development** (MongoDB must be running; set `MONGO_URI` in `server/.env`; on macOS set `PORT=5001` in `server/.env` and `VITE_API_URL=http://localhost:5001/api` in `client/.env`):
```bash
cd server && npm run dev      # API on http://localhost:5000
cd client && npm run dev      # app on http://localhost:5173
```

**Docker** (starts MongoDB, API and client):
```bash
docker compose up --build     # app on http://localhost:8080, API on http://localhost:5000
```
If a port is taken, change it (on macOS, port 5000 is used by AirPlay Receiver):
```bash
API_PORT=5001 WEB_PORT=8081 docker compose up --build   # app on http://localhost:8081
```

**Tests and lint:**
```bash
cd server && npm test && npm run lint
cd client && npm test && npm run lint
```

Environment variables are listed in `server/.env.example` and `client/.env.example`.

## 8. Screenshots

Images live in `docs/screenshots/`. They were taken with seeded demo data (example.com URLs and generated check history) so the charts and incidents are visible; the app itself ran against a real API and database.

| Dashboard | Service detail |
|---|---|
| ![Dashboard](docs/screenshots/dashboard.png) | ![Service detail](docs/screenshots/service-detail.png) |

| Incidents | Add service form (validation errors) |
|---|---|
| ![Incidents](docs/screenshots/incidents.png) | ![Add service](docs/screenshots/add-service.png) |

## 9. Testing

Backend: 133 tests (Jest, Supertest, in-memory MongoDB), about 94% statement coverage.
Frontend: 19 tests (Vitest, React Testing Library). Manual checklist: [docs/TESTING.md](docs/TESTING.md).
The checker is tested with a mocked `axios` (UP, wrong status, timeout, network error), and the full flow was
also run end to end against a real local HTTP target that switched between 200 and 500.

Bugs found and fixed during development are in [docs/DEV_LOG.md](docs/DEV_LOG.md).

## 10. AI development experience

I used two AI tools. **Claude Code** generated the first version of the app (backend, frontend, tests, Docker, CI) from my project brief. **Code0** (VS Code extension) was used afterwards to explain, review and test the code. I treated every output as a suggestion to check, not an answer.

How I verified AI output: I ran lint and all tests after each change, ran the full flow end to end against a local server that I switched between 200 and 500, and tested Code0's claims directly. One claim was wrong (decimal and hex IPs are already normalised by Node, so they were not a gap), and Code0 also missed a real gap (`http://localhost.`), which I found and fixed. Two of Code0's findings were low value or only documentation, and I said so in the log.

## 11. Code0 tasks

Full details in [docs/CODE0_LOG.md](docs/CODE0_LOG.md).

1. **Explain the check and incident logic.** Asked for a plain-language walkthrough to confirm my understanding of the flow.
2. **Review SSRF protection.** Code0 listed possible gaps. I tested each one: decimal/hex IPs were already safe, IPv6 private ranges were a real gap. I fixed them and also fixed `localhost.`, then added tests.
3. **Explain the scheduler.** Confirmed the overlap guard and the multi-instance limit.
4. **Find scheduler bugs.** Code0 wrote two tests. One bug is unlikely in practice (the model always sets an interval), the other (a hung check keeps the lock) is a real weakness listed in Known Limitations.
5. **Write URL safety tests.** Code0 wrote 37 tests. I read them, ran them and extended them. Total backend tests: 133.

## 12. Known limitations and future work

- No authentication: everyone who can reach the app sees all services (JWT login is the next step).
- No alerts (email, Slack, SMS), SSL expiry checks, multi-region checks, teams or roles, websockets.
- A service is marked DOWN after a single failed check. Requiring N consecutive failures would reduce false alarms.
- SSRF protection checks the hostname only, not the resolved IP, so DNS rebinding is not covered. Redirects are followed (max 5) without re-checking the target.
- The dashboard loads uptime with one request per service (fine for small lists, an aggregate endpoint would scale better).
- The dashboard refreshes by polling every 30 s instead of live updates.
- A check that never settles would keep the scheduler's `isRunning` lock on (found with Code0, see `scheduler.test.js`); axios timeouts make this unlikely.
- The scheduler runs inside the API process, so running several API instances would check each service several times.

## 13. Author

Sayyam Jain, BTech Computer Science, MIT-WPU. GitHub: [Sayyamjain1301](https://github.com/Sayyamjain1301)

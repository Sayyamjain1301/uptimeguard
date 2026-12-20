# UptimeGuard

**Uptime monitoring and incident tracking for websites and APIs. Watches your services, records every check, opens and closes incidents on its own, sends alerts and publishes a public status page.**

[![CI](https://github.com/Sayyamjain1301/uptimeguard/actions/workflows/ci.yml/badge.svg)](https://github.com/Sayyamjain1301/uptimeguard/actions/workflows/ci.yml)

![Dashboard](docs/screenshots/dashboard.png)

## 1. Description

Small teams need to know when a site or API goes down, how fast it responds, and what happened during an
outage. Checking by hand is unreliable. UptimeGuard checks your services on a schedule, stores the history,
opens an incident when a service goes down, closes it when the service recovers, alerts you by webhook or
email, and shows everything on a dashboard and on a shareable public status page.

## 2. Features

**Monitoring**
- **Three monitor types:** website/API (HTTP), **TCP port**, and **heartbeat** (your cron job pings a secret URL; no ping in time means down).
- **Keyword check:** the response body must contain (or must not contain) a word.
- **Custom requests:** method (GET, HEAD, POST), up to 5 headers (for example `Authorization`) and a body.
- **Slow response flag:** warns when a healthy response is slower than your limit, without opening an incident.
- **Tags** to group services and filter the dashboard.
- Services CRUD with check interval (1 to 60 min), expected status code, timeout and pause/resume.
- Background scheduler (`node-cron`) plus a manual "Check now" button.
- **Failure threshold:** mark a service DOWN only after N failed checks in a row, to avoid false alarms.
- **SSL expiry:** reads the certificate of https services and shows the days left (warns at 30 and 7 days).

**Incidents and alerts**
- UP to DOWN opens exactly one incident, DOWN to UP resolves it and stores the duration.
- Notes on every incident (private: cause and fix).
- **Public incident updates** (investigating, identified, monitoring, resolved) shown on the status page.
- **Maintenance windows:** planned work pauses checks, incidents and alerts for the chosen services, and the status page shows a notice.
- **Alerts** on open and resolve: webhook and email (SMTP). Webhook formats for **Slack, Discord, Microsoft Teams** or generic JSON, optionally **signed with HMAC-SHA256** so receivers can verify them.
- **Send test alert** button shows exactly what worked and what did not.
- **Acknowledge** incidents ("I am looking at it"). Reports show **MTTA** (mean time to acknowledge) next to MTTR.
- **Escalation:** if nobody acknowledges in N minutes, a second contact is alerted. **Reminders** repeat while an incident stays open.

**Dashboard and status page**
- Summary cards, 30-day uptime bars per service, search, status filter, pagination, auto refresh.
- Service detail: 90-day uptime bar, response time chart, incidents, check history, edit and delete.
- **Email subscribers** (double opt-in, unsubscribe link in every email) get notified about public incidents and updates.
- **Public status page** at `/status/<your-id>`: overall status, 90-day uptime per service and recent
  incidents, with no login. It never shows URLs, notes or emails. You choose which services appear.

**Reports and automation**
- **SLA targets** per service with **error budget** left (met / breached) in reports.
- **Reports** page: uptime, incident count, downtime, longest outage and **MTTR** per service for 7, 30 or 90 days, with **CSV export** (protected against spreadsheet formula injection).
- **API keys** for scripts and CI (`X-API-Key` header). Only a hash is stored and the key is shown once.

**Workflow (batch 3)**
- **Bulk actions:** select services, then pause, resume or delete them together.
- **Duplicate** a monitor (settings copied, new name, you enter the new URL).
- **Export / import** monitor settings as JSON (no secrets, no history). Import skips duplicates and bad rows and tells you why.
- **Sort** the list (newest, oldest, name, problems first).
- **p50 / p95 response time** next to the average on the service page.
- **Check history** with paging and an Up/Down filter.
- **Telegram alerts** (bot webhook), next to Slack, Discord and Teams.
- **Postmortems** on resolved incidents, shown on the public status page.
- **RSS feed** of the status page: `/api/public/status/<slug>/rss`.

**Adding many websites at once**
- **Paste links:** paste a list (lines, spaces or commas), tick the ones you want, add them in one go. Duplicates and unsafe addresses are skipped and explained.
- **Fetch open tabs** (button on the dashboard): shows the tabs open in your browser window with tick boxes, greys out pages you already monitor and local addresses, and adds the ticked ones. A website cannot read your tabs, so this needs the small browser extension in `extension/` (Chrome, Edge, **Brave**). Without it the button shows how to install it. The extension also has its own popup. See [extension/README.md](extension/README.md).

**Security, reach and polish (batch 5)**
- **Two-factor login (TOTP)** with any authenticator app. Codes work once only (replay protection); turning it off needs password and code. Implemented from RFC 6238 and checked against its test vectors.
- **Domain expiry** next to the SSL date (public RDAP lookup, once a day, warns under 30 days).
- **Recurring maintenance** (daily or weekly, UTC) in addition to one-time windows.
- **Weekly summary email** (Mondays 08:00 UTC, opt in) and an "email me now" button. Needs SMTP.
- **Status badge** (SVG) for READMEs and websites: `/api/public/status/<slug>/badge.svg`.
- **Shareable incident pages** (`/status/<slug>/incidents/<id>`), linked from the status page and the RSS feed.
- **Custom status page address** (3-30 lowercase letters, digits, dashes).
- **Bulk add or remove a tag** on selected services.
- **Webhook retry:** one retry after a network error, 5xx or 429 (never after a 4xx).
- **Keyboard shortcuts** on the dashboard: `/` search, `n` new service.

**Alert control (batch 4)**
- **Snooze alerts** for 1, 8 or 24 hours (checks and incidents keep running; test alerts still send).
- **Quiet hours** per service (UTC): no reminders in the window, the first alert still goes out.
- **Runbook link** per service, shown on the service page and added to every alert.
- **Alert log** on each incident: every alert sent, failed or skipped, and why.
- **Read-only API keys** (GET only, `403` on anything that changes data).
- **Incident search** by service name or reason.

**Public status page and account (batch 4)**
- **Announcement banner**, **accent colour** and **service groups** on the public page.
- **Download my data:** everything stored about your account as JSON (no passwords or secrets).

**Accounts and security**
- Register and login with JWT. Every user only sees their own services, incidents and data.
- **Account page:** change password (signs out other devices), edit the public page title and description, delete the account and all its data.
- **Activity log** of sign-ins and changes (90 days).
- Passwords hashed with bcrypt, rate limiting on login and the API, helmet headers, CORS allow-list,
  10 kb body limit, SSRF protection (private and localhost URLs are blocked for services and webhooks).

**UI and UX**
- Light and dark theme (remembers your choice), responsive down to phones, keyboard and screen reader friendly
  (labelled controls, focus handling in dialogs, reduced motion support).
- Dialogs instead of browser pop-ups, toast messages, loading skeletons, empty states and clear error states.

**Engineering**
- Interactive API docs (Swagger UI) at `/api/docs`.
- Docker Compose, GitHub Actions CI, graceful shutdown, config only from environment variables,
  TTL index that deletes checks older than 30 days, indexes synced on startup.

**Main workflow:** sign up -> add a service -> scheduler checks it -> it fails -> an incident opens and an
alert is sent -> add a note -> it recovers -> the incident resolves with its duration and the status page updates.

## 3. Technologies

| Area | Tools |
|---|---|
| Frontend | React 18, Vite, React Router, Axios, Recharts, lucide-react (plain CSS design system) |
| Backend | Node.js 20, net/tls (TCP and certificate checks), Express 4, express-validator, jsonwebtoken, bcryptjs, helmet, cors, express-rate-limit, morgan, node-cron, axios, nodemailer, swagger-ui-express |
| Database | MongoDB 7 with Mongoose 8 |
| Testing | Jest, Supertest, mongodb-memory-server, Vitest, React Testing Library |
| Quality | ESLint, Prettier |
| DevOps | Docker, docker-compose, nginx, GitHub Actions |

## 4. Architecture

```
 Browser (React SPA)  --HTTP/JSON + JWT-->  Express API  -->  MongoDB
                                                ^
 node-cron (every minute) --> scheduler --> checkService --> incidentService --> notificationService
                                              |                   |                     |
                                          HTTP check          MongoDB          webhook / email
                                          + TLS expiry
 Anyone  --> /status/<id> (public page) --> /api/public/status/<id> (no login, safe fields only)
```

Backend layers: **route -> controller -> service -> model**. Routes declare URLs, auth and validation,
controllers are thin, services hold the business logic, models define the data and indexes.

```
server/src
  app.js, server.js        Express app (exported for tests) and process start / graceful shutdown
  config/db.js             MongoDB connection and index sync
  models/                  User, Service, Check, Incident
  routes/ + validators/    URL map and express-validator rules
  controllers/             thin request handlers
  services/                authService, checkService, incidentService, notificationService,
                           sslService, statsService, publicStatusService
  jobs/scheduler.js        node-cron job
  middleware/              auth, rateLimit, errorHandler, notFound, validate
  docs/openapi.js          OpenAPI description served by Swagger UI
  utils/                   ApiError, asyncHandler, urlSafety, pagination, logger
client/src
  api/client.js            Axios instance (adds the token, handles 401) and API functions
  context/                 AuthContext, ToastContext
  hooks/useTheme.js        light/dark theme
  pages/                   AuthPage, Dashboard, ServiceDetail, Incidents, StatusPage, NotFound
  components/              Layout, Modal, ConfirmDialog, ServiceForm, ServiceList, UptimeBar, SslBadge, ...
```

**How a check works** (`checkService.performCheck`): send an HTTP GET with the service's timeout; it is UP only
if the status code equals `expectedStatus`; timeouts, DNS failures, refused connections and SSL errors become a
DOWN check with an error message and never crash the server. The check is saved, then the service status is
decided: UP resets the failure counter, a failure only flips the service to DOWN once `failureThreshold`
failures happen in a row. `incidentService` then opens or resolves an incident and `notificationService`
sends alerts (it never throws, so a broken webhook cannot break monitoring). The TLS certificate is read at
most every 6 hours per service.

**How incidents avoid duplicates:** an incident opens only on a transition into DOWN, and a MongoDB partial
unique index (`service` where `status = OPEN`) makes a second open incident impossible even if two checks race.

**How users are kept apart:** every service has an `owner`. Every query filters by the logged-in user's id, and
another user's id looks like "not found" (404), so ids cannot be probed. The same URL can be monitored by
different users (unique index on `owner` + `url`).

**Scheduler:** runs every minute, loads active services whose interval has elapsed (10 s slack, because a check
finishes a few seconds after the cron tick), checks them in batches of 10 with `Promise.allSettled`, logs a
failure per service so one bad service does not stop the rest, and an `isRunning` flag stops overlapping runs.

**Design decisions**
- Uptime % = UP checks / all checks in the window, 2 decimals. With no checks it is `null` (shown as "-" or a grey bar), not a misleading 100%.
- Private and localhost URLs are rejected for services and webhooks (SSRF protection). Set `ALLOW_PRIVATE_URLS=true` to monitor internal services on purpose.
- Login errors use one message for "unknown email" and "wrong password", so attackers cannot find valid emails.
- Plain JavaScript and a small set of well-known libraries, so every file is easy to read.

## 5. Data model and API

- **User:** name, email (unique), passwordHash, statusSlug (public page address).
- **Service:** owner, name, url, intervalMinutes, expectedStatus, timeoutSeconds, failureThreshold, isActive, isPublic, alertWebhookUrl, alertEmail, currentStatus, consecutiveFailures, lastCheckedAt, lastResponseTimeMs, sslExpiresAt.
- **Check:** service, status, statusCode, responseTimeMs, error, checkedAt (TTL index).
- **Incident:** service, status, startedAt, resolvedAt, durationSeconds, reason, notes[].

Every endpoint with examples is in [docs/API.md](docs/API.md). Run the app and open `/api/docs` for Swagger UI.

## 6. Setup

Prerequisites: Node.js 20+, and either MongoDB 7 (local or Atlas) or Docker.

```bash
git clone https://github.com/Sayyamjain1301/uptimeguard.git
cd uptimeguard
cp server/.env.example server/.env      # then set JWT_SECRET to a long random value
cp client/.env.example client/.env
cd server && npm install
cd ../client && npm install
```

## 7. Run

**Local development** (MongoDB must be running; set `MONGO_URI` and `JWT_SECRET` in `server/.env`; on macOS set `PORT=5001` in `server/.env` and `VITE_API_URL=http://localhost:5001/api` in `client/.env`):
```bash
cd server && npm run dev      # API on http://localhost:5000, docs on /api/docs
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
Set `JWT_SECRET` (and optional `SMTP_*` for email alerts) in a `.env` file next to `docker-compose.yml`
for anything beyond a local demo; see `.env.example`.

**Tests and lint:**
```bash
cd server && npm test && npm run lint
cd client && npm test && npm run lint
```

Open the app, click **Create an account**, then **Add service**.

## 8. Screenshots

| Dashboard | Dark mode |
|---|---|
| ![Dashboard](docs/screenshots/dashboard.png) | ![Dark mode](docs/screenshots/dashboard-dark.png) |

| Service detail | Public status page |
|---|---|
| ![Service detail](docs/screenshots/service-detail.png) | ![Status page](docs/screenshots/status-page.png) |

| Incidents with notes | Add service (validation) |
|---|---|
| ![Incidents](docs/screenshots/incidents.png) | ![Add service](docs/screenshots/add-service.png) |

| Edit service | Confirm delete |
|---|---|
| ![Edit service](docs/screenshots/edit-service.png) | ![Confirm delete](docs/screenshots/confirm-delete.png) |

| Monitors: TCP, keyword, heartbeat, tags | Heartbeat ping address |
|---|---|
| ![Monitors](docs/screenshots/dashboard-monitors.png) | ![Heartbeat](docs/screenshots/heartbeat.png) |

| Maintenance windows | Reports |
|---|---|
| ![Maintenance](docs/screenshots/maintenance.png) | ![Reports](docs/screenshots/reports.png) |

| API keys | Account and public page settings |
|---|---|
| ![API keys](docs/screenshots/api-keys.png) | ![Account](docs/screenshots/account.png) |

| Activity log | Email confirmation page |
|---|---|
| ![Activity](docs/screenshots/activity.png) | ![Subscribed](docs/screenshots/subscribe-confirmed.png) |

| Bulk actions | Import result |
|---|---|
| ![Bulk](docs/screenshots/dashboard-bulk.png) | ![Import](docs/screenshots/import-result.png) |

| Recurring maintenance | Incident page and badge |
|---|---|
| ![Maintenance](docs/screenshots/maintenance.png) | ![Incident](docs/screenshots/incident-page.png) ![Badge](docs/screenshots/status-badge.png) |

| Fetch open tabs | Paste links |
|---|---|
| ![Fetch open tabs](docs/screenshots/fetch-tabs.png) | ![Paste links](docs/screenshots/paste-links.png) |
| Extension popup | Install help (extension missing) |
| ![Popup](docs/screenshots/extension-popup.png) | ![Install](docs/screenshots/fetch-tabs-install.png) |

| Login | Mobile |
|---|---|
| ![Login](docs/screenshots/login.png) | ![Mobile](docs/screenshots/dashboard-mobile.png) |

The screenshots show real UI running against the Docker stack. The 60 days of history behind the uptime bars was
seeded into the database so the bars and charts have data; the current statuses, SSL dates and the incident
come from real checks.

## 9. Testing

- Backend: 412 tests (Jest, Supertest, in-memory MongoDB), about 96% statement coverage.
- Frontend: 162 tests (Vitest, React Testing Library).
- Manual checklist: [docs/TESTING.md](docs/TESTING.md). The whole UI was also driven in a real browser against
  the Docker stack (register, add services, checks, incident, notes, filters, themes, status page, mobile, logout)
  with no console errors.

Backend tests cover: validation of every field, auth (register, login, expired, forged and missing tokens),
data isolation between users, the checker (UP, wrong status, timeout, network error), failure threshold,
incident lifecycle and duplicate protection, alerts (webhook, email, failures, private addresses), SSL expiry,
daily uptime, public page privacy, pagination, scheduler behaviour, error middleware,
index migration, the API docs, acknowledge, escalation and reminder jobs, webhook formats and signing, test alerts, SLA budget, subscriber double opt-in, password change and account deletion, audit log, keyword/TCP/heartbeat monitors, custom requests, tags, maintenance windows, public updates, reports and CSV safety, and API keys.

Bugs found and fixed during development are in [docs/DEV_LOG.md](docs/DEV_LOG.md).

## 10. AI development experience

I used two AI tools. **Claude Code** generated the app (backend, frontend, tests, Docker, CI and docs) from my project brief and my later feature requests. **Code0** (VS Code extension) was used afterwards to explain, review and test the code. I treated every output as a suggestion to check, not an answer.

How I verified AI output: I ran lint and all tests after each change, ran the full flow end to end against a local server that I switched between 200 and 500, and tested Code0's claims directly. One claim was wrong (decimal and hex IPs are already normalised by Node, so they were not a gap), and Code0 also missed a real gap (`http://localhost.`), which I found and fixed. Two of Code0's findings were low value or only documentation, and I said so in the log.

## 11. Code0 tasks

Full details in [docs/CODE0_LOG.md](docs/CODE0_LOG.md).

1. **Explain the check and incident logic.** Asked for a plain-language walkthrough to confirm my understanding of the flow.
2. **Review SSRF protection.** Code0 listed possible gaps. I tested each one: decimal/hex IPs were already safe, IPv6 private ranges were a real gap. I fixed them and also fixed `localhost.`, then added tests.
3. **Explain the scheduler.** Confirmed the overlap guard and the multi-instance limit.
4. **Find scheduler bugs.** Code0 wrote two tests. One bug is unlikely in practice (the model always sets an interval), the other (a hung check keeps the lock) is a real weakness listed in Known Limitations.
5. **Write URL safety tests.** Code0 wrote 37 tests. I read them, ran them and extended them. Total backend tests: 133.
6. **Re-review SSRF protection.** Code0 added tests that lock in how numeric IP forms are handled. This agrees with my own result and corrects its earlier wrong claim.
7. **Check the two-factor code.** Code0 added tests on top of the RFC 6238 vectors and pointed out that replay protection lives in `authService`, not in `totp.js`.
8. **Find alert bugs.** Code0 found a real bug: a snoozed service also muted escalations, so it could never escalate. Fixed with a regression test.
9. **Scheduler and job edge cases.** Code0 added many tests. One of its findings (reminders stop after acknowledge) was wrong: that is the intended design. I kept the tests and fixed a misleading comment.

## 12. Known limitations and future work

- No password reset by email or email verification. Changing the password does sign out other devices; tokens otherwise last 7 days.
- SSRF protection checks the hostname only, not the resolved IP, so DNS rebinding is not covered. Redirects are followed (max 5) without re-checking the target.
- No on-call schedules or SMS/phone alerts. Escalation is one step (one extra contact). Quiet hours only mute reminders.
- Keyword checks look at the first 1 MB of the response. Response time is measured up to the first response headers.
- Checks run from one location (no multi-region confirmation). No ICMP ping monitor (needs raw sockets).
- Request headers are stored as plain text in the database (they can contain tokens). Use a dedicated read-only token.
- The scheduler runs inside the API process, so running several API instances would check each service several times. A hung check also keeps the scheduler's `isRunning` lock (found with Code0, see `scheduler.test.js`); axios timeouts make this unlikely.
- Uptime bars are per UTC day.
- The dashboard refreshes by polling every 30 s instead of live updates.

## 13. Author

Sayyam Jain, BTech Computer Science, MIT-WPU. GitHub: [Sayyamjain1301](https://github.com/Sayyamjain1301)

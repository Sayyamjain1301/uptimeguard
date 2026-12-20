# Testing

## Automated
```
cd server && npm test            # Jest + Supertest + mongodb-memory-server
cd server && npm run test:coverage
cd client && npm test            # Vitest + React Testing Library
```
The first backend run downloads a MongoDB binary (about 70 MB) and caches it.

What is covered: services CRUD and every validation rule, SSRF blocking, checks (UP, wrong status,
timeout, network error, custom expected status), incident open / no-duplicate / resolve / second outage,
notes and note validation, uptime maths, dashboard counts, scheduler (due logic, error isolation,
overlap guard), error middleware, and on the client the status badge, form validation, server field
errors, and dashboard loading, empty and error states.

## Manual checklist
Start the stack (`docker compose up --build`, or run server and client locally).

- [ ] Add a service with valid data. It appears in the table with status Unknown.
- [ ] Click "Check now". Status changes to Up and a response time shows.
- [ ] Wait one scheduler tick (up to a minute for a 1-minute service). A new check appears on the detail page.
- [ ] Add a service with URL `https://httpstat.us/500` (or a URL that returns an error). Check it. Status Down, an incident opens.
- [ ] Check it again. Still only one open incident.
- [ ] Add a note to the incident. The note appears.
- [ ] Edit the service so `expectedStatus` is 500, check again. Status Up, the incident becomes Resolved with a duration.
- [ ] Incidents page: All / Open / Resolved filters work.
- [ ] Dashboard search and status filter work.
- [ ] Invalid input: empty name, URL `ftp://x`, `http://localhost`, interval not in list. Each shows an error.
- [ ] Duplicate URL shows a 409 message.
- [ ] Delete a service: confirm dialog appears, service and its history are removed.
- [ ] Stop the API. The dashboard shows "Cannot reach the server" with a Retry button.
- [ ] Open `/some/bad/path`. The 404 page shows.

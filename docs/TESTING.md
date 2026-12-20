# Testing

## Automated
```
cd server && npm test            # Jest + Supertest + mongodb-memory-server (339 tests)
cd server && npm run test:coverage
cd client && npm test            # Vitest + React Testing Library (123 tests)
```
The first backend run downloads a MongoDB binary (about 70 MB) and caches it. CI runs lint, tests and the build on every push.

What is covered (backend): validation of every field, SSRF blocking (IPv4, IPv6, trailing dot), auth and tokens
(valid, expired, forged, missing), data isolation between users, checks (UP, wrong status, timeout, network error,
custom expected status), failure threshold, incident open / no-duplicate / resolve / second outage, notes,
alerts (webhook, email, broken webhook, private address), SSL expiry (stored, rechecked only when stale),
uptime and daily history, public status page privacy, dashboard counts, pagination, scheduler (due logic,
error isolation, overlap guard), error middleware, index migration, and the API docs.

What is covered (frontend): status badge, form validation and server field errors, auth page, login/logout and
protected routes, dashboard states (data, empty, error, delete confirmation, add dialog), uptime bars, SSL badge,
dialogs (Escape, confirm, cancel), pagination, toasts, public status page, and the format helpers.

## Manual checklist
Start the stack (`docker compose up --build`, or run server and client locally) and open the app.

**Account**
- [ ] Open `/` while logged out. You land on the login page.
- [ ] Register with an empty form. Each field shows an error. Register with valid data. You land on the dashboard.
- [ ] Log out, then log in with a wrong password. You see "Invalid email or password".
- [ ] Register a second account. It sees none of the first account's services or incidents.

**Services**
- [ ] Add a service with valid data. It appears with status Unknown and a toast confirms it.
- [ ] Click the play button ("Check now"). Status changes to Up and a response time shows.
- [ ] Wait one scheduler tick (up to a minute for a 1-minute service). A new check appears on the detail page.
- [ ] Add a service with URL `https://example.com/this-page-does-not-exist`. Check it. Status Down and an incident opens.
- [ ] Check it again. Still only one open incident.
- [ ] Set "Mark down after" to 3 on a healthy service, then point it at a failing URL: it stays Up for two failed checks and goes Down on the third.
- [ ] Edit the service (dialog), save, see the toast. Press Escape to close a dialog.
- [ ] Delete: a dialog asks first. Cancel keeps it, Delete removes it with its history.
- [ ] Invalid input: empty name, URL `ftp://x`, `http://localhost`, bad email. Each shows an error. A duplicate URL shows a message.

**Incidents**
- [ ] Add a note. It appears and a toast confirms it.
- [ ] Fix the URL (set expected status to match). Check again. The incident becomes Resolved with a duration.
- [ ] Filters All / Open / Resolved work. Pagination shows when there are more than 10.

**New monitor types and options**
- [ ] Add a monitor of type TCP with `tcp://github.com:443`. Check it. Status Up with a response time. A closed port (for example `tcp://example.com:81`, timeout 3) goes Down.
- [ ] `tcp://127.0.0.1:22` is rejected as a private address.
- [ ] Add an HTTP monitor with "Response body must contain" a word that is on the page: Up. With a word that is not on the page: Down with a "Keyword ... not found" error.
- [ ] Add headers (`X-Env: demo`) and tags (`prod, web`). The tags show as chips and appear in the tag filter.
- [ ] Set "Slow if slower than" to 50 ms on a normal site. After a check the row shows a Slow badge and no incident opens.
- [ ] Add a Heartbeat monitor. Open it, copy the ping address and run `curl -fsS <address>`. Reload: status Up. Stop pinging and wait interval + 1 minute: status Down and an incident opens.

**Maintenance, updates, reports and keys**
- [ ] Schedule a window that started 5 minutes ago for one service. It shows a Maintenance badge, "Check now" says it was skipped, and no incident opens while it is active.
- [ ] On an open incident, post a public update. It appears on the public status page; a private note does not.
- [ ] Reports: switch 7 / 30 / 90 days and download both CSV files. Open one in a spreadsheet.
- [ ] API keys: create a key, copy it, run `curl <api>/services -H "X-API-Key: <key>"` (200). Revoke it and repeat (401). The key cannot list or create keys.

**Acknowledge, escalation, test alerts, SLA**
- [ ] Open an incident and click Acknowledge. The button becomes "Acknowledged by <you>". Reports show a MTTA.
- [ ] Edit a service: set a webhook format (Slack/Discord/Teams), a signing secret, escalation 1 minute with an escalation email, reminders 15 minutes and an SLA target. Save, reopen: the secret field says a secret is saved and is never shown.
- [ ] Click "Test alert". You get one message per channel saying Sent or why it was skipped or failed.
- [ ] Reports shows SLA "Met" or "Breached" and the budget left.

**Subscribers** (needs `SMTP_HOST`; for a local test run a mail catcher such as MailHog and point SMTP at it)
- [ ] The public status page shows "Get updates by email". Subscribe: a confirmation email arrives. Open its link: "You are subscribed".
- [ ] Post a public update on a public service's incident: the confirmed address gets an email with an unsubscribe link. A pending (unconfirmed) address gets nothing.
- [ ] Open the unsubscribe link: "You are unsubscribed", and the address is gone from Account > Subscribers.

**Account and activity**
- [ ] Account: change the status page title and description. The public page shows them.
- [ ] Change password with a wrong current password: error. With the right one: success, and an older browser session is signed out on its next request.
- [ ] Activity lists sign-ins and changes, newest first.
- [ ] Delete a throwaway account: it asks for the password, then removes everything and logs you out. Logging in again fails.

**Alerts** (use a free webhook inspector URL, or a local receiver with `ALLOW_PRIVATE_URLS=true`)
- [ ] Set a webhook on a service. When an incident opens and when it resolves, a POST arrives with `incident.opened` / `incident.resolved`.
- [ ] A webhook pointing to `http://localhost/...` is rejected when saving.

**Public status page**
- [ ] Tick "Show on public status page" on one service only. Click "Status page" in the sidebar. Only that service appears.
- [ ] Open the page in a private window (no login). It works, shows no URLs or notes, and the banner matches the status.

**UI**
- [ ] Toggle dark mode, reload. The choice is remembered.
- [ ] Resize to phone width. The layout still works.
- [ ] Dashboard search and status filter work.
- [ ] Stop the API. The dashboard shows "Cannot reach the server" with a Retry button.
- [ ] Open `/some/bad/path`. The 404 page shows.
- [ ] Open `/api/docs`. Swagger UI loads and lists all endpoints.

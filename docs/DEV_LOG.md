# Development Log

Real bugs and decisions, recorded as they happened.

## Bugs found and fixed

### Bug 1: Tests hang, "existing index has the same name" error
- **Symptom:** `npm test` hung for minutes. Running the DB helper alone showed:
  `An existing index has the same name as the requested index ... service_1`.
- **Cause:** In `Incident.js` the `service` field had `index: true` AND the schema had a partial unique index
  `{ service: 1 }`. Both get the auto-name `service_1`, so MongoDB refused the second one. Because the setup
  (`beforeAll`) threw, the in-memory mongod kept running and Jest never exited.
- **Fix:** Removed `index: true` from the field, gave the partial unique index an explicit name
  (`one_open_incident_per_service`), and added a separate `{ service: 1, startedAt: -1 }` index for listing.

### Bug 2: `Missing required sub-document 'driver' in the client metadata document`
- **Symptom:** Under Jest, `mongoose.connect()` to the in-memory server failed with this error. The same code worked in plain Node.
- **Cause:** The newest major versions (mongoose 9 with MongoDB driver 7) do not work with Jest's sandboxed
  VM in this setup. I tried pinning an older mongod (7.0.14) and sharing typed arrays from the outer realm; neither fixed it.
- **Fix:** Use mongoose 8 (driver 6) and mongodb-memory-server 10. All tests connect and pass.

### Bug 3: 14 incident tests failed with "Name must be at least 2 characters"
- **Symptom:** After adding the incidents tests, every test in that file failed in `beforeEach`.
- **Cause:** The test data used service names `'A'` and `'B'`, which break the model rule (name 2-60 chars). The model was right, the test data was wrong.
- **Fix:** Renamed them to `Alpha` and `Bravo`.

### Bug 4: SSRF protection missed IPv6 and `localhost.`
- **Symptom:** `isPrivateUrl` returned false for `http://[fe80::1]`, `http://[fc00::1]`, `http://[::ffff:127.0.0.1]` and `http://localhost.`.
- **Cause:** The check only knew IPv4 ranges, `::1` and the exact name `localhost`.
- **Fix:** Added IPv6 unique-local (fc00::/7), link-local (fe80::/10), IPv4-mapped addresses and trailing-dot handling, with tests.

### Bug 5: `docker compose up` worked but the app returned 403 on macOS
- **Symptom:** All containers were healthy, but `curl localhost:5000/health` returned `403 Forbidden` with `Server: AirTunes`, and port 8080 answered with another app (Jetty).
- **Cause:** On macOS, port 5000 is used by AirPlay Receiver, and port 8080 was already used by another program on this machine. The published host ports clashed.
- **Fix:** Host ports are now configurable (`API_PORT`, `WEB_PORT`, with the old values as defaults), and the browser API URL and CORS origin follow them. Verified with `API_PORT=5001 WEB_PORT=8081`: health OK, client and SPA route 200, a real check of example.com is UP, localhost is blocked, CORS header matches, server runs as the non-root `node` user.

### Bug 6: after adding login, creating a service returned 409 "url already exists" but the list was empty
- **Symptom:** Found while driving the real UI against the Docker stack. Adding `https://example.com` failed with a 409, yet the dashboard showed no services.
- **Cause:** The Mongo volume was created by the first version of the app, which had a unique index on `url` alone (`url_1`). The new schema uses `{ owner, url }`, but Mongoose never drops old indexes, so an old service without an owner still blocked the URL for everyone.
- **Fix:** `syncIndexes()` now runs on startup (`config/db.js`) and drops indexes that are not in the schemas. Covered by `tests/db.test.js`, which recreates the old index first.

### Bug 7: a healthy big website was reported DOWN
- **Symptom:** Found when I added 17 real websites. `https://www.cloudflare.com` showed DOWN with `ERR_BAD_RESPONSE: maxContentLength size ... exceeded`, and an incident was opened, although the site answered 200.
- **Cause:** The check downloaded the whole body with axios `maxContentLength` of 1 MB, so a larger page made axios throw, and every error becomes DOWN. The body is only needed for keyword checks.
- **Fix:** The response is now streamed. Without a keyword check the stream is closed straight after the headers; with one, only the first 1 MB is read. Response time is now the time to the first response headers. Four tests in `batch5.test.js` (5 MB page is UP, keyword in the first MB is found, keyword after 1 MB is missing, wrong status still DOWN). The false incident resolved by itself on the next check.

## Decisions
- Plain JavaScript (CommonJS), no TypeScript, to keep the code easy to explain.
- Layering: route -> controller -> service -> model. Simple CRUD stays in the controller; check and incident logic lives in `services/`.
- SSRF protection: private/localhost URLs are rejected unless `ALLOW_PRIVATE_URLS=true`.
  Known limit: it checks the hostname only, not the DNS result, so DNS rebinding is not covered.
- Check history uses a MongoDB TTL index (`CHECK_RETENTION_DAYS`, default 30).

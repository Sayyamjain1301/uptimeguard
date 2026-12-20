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

## Decisions
- Plain JavaScript (CommonJS), no TypeScript, to keep the code easy to explain.
- Layering: route -> controller -> service -> model. Simple CRUD stays in the controller; check and incident logic lives in `services/`.
- SSRF protection: private/localhost URLs are rejected unless `ALLOW_PRIVATE_URLS=true`.
  Known limit: it checks the hostname only, not the DNS result, so DNS rebinding is not covered.
- Check history uses a MongoDB TTL index (`CHECK_RETENTION_DAYS`, default 30).

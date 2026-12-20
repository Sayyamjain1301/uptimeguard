# Viva / Interview Q&A

**1. What does the project do?** It checks websites and APIs on a schedule, stores the results, opens an incident when one goes down, closes it when it recovers, and shows it all in a dashboard.

**2. Why MERN?** One language (JavaScript) end to end. MongoDB fits check history (many small documents), Express is a thin API layer, React gives an interactive dashboard.

**3. Why Mongoose?** It gives schemas, validation, indexes and clear models on top of MongoDB.

**4. Explain the layers.** Route (URL + validation) -> controller (reads request, sends response) -> service (business logic) -> model (data). Each layer has one job, so logic is easy to test and change.

**5. How does the scheduler work?** `node-cron` fires every minute. It loads active services, keeps those whose interval has passed, and checks them in batches of 10 with `Promise.allSettled`. An `isRunning` flag prevents overlapping runs.

**6. Why 10 seconds of slack in the scheduler?** A check finishes a few seconds after the cron tick, so without slack a 1-minute service would be skipped every other tick.

**7. How are duplicate incidents prevented?** Two ways: the code only opens an incident on a transition into DOWN, and a MongoDB partial unique index allows only one OPEN incident per service. If two checks race, the second insert fails and is ignored.

**8. How is a check decided UP or DOWN?** UP only if the status code equals `expectedStatus`. Timeouts, DNS errors, refused connections and SSL errors are caught and stored as DOWN with an error message.

**9. How is uptime calculated, and why null when empty?** UP checks divided by all checks in the window, rounded to 2 decimals. With no checks I return null because 100% would be a false claim.

**10. How do you handle errors?** `asyncHandler` forwards thrown errors to one `errorHandler`, which maps CastError, validation errors, duplicate keys and bad JSON to proper 4xx codes with one JSON shape. In production unexpected errors show no details.

**11. What validation exists?** Server: express-validator on every route (types, lengths, URL format, interval list, ObjectId, note length) plus Mongoose rules. Client: the same rules for instant feedback, and server field errors are shown under the inputs.

**12. What is SSRF and what did you do?** A user could make the server request internal addresses. I reject localhost and private IP ranges when saving a URL. It checks the hostname only (DNS rebinding is a known limit), and `ALLOW_PRIVATE_URLS=true` turns it off on purpose.

**13. What security basics are in place?** helmet headers, CORS limited to the client origin, 10 kb JSON limit, only whitelisted fields can be set (no setting `currentStatus` from outside), search text is escaped before it becomes a regex, secrets only in env vars.

**14. What is the TTL index?** A MongoDB index on `checkedAt` that deletes checks older than 30 days automatically, so history does not grow forever.

**15. How did you test it?** Jest + Supertest against an in-memory MongoDB for the API, with `axios` mocked for the checker. Vitest + Testing Library for the UI. I also ran the real flow against a local server that I switched between 200 and 500.

**16. Tell me about a bug you fixed.** A field had `index: true` and the schema also declared a partial unique index on the same key, so both got the name `service_1` and MongoDB rejected one. Tests hung because setup threw. I named the partial index and removed the duplicate. (More in `docs/DEV_LOG.md`.)

**17. How do Docker and CI work?** Compose starts MongoDB (with a volume), the API (waits for Mongo to be healthy, has a `/health` check) and the client (built by Vite, served by nginx). GitHub Actions installs, lints, tests and builds on every push.

**18. How does graceful shutdown work?** On SIGTERM the app stops the cron task, stops accepting requests, then closes the MongoDB connection and exits.

**19. What would you improve?** JWT login per user, alerts (email/Slack), N consecutive failures before DOWN, an aggregate uptime endpoint, moving the scheduler to a separate worker.

**20. How did you verify AI-generated code?** (Answer honestly in your own words.) Read every file, ran lint and all tests, ran the app end to end, changed or rejected suggestions, and can explain each part.

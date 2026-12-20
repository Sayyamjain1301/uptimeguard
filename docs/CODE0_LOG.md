# Code0 Usage Log

Code0 v2.3.5 (VS Code extension `frigga.code0`). Date: 20 Dec 2026.

## Activity 1: Understand the check and incident logic
- Date/time: 20 Dec 2026
- Task given to Code0: "Read checkService.js and incidentService.js. Explain how performCheck and handleCheckResult work together. Walk through UP -> DOWN -> UP, as I would in a viva."
- What Code0 produced / how it helped: A plain-language walkthrough of the check, the status change and the incident open/resolve steps. No code changes.
- What I independently verified: Compared the explanation with the code and with the incident tests (`incidentService.test.js`) that cover the same UP -> DOWN -> UP path. Ran `incidentService.test.js` (UP -> DOWN opens one incident, repeated DOWN does not duplicate, DOWN -> UP resolves with a duration, second outage opens a new incident); all pass and match what Code0 explained. I found nothing wrong in the explanation.
- Final outcome: Used the explanation to confirm my own understanding of the flow.

## Activity 2: Review validation and SSRF protection
- Date/time: 20 Dec 2026
- Task given to Code0: "Review serviceValidators.js and urlSafety.js. List URLs that could bypass the SSRF protection (IPv6, decimal IP, hex IP, 0.0.0.0) with the smallest fix for each."
- What Code0 produced / how it helped: A list of suspected gaps: decimal/hex IP literals, missing IPv6 private ranges, DNS rebinding. No file changes.
- What I independently verified: I ran each suspected URL through `new URL()` and `isPrivateUrl`. **Decimal and hex IPs were NOT a gap**: Node converts `http://2130706433` and `http://0x7f.0.0.1` to `127.0.0.1`, which was already blocked. **IPv6 was a real gap**: `[fe80::1]`, `[fc00::1]` and `[::ffff:127.0.0.1]` were allowed. I also found `http://localhost.` (trailing dot) was allowed, which Code0 did not mention. DNS rebinding is real but needs a larger change, so it stays in Known Limitations.
- Final outcome: I fixed IPv6 private ranges, IPv4-mapped IPv6 and the trailing dot in `urlSafety.js` and added tests for each.

## Activity 3: Explain the scheduler
- Date/time: 20 Dec 2026
- Task given to Code0: "Read scheduler.js. What happens if a check takes longer than a minute? If two API instances run at once? Suggest the simplest improvement."
- What Code0 produced / how it helped: Explanation of the `isRunning` guard, the batch loop and the limits when running several instances. No code changes.
- What I independently verified: Matched the answer to the code and to my own README limitation that the scheduler runs inside the API process (several instances would check twice). Ran `scheduler.test.js` (due logic, error isolation, overlap guard); all pass. The answer matched the code: a second tick is skipped while `isRunning` is true, and nothing stops two API instances from checking the same service.
- Final outcome: Confirmed my understanding of the scheduler. I kept the single-process design and listed multi-instance as future work.

## Activity 4: Find scheduler bugs and prove them with tests
- Date/time: 20 Dec 2026
- Task given to Code0: "Find bugs or edge cases in isDue and runDueChecks. Explain how each would fail and write a Jest test in scheduler.test.js that proves it. Do not change existing tests."
- What Code0 produced / how it helped: Two new tests in `server/tests/scheduler.test.js`. (1) `isDue` returns false forever if `intervalMinutes` is undefined (NaN comparison). (2) `runDueChecks` stays locked forever if one check never settles.
- What I independently verified: Ran the full suite and lint (all pass, existing tests untouched). Judged each finding: (1) is low risk, because the Mongoose model gives `intervalMinutes` a default of 5 and an enum, so a saved service never has it missing. (2) is a real weakness, because `isRunning` has no timeout; axios's own timeout makes it unlikely but not impossible. Both tests assert the current (buggy) behaviour, so they document the issue instead of fixing it.
- Final outcome: Kept both tests as documentation. Listed the hung-check lock in README Known Limitations.

## Activity 5: Write unit tests for URL safety
- Date/time: 20 Dec 2026
- Task given to Code0: "Write Jest unit tests for isHttpUrl, isPrivateUrl and isPrivateHost in server/tests/urlSafety.test.js, in the style of the other tests."
- What Code0 produced / how it helped: `server/tests/urlSafety.test.js` with 37 tests (valid and invalid URLs, private IPv4 ranges, IPv6, localhost, bad input).
- What I independently verified: Ran `npm test` and `npm run lint`, read the test file, and extended it with the IPv6 and trailing-dot cases from Activity 2. Total backend tests: 133, all passing.
- Final outcome: Tests merged into the repo.

# Round 2 (after the batch 1-5 features)

Same tool and date. Four more tasks, run after the app had grown a lot. For prompts 1 and 2 I only have Code0's final "done, tests added" message, so the notes below are based on the diff it left in the repo.

## Activity 6: Re-review SSRF protection
- Date/time: 20 Dec 2026
- Task given to Code0: Review `urlSafety.js` and `targets.js` for SSRF holes (IPv6, IPv4-mapped IPv6, decimal/hex/octal IPs, trailing dots, redirects, metadata address), show a failing input for each real hole, and add Jest tests.
- What Code0 produced / how it helped: Tests in `urlSafety.test.js` for decimal, hex, octal and shorthand IP forms (`2130706433`, `0x7f000001`, `017700000001`, `127.1`) and for the decimal form of the cloud metadata address. It reported no new bypass.
- What I independently verified: Ran the tests (all pass). This agrees with my own result in Activity 2: Node's URL parser turns these forms into dotted decimal before `isPrivateHost` sees them, so they are not a bypass. Code0's first answer in Activity 2 said they were, so this run corrects that earlier claim. Redirects are still not covered and stay in Known Limitations.
- Final outcome: Kept the tests as a guard against a future change of URL parsing.

## Activity 7: Check the two-factor (TOTP) code
- Date/time: 20 Dec 2026
- Task given to Code0: Explain `totp.js` line by line, check it against the RFC 6238 vectors and add missing tests (replay, timing, clock drift).
- What Code0 produced / how it helped: Three extra tests in `batch5.test.js`: the RFC vectors run through `verify()` (not only `codeForStep`), whitespace and numeric input, and a test that documents that `verify()` alone does not stop replay.
- What I independently verified: Ran the tests (pass). The replay point is correct: `totp.js` only reports which 30 second step matched, and the replay check (`step <= totpLastStep`) lives in `authService.consumeCode`. I also proved the replay protection in a real browser login earlier (a second login with the same code is rejected).
- Final outcome: Kept the tests. No code change was needed.

## Activity 8: Find bugs in alerts (snooze, quiet hours, retry, delivery log)
- Date/time: 20 Dec 2026
- Task given to Code0: Find bugs in `notificationService.js` for snooze, quiet hours, webhook retry and the delivery log; failing test first, then the smallest fix.
- What Code0 produced / how it helped: One real finding. A snoozed service also muted `escalated` alerts. Escalation fires only once per incident (`escalatedAt` is set even when the alert was muted), so an incident on a snoozed service could never escalate. It added a regression test and a one-line fix.
- What I independently verified: Read the code and the diff. Confirmed `incidentJobs.js` sets `escalatedAt` whether or not the alert was sent, so the bug was real. Full suite and lint pass. I improved the comment on `muteReason` and renamed the test (it said "BUG" even after the fix).
- Final outcome: Fixed. Escalations are now exempt from snooze, like test alerts. Quiet hours already only affected reminders.

## Activity 9: Scheduler and incident job edge cases
- Date/time: 20 Dec 2026
- Task given to Code0: List untested edge cases in `scheduler.js` and `incidentJobs.js`, write Jest tests, report which fail.
- What Code0 produced / how it helped: New `incidentJobs.test.js` (overlap guard, escalate once, no escalation without a contact, repeated reminders, service deleted mid-run) and heartbeat `isDue` tests in `scheduler.test.js`. It flagged one "bug": reminders stop once an incident is acknowledged, and left it as a failing test.
- What I independently verified: **This finding was a false positive.** Stopping reminders after acknowledgement is the intended design and is documented in `docs/API.md` ("stops escalation and reminders"). The misleading part was one comment in `incidentJobs.js` ("while it stays open"), which I rewrote. I changed the failing test so that it asserts the intended behaviour. The other new tests are valid and pass.
- Final outcome: Kept the new tests, fixed the comment, no behaviour change. Suite: 408 backend tests, all passing.

Prompt 4 (refactor `serviceController.js`) was only at the plan stage when this log was written, so it is not counted.

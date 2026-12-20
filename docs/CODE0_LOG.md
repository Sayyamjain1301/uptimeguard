# Code0 Usage Log

Code0 v2.3.5 (VS Code extension `frigga.code0`). Date: 20 Dec 2026.

## Activity 1: Understand the check and incident logic
- Date/time: 20 Dec 2026
- Task given to Code0: "Read checkService.js and incidentService.js. Explain how performCheck and handleCheckResult work together. Walk through UP -> DOWN -> UP, as I would in a viva."
- What Code0 produced / how it helped: A plain-language walkthrough of the check, the status change and the incident open/resolve steps. No code changes.
- What I independently verified: Compared the explanation with the code and with the incident tests (`incidentService.test.js`) that cover the same UP -> DOWN -> UP path. Ran `incidentService.test.js` (UP -> DOWN opens one incident, repeated DOWN does not duplicate, DOWN -> UP resolves with a duration, second outage opens a new incident); all pass and match what Code0 explained. I found nothing wrong in the explanation.
- Final outcome: Used the explanation to prepare my viva answers (see `docs/VIVA_QA.md`).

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
- Final outcome: Confirmed my understanding for the viva. I kept the single-process design and listed multi-instance as future work.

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

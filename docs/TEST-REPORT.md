# Test report, 28 December 2026

**Update, same day: bugs 1 and 2 are fixed on this branch** (see "Fixes" at the end). The tables below are the original results; the current results are in the Fixes section.

Tests written against what Oluso promises shop owners, run on `main` at `54be464`. Only test shops made inside the tests were used (made-up `.example` addresses served from memory), no live keys and no real customer data. No app code was changed. Failing tests are left failing on purpose: each one is a bug.

## How to run

```bash
npm test -w @flowguard/worker      # scan, checkout flow, schedule, alerts, isolation (about 2 minutes)
npm run test:e2e -w @flowguard/web # public replay masking and signed-out access (builds the app)
npm test -w @flowguard/shared      # existing unit tests
```

The isolation tests need Postgres server binaries (`initdb`); they skip themselves otherwise.

## Result

| Area | Tests | Passed | Failed |
|---|---|---|---|
| Free scan (`apps/worker/test/scan.test.ts`) | 6 | 4 | 2 |
| Checkout flow (`flow.test.ts`) | 8 | 8 | 0 |
| Schedule (`schedule.test.ts`) | 13 | 12 | 1 |
| Alerts (`alerts.test.ts`) | 7 | 6 | 1 |
| Customers kept apart, limits (`isolation.test.ts`) | 16 | 14 | 2 |
| Public replay and signed-out access (`apps/web/tests/public-replay.test.mjs`) | 9 | 7 | 2 |
| **New tests** | **59** | **51** | **8** |
| Existing shared unit tests | 12 | 12 | 0 |

## Bugs found

| # | Severity | What happens | Test |
|---|---|---|---|
| 1 | High | **Passwords can show on public replay links and in alerts.** A password written without quotes (`Type Hunter2025! into the password field`) or a passphrase with spaces (`“correct horse battery staple”`) is not masked. The builder accepts both. | public-replay: unquoted password, passphrase |
| 2 | High | **The phone-layout check in the free scan never fires on an ordinary wide page.** On a phone-sized screen Chrome zooms a too-wide page out to fit, and the scanner compares the page with that zoomed width (`window.innerWidth`) instead of the phone's 390 px. A 900 px table is reported as fine. | scan: finds a broken link, a page too wide… |
| 3 | Medium | **"Hourly" can't keep up.** The scheduler runs at most 20 flows per hour for the whole service (`FLOWGUARD_MAX_RUNS_PER_TICK`). One customer using the full 25-flow allowance already gets some flows only every other hour; with three such customers, flows run every 3–4 hours. Nothing is starved completely. | schedule: full 25-flow allowance |
| 4 | Medium | **One account can go past 25 flows** by creating another workspace (allowed by the database rules); each extra workspace also gets its own turn in the scheduler. | isolation: one account can't get past 25 flows |
| 5 | Low now, High once billing starts | **A customer can change their own plan** (e.g. to `team`) through the database API. | isolation: can't change their own plan |
| 6 | Low–medium | **"Leave Slack empty to turn Slack alerts off" isn't true** when the worker's optional `SLACK_WEBHOOK_URL` is set: that customer's failures go to the operator's Slack channel. | alerts: no Slack channel set |
| 7 | Low | **Link checks for files ignore the proxy setting.** `browser.ts` says both the browser and the link checker use `HTTPS_PROXY`; only the browser does. Behind a proxy, healthy PDF/image links are reported broken. Doesn't affect GitHub Actions. | scan: link checks use the same proxy |

## What passed

- The scan finds a broken link (and the page it's on), a JavaScript error (one entry when the same error is on every page), records a homepage video, gives a healthy shop 100, and never touches localhost or the cloud metadata address.
- A working checkout passes all steps first time; a broken Pay button fails, re-run once to confirm, with the JavaScript error, the failing API call, a "JavaScript error" explanation, a video and a failure screenshot; a fail-then-pass run is marked flaky; missing text and missing buttons fail at the right step; private addresses are refused.
- Card and password fields are blacked out in step screenshots; the email field isn't.
- Every schedule the app offers is understood by the worker; hourly/6-hourly/daily flows run once per period, late GitHub ticks still run them, and the GitHub job runs every hour.
- A confirmed failure is saved with its video and screenshots and sends one Slack message and one email with the replay link; passing and flaky runs alert nobody; email can be switched off; non-Slack webhook addresses are never called.
- Customers can't see, change, delete or add to each other's workspaces, Slack addresses, flows, runs or stored recordings; customers can't write their own run results; anonymous visitors can list nothing; replay links follow the "public links" switch; short or guessed tokens open nothing; the 25-step, 25-flow and schedule limits hold.
- Signed-out visitors are sent to the login page and get 401 from every API route that changes or reads account data.

## Not tested, and why

- **Real Supabase and real GitHub Actions.** Tests use a local Postgres with the real migrations, a fake Supabase API for the worker, and call the worker directly, so the hosted project's settings (auth emails, storage limits, cron reliability) aren't covered.
- **AI resolvers (Anthropic, Gemini, Groq).** No live keys by design; only the built-in plain-English resolver was used.
- **Sending real Slack messages and emails.** They were captured, not sent.
- **Real payment pages (Paystack, Flutterwave).** Only test shops that imitate them.
- **The video can't be masked.** Card and password fields show in recordings as typed; this is by design and only documented.
- **Sign-up, log-in and password emails** need a real Supabase project.

## Fixes (bugs 1 and 2 only)

**1. Passwords on public replay links and in alerts.** Two causes, both fixed:

- *The masking missed values written without quotes or with spaces.* `redactSecrets` (packages/shared) now recognises how a value is typed into a secret field, quoted or not, one word or several: "Type X into the password field", "Fill the PIN with X", "Set the password to X", "Enter X as the password", also inside error messages that quote the step. Values typed into ordinary fields (email, name, coupon) and fresh-value placeholders like `{{random_password}}` are left alone. The public page, Slack alerts and emails all use this one function.
- *The database handed the raw run to anyone holding the link.* The replay page read runs through `get_public_run(token)`, which the public (anon) key could also call directly, returning passwords unmasked (checked: three copies of the password came back). Migration `0007_server_only_replays.sql` adds `get_replay_for(token, viewer)`, callable only with the service-role key, and stops the public roles calling `get_public_run`. The web server (`apps/web/lib/replay.ts`) uses the new function and falls back to the old one until the migration is applied.

**2. The free scan's phone check.** The scanner compared the page with `window.innerWidth`, which on a phone grows to the page's width when the browser zooms a too-wide page out. It now compares with the phone's width (390 px).

### Results after the fixes

| Suite | Tests | Passed | Failed |
|---|---|---|---|
| Shared unit tests (12 existing + 4 new masking tests) | 16 | 16 | 0 |
| Worker (scan, flow, schedule, alerts, isolation; 1 new isolation test) | 51 | 45 | 6 |
| Web (public replay masking, signed-out access) | 9 | 9 | 0 |
| **All** | **76** | **70** | **6** |

Type checks and the web build pass.

Changed tests, and why: the three replay tests in `isolation.test.ts` called `get_public_run` as an anonymous visitor, which is the hole that was closed; they now call `get_replay_for` the way the website does and check the same rules. The web test's fake Supabase answers `get_replay_for` too and has a (fake) service key, so it exercises the production path. No assertion was loosened.

### Still failing (not fixed, as agreed)

Bugs 3–7 above, plus one the phone-check bug was hiding:

| # | Severity | What happens | Test |
|---|---|---|---|
| 8 | Medium | **A missing page is counted twice in the free scan.** The browser logs "Failed to load resource: 404" when the scanner opens it, and the scan reports that as a JavaScript error as well as a broken link, so one broken link costs 20 points and the report wrongly says a button may not work. | scan: finds a broken link, a page too wide… (now fails at the JavaScript-error count) |

### Runs saved before the fix

Runs already saved keep the step text as it was written, including any password, and Slack messages and emails already sent can't be recalled. Once migration 0007 is applied, a saved run can only be read through the website, which masks it, so old replay links no longer show those passwords. The owner still sees their own steps unmasked in the app. Nothing was changed or deleted. If you want to go further, a one-off read-only check can list runs whose steps type into password or PIN fields, so those customers can be told to change that test password.

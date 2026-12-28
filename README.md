# Oluso

Uptime monitoring for user journeys. ("Oluso" is Yoruba for guardian. The project started as FlowGuard; the repo, package names and `FLOWGUARD_*` settings keep that name.)

Describe a journey in plain English ("type `Buy milk` into the new todo input and press Enter",
"click the Active filter"). Oluso runs it on a schedule in a headless Chromium browser,
works out which element each step means, and when something breaks you get a video replay,
the console and network errors, a Slack alert and a public link you can send to whoever has
to fix it.

There is also a free **instant site scan**: paste a URL and in 60 seconds it crawls up to 15
pages looking for broken links, mobile layouts that scroll sideways, and uncaught JavaScript
errors.

Everything here runs on free tiers. Nothing in the default path costs money.

| Need | What we use | Cost |
|---|---|---|
| Web app | Next.js on Vercel Hobby | free |
| Database, auth, video storage | Supabase free project | free |
| Running browsers on a schedule | GitHub Actions cron | free (public repo; 2,000 min/month private) |
| Working out which element a step means | built-in heuristic, or Gemini / Groq free tier | free |
| Alerts | Slack incoming webhook | free |

## How it fits together

```
apps/web          Next.js 16 (App Router, Tailwind v4). Dashboard, flow builder, replay
                  pages, public scanner landing. Shows demo data until Supabase is set up.
apps/worker       Node + Playwright.
  src/executor.ts   runs a flow: open URL → snapshot DOM → resolve step → act → record
  src/snapshot.ts   stamps data-fg-id on visible elements, returns a compact list
  src/resolvers/    heuristic (no key) | gemini | groq | anthropic, all validated with zod
  src/scanner.ts    the free 60-second site scan
  src/persist.ts    uploads video/diagnostics, writes flow_runs, sends Slack alerts
  src/cli/          prototype, scan, run-due (the scheduler entry point)
  src/queue.ts      BullMQ worker: same executor, for when cron is not enough
packages/shared   zod schemas + types shared by web and worker
supabase/migrations/0001_init.sql   tables, row-level security, signup trigger,
                  get_public_run(token), private `replays` bucket
.github/workflows scheduled-runs.yml (hourly cron), ci.yml (typecheck + build)
docs/             PLAN.md (spec), design-reference/ (Figma export), examples/ (real output)
```

A run, step by step:

1. GitHub Actions wakes up every hour and runs `run-due`.
2. `run-due` asks Supabase for active flows whose cron schedule has come round since their last run.
3. For each flow, Playwright opens the start URL (desktop 1440×900 or iPhone-sized 390×844) and records video.
4. For each step it takes a snapshot of the visible page: buttons, links, inputs, headings, list items, each tagged `data-fg-id="N"`.
5. The resolver turns the sentence plus that list into actions like `{ action: "click", target_id: "9", reasoning: "…" }`. Every resolver's output is checked by the same zod schema.
6. Playwright performs the actions. Console errors, uncaught exceptions, responses ≥ 400 and failed requests are logged the whole time.
7. The video, `diagnostics.json` and (on failure) `failure.png` go into the private `replays` bucket; a `flow_runs` row is written with a random share token.
8. On failure, Slack gets a message with a button to `/replay/<token>`. That page reads the run through `get_public_run(token)`, so a stranger with the link sees that one run and nothing else.

### When something goes wrong

- **A step can't be done** (button covered, disabled, renamed): Oluso takes a fresh look at the page and re-resolves that step once, excluding the element that didn't work. Steps that pass this way are marked `healed`.
- **A run fails**: scheduled runs are re-run once before anyone is alerted. Fail-then-pass is recorded as **flaky** and not alerted; fail-then-fail is a real failure. The first attempt is kept under `attempt-1/`. (`--retries 1` does the same for the prototype.)
- **Explaining it**: every failure is classified (site down, JavaScript error, server error, element missing, text never appeared, wrong page, element not usable) into one plain sentence with a suggested fix and the console/network evidence. That sentence leads the Slack alert and the replay page.
- **Timeline**: a small JPEG is saved after every step (`steps/step-01.jpg`, …) alongside the video.

### Choosing a resolver

Set `FLOWGUARD_RESOLVER`:

| Value | Needs | Notes |
|---|---|---|
| `heuristic` | nothing | Default. Keyword, quoted-text and role matching with synonyms (sign up/register, log in/sign in, cart/bag/basket, checkout/place order). Handles click / type into / press / go to / check that "X" is visible / URL contains. |
| `gemini` | `GEMINI_API_KEY` (free at aistudio.google.com) | `gemini-2.5-flash` in JSON mode. Picked automatically when the key is set and `FLOWGUARD_RESOLVER` is empty. |
| `groq` | `GROQ_API_KEY` (free at console.groq.com) | `llama-3.3-70b-versatile`, OpenAI-compatible JSON mode. |
| `anthropic` | `ANTHROPIC_API_KEY` (paid) | `claude-opus-5-5`, structured output, low effort. Optional. |

If an LLM call fails (rate limit, outage) the step falls back to the heuristic, so a free-tier hiccup doesn't page you. With `anthropic`, the chain is Claude → Gemini (if `GEMINI_API_KEY` is set) → heuristic, so runs keep working when paid credits run out or expire.

## Run it on your Windows PC

You need **Node.js 20 or newer** (22 LTS recommended, from nodejs.org) and **Git**. These commands work the same in PowerShell, Command Prompt and Git Bash.

```bash
git clone https://github.com/Sneakyorca/Flow-Guard.git
```

```bash
cd Flow-Guard
```

```bash
npm install
```

Download the Chromium build Playwright uses (one time, about 150 MB):

```bash
npm run setup:browser
```

### The prototype

Runs the default demo: add "Buy milk" on the TodoMVC demo, check it is listed, click "Active".

```bash
npm run prototype
```

Output lands in `runs\<run-id>\`: `video.webm` (open it in Chrome or VLC), `diagnostics.json`, and `failure.png` if a step failed. The process exits with code 0 when the flow passes and 1 when it fails.

Your own flow (steps separated by `|`, or put one per line in a file and use `--steps-file`):

```bash
npm run prototype -- --url https://demo.playwright.dev/todomvc --viewport mobile --steps "Type 'Buy milk' into the new todo input and press Enter | Assert 'Buy milk' is in the list | Click the 'Active' filter"
```

On Windows, use single quotes inside the double-quoted `--steps` value as above; the resolver accepts both. Add `--resolver gemini` to try the LLM resolver once you have a key in `.env`. Set `HEADFUL=1` to watch the browser.

### The free scanner

```bash
npm run scan -- --url https://books.toscrape.com
```

Writes `runs\scan-…\report.json` and a homepage `video.webm`. Add `--external` to also check links to other sites.

### The web app

```bash
npm run dev
```

Open http://localhost:3000. With no `.env` it shows demo data, so you can click through every screen.

```bash
npm run build
```

```bash
npm run typecheck
```

## Free-tier setup, end to end

Do these in order. Each one is free; none needs a credit card.

### 1. Supabase (database, login, video storage)

1. Sign up at supabase.com and create a project (free plan). Pick the region closest to your users.
2. Open **SQL Editor → New query**, paste the whole of `supabase/migrations/0001_init.sql`, and click **Run**. Then do the same, in order, with every other file in `supabase/migrations/`:

   | File | What it adds |
   |---|---|
   | `0001_init.sql` | tables, row-level security, the trigger that gives every new user a workspace, `get_public_run`, the private `replays` bucket |
   | `0002_step_timeline_and_flaky.sql` | per-step screenshots, flaky-run columns |
   | `0003_lock_trigger_function.sql` | the signup trigger can't be called through the API |
   | `0004_alert_settings_and_private_replays.sql` | "Email me" and "Public replay links" switches |
   | `0005_public_scan_limits.sql` | indexes for the free scan's rate limits |
   | `0006_flow_limits.sql` | limits the database enforces itself: 25 flows per workspace, 1–25 steps, only the offered schedules, http(s) start pages |
   | `0007_server_only_replays.sql` | replay links are read only by the web server (service role), which masks passwords and tokens before showing a run; the public key can no longer read runs directly. Deploy the web app first, then run this. |
3. Open **Project Settings → API** and note the **Project URL**, the **anon public** key and the **service_role** key. The service role key bypasses security: only ever put it in GitHub secrets, Vercel server env and your local `.env`, never in browser code.
4. Copy `.env.example` to `.env` in the repo root and fill in `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`.

5. Open **Authentication → URL Configuration**. Set **Site URL** to where the app runs (`http://localhost:3000` while testing, your Vercel URL later) and add `http://localhost:3000/auth/callback` and `https://<your-vercel-url>/auth/callback` under **Redirect URLs**. The sign-up confirmation email links there.

Now `npm run dev` → **Start free** on the landing page → confirm the email → you land in your own empty workspace. Add a flow with **New flow**. Signed-out visitors to `/monitors`, `/flows`, `/alerts` and `/settings` are sent to `/login`; `/`, `/scan` and `/replay/<token>` stay public.

Check scheduled runs locally (needs the `.env` above): `npm run run-due -- --dry-run` lists due flows, `npm run run-due` runs them.

### 2. Gemini key (optional, free)

1. Go to aistudio.google.com, sign in with a Google account, click **Get API key → Create API key**.
2. Put it in `.env` as `GEMINI_API_KEY=…`. Leave `FLOWGUARD_RESOLVER` empty and Gemini is used automatically.

The free tier has per-minute limits; each step is one small request. If you hit the limit the heuristic takes over for that step.

### 3. GitHub Actions (the scheduler)

In your GitHub repo: **Settings → Secrets and variables → Actions → New repository secret**. Add:

| Secret | Value |
|---|---|
| `SUPABASE_URL` | your Project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | the service_role key |
| `PUBLIC_APP_URL` | your Vercel URL, e.g. `https://oluso-cyan.vercel.app` (no trailing slash) |
| `ANTHROPIC_API_KEY` | optional, paid; used first when set, falls back to Gemini, then the heuristic |
| `GEMINI_API_KEY` | optional, free tier |
| `GROQ_API_KEY` | optional, free tier |
| `SLACK_WEBHOOK_URL` | optional; used when a workspace has no webhook of its own (must be a `https://hooks.slack.com/services/…` address) |
| `BREVO_API_KEY`, `ALERT_FROM_EMAIL` | optional free email alerts (brevo.com, one verified sender) |

Optional repository **variables** (same page, Variables tab): `FLOWGUARD_RESOLVER` (force `anthropic`/`gemini`/`groq`/`heuristic`), `RETAIN_PASSING_DAYS`, `RETAIN_FAILED_DAYS`, `RETAIN_RUN_ROWS_DAYS`, `RETAIN_SCAN_DAYS`.

Worker tuning that only applies when you run it yourself (not passed by the workflows): `FLOWGUARD_MAX_RUNS_PER_TICK` (default 20), `FLOWGUARD_RETRY_ON_FAILURE` (default 1), `FLOWGUARD_CONCURRENCY` (BullMQ, default 2), `ANTHROPIC_MODEL`, `GEMINI_MODEL`, `GROQ_MODEL`, `FLOWGUARD_TEST_EMAIL_DOMAIN`, `HEADFUL=1` (watch the browser).



`.github/workflows/scheduled-runs.yml` then runs every hour (at minute 7). Without the Supabase secrets it logs "skipping" and exits green. To run it now: **Actions → Scheduled flow runs → Run workflow** (you can paste a single flow id). A Slack webhook comes from api.slack.com/apps → your app → **Incoming Webhooks**.

**Minutes.** GitHub Actions is unlimited on public repos; private repos get 2,000 free minutes a month, billed per started minute per job. Measured on 25 Nov 2026 before the change: a tick that runs one flow took about 69 s (npm install 13 s, Chromium download and system libraries 22 s, the flow 25 s), and a tick with nothing due about 38 s, both of which can bill 1–2 minutes. The workflow now (a) counts due flows with a cheap query before touching the browser and skips the download when nothing is due, and (b) caches the Chromium download between runs (`actions/cache`, keyed on the Playwright version), so only the system libraries are installed on a cache hit. Expect about 1 billed minute per hourly tick, roughly 720 minutes a month, plus about 25 s per extra flow. Check the real numbers under **Actions → a run → Usage**; if they drift up, see `docs/OWNER-TODO.md`.

### 4. Vercel Hobby (the web app)

1. Sign in at vercel.com with GitHub and **Import** this repository. Name the project `oluso`.
2. Set **Root Directory** to `apps/web`. Vercel detects Next.js and the npm workspace automatically.
3. Under **Environment Variables** add (tick **Sensitive** on the last three):

   | Name | Value | Used for |
   |---|---|---|
   | `NEXT_PUBLIC_SUPABASE_URL` | Project URL | everything live |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY` | publishable / anon key | everything live |
   | `SUPABASE_SERVICE_ROLE_KEY` | service_role key | replay videos, delete flow, delete account, free scan |
   | `GITHUB_DISPATCH_TOKEN` | fine-grained token, this repo only, **Actions: Read and write** | **Run now**, **Save and run now**, the free scan |
   | `SCAN_IP_SALT` | any long random text | hashing visitor IPs for the free scan's rate limit |

   Optional: `GITHUB_REPO` (default `Sneakyorca/Flow-Guard`), `NEXT_PUBLIC_APP_URL` (only for a custom domain; Vercel supplies its own URL otherwise). The AI keys are **not** needed on Vercel; only the GitHub workflows use them.
4. Deploy, then put the URL into the `PUBLIC_APP_URL` GitHub secret and into Supabase's Site URL / Redirect URLs (step 1.5). After changing any variable, **Redeploy**: Vercel only reads them at deploy time.

If **Run now** or the free scan fails, the message now says why: GitHub answered 401 (token wrong or expired: paste a fresh one and redeploy), 403 (token lacks Actions write) or 404 (token can't see this repository).

### Scaling past GitHub Actions (later)

`apps/worker/src/queue.ts` is a BullMQ worker using the same executor. Point `REDIS_URL` at Redis (Upstash's free tier is enough for low volume), run `npm run queue` on any always-on machine, and enqueue runs with `enqueueFlowRun({ flowId })`.

## Production limits: read before taking money

Everything above is free. These are the points where "free" stops being true or something quietly breaks. Checked against the code and the providers' published terms on 29 Nov 2026; re-check the providers' pages before you rely on a number.

| Limit | What happens | What to do |
|---|---|---|
| **Vercel Hobby is for non-commercial use only** (Vercel's terms) | Fine for the free beta; not allowed once customers pay | Move to Vercel Pro (about $20/month) before the first invoice, or host the web app on a free tier that allows commercial use (e.g. Cloudflare Workers/Pages; `/api/scans` uses Node's DNS lookup, so check runtime support first) |
| **GitHub turns off scheduled workflows after 60 days with no commits** (public repos) | Hourly runs stop silently. A week later Supabase may also pause (below) | Push any commit, or press **Run workflow**, at least every 60 days. GitHub emails a warning first |
| **Supabase free projects pause after about 7 days of inactivity** | Login, dashboard and runs all fail until you press **Restore** in Supabase | The hourly job keeps the project active as long as it runs, so this mostly follows from the GitHub limit above. Upgrade to Pro (about $25/month) for paying customers: it also adds daily backups |
| **Supabase free: 500 MB database, 1 GB storage, no backups** | New recordings fail to upload when storage is full | Old recordings are deleted automatically (7 days passing, 30 days failed). Watch **Project Settings → Usage** |
| **GitHub's hourly cron is best-effort** | Runs can start 5–20 minutes late, and GitHub can drop a tick when busy | Don't promise customers an exact minute. "About hourly" is honest |
| **One hourly job runs at most 20 flows** (`FLOWGUARD_MAX_RUNS_PER_TICK`) and times out at 30 minutes | Flows beyond that wait for the next hour. Longest-waiting first, workspaces take turns, so nobody is skipped forever | At around 20 or more active hourly flows, move to the BullMQ worker (above) or raise the limit and the timeout |
| **AI quotas are shared by every customer** | When Gemini's free daily quota or Claude credits run out, steps fall back to the keyword matcher: still free, but worse at vague steps | Each step is one AI call. 25 flows × 25 steps hourly is far beyond the free tier, so watch usage as you onboard |
| **Gemini free tier may use requests to improve Google's products** | Step text and simplified page content are sent to Google | Disclosed in the Privacy Policy. Use a paid tier (or Claude only) for customers who need it |
| **GitHub free accounts run at most 20 jobs at once** | Bursts of free scans or Run now clicks queue up | The free scan is capped at 60 an hour site-wide and 3 per network every 10 minutes |

## Security model

- **Workspaces are isolated by Postgres row-level security.** The browser only ever uses the anon key; the service-role key is server-side only (Vercel API routes and the GitHub workflow). Public scan links go through `get_public_scan`, which returns one row for a 64-character random token and nothing else. Replay links are read on the server with `get_replay_for` (service role only, `0007`), because runs are stored as written and the page masks passwords, card numbers and tokens before anyone else sees them.
- **Every run gets a fresh browser.** No cookies or storage carry over between customers or runs.
- **Flows can't reach private networks.** Start pages and "go to" steps are resolved first. Requests to localhost, private ranges or the cloud metadata address (169.254.169.254) are refused before and during the run, the same as for the free scan.
- **Secrets are masked where other people can see them.** On public replay links, share previews, Slack and email alerts: quoted values in steps that mention a password, PIN, OTP, card number or token; card-length numbers; JWTs; bearer tokens; common API key formats. Credential query parameters (`token=`, `session=`, `key=`…) are removed from network logs before they're stored. The owner's own dashboard shows the steps as written. Tests: `npm test -w @flowguard/shared`.
- **Still sent to the AI provider:** the step text itself, so the AI can type it. Tell customers to use test accounts, never real passwords (the Help page says so).
- **Limits are enforced in the database** (`0006_flow_limits.sql`), not only in the browser, because the app writes flows straight to Supabase.

## Status

What works today, verified against the live Supabase project and real sites:

- sign-up, login, sign-out, the login guard, account deletion (removes the login, workspace, flows, runs and stored files);
- creating, editing, pausing and deleting flows; live Monitors with charts; **Run now** through GitHub Actions; replay pages with video, step screenshots, console and network logs;
- hourly scheduled runs on GitHub Actions, with flaky-run retries, plain-English failure explanations, Slack and optional Brevo email alerts;
- the free scan from the website (queued on GitHub Actions, live progress, shareable report);
- deployed on Vercel Hobby at https://oluso-cyan.vercel.app.

Not built yet: password reset, billing, team members, a secrets vault for step values (so passwords never reach the AI provider), status pages.

What's left for you, the owner, is in `docs/OWNER-TODO.md`.

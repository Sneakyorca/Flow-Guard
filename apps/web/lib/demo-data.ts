/**
 * Demo data shown until Supabase is connected. Mirrors the Figma reference
 * (docs/design-reference/App.tsx) so the UI can be reviewed without a backend.
 */

import { allRanges, bucketize, demoPoints, RANGES, type Bucket, type RangeBuckets, type RunPoint } from "./runs-data";
import type { FlowDetail } from "./flow-detail";

export type Status = "passing" | "failed" | "warning" | "pending";

/**
 * The sample workspace's clock: shortly after the sample incident (Oct 24, 14:02 UTC).
 * Fixed so the prerendered page and the browser draw identical charts.
 */
export const DEMO_NOW = Date.UTC(2026, 9, 24, 14, 16);

export interface DemoFlow {
  id: string;
  name: string;
  domain: string;
  status: Status;
  time: string;
  detail: string;
  duration: number;
  schedule: string;
  // ---- Set only for real (Supabase) data; demo rows leave them undefined. ----
  /** Overrides the status word, e.g. "Flaky". */
  statusText?: string;
  /** Text under the status in the "Last run" column. */
  lastRunLabel?: string;
  /** Pass rate over the last 30 days, e.g. "96.7%"; "–" when there are no runs. */
  uptime?: string;
  /** 30 daily buckets, oldest first. */
  days?: Bucket[];
  /** Share token of the latest run, used for /replay/[token]. */
  replayToken?: string;
}

const passingNames = [
  "Account Login & Password Reset",
  "Product Search & Add to Cart",
  "Subscription Upgrade",
  "Contact Sales Form",
  "Customer Portal Access",
  "Newsletter Subscription",
  "Product Detail & Wishlist",
  "Team Invite & Acceptance",
  "Documentation Search",
];

export const demoFlows: DemoFlow[] = [
  { id: "f-checkout", name: "Guest Checkout & Paystack Modal", domain: "shopkemi.com", status: "failed", time: "14m ago", detail: "Step 5 · “Pay now” did nothing", duration: 11, schedule: "Every 1 hour" },
  { id: "f-signup", name: "New User Signup + Onboarding", domain: "app.ledgerly.co", status: "passing", time: "8m ago", detail: "All 5 steps completed successfully", duration: 3.8, schedule: "Every 1 hour" },
  { id: "f-demo", name: "Pricing Page → Book Demo Form", domain: "ledgerly.co", status: "warning", time: "22m ago", detail: "Slow API response · 4,900ms", duration: 4.9, schedule: "Every 1 hour" },
  ...passingNames.map((name, i) => ({
    id: `f-${i}`,
    name,
    domain: i % 2 ? "shopkemi.com" : "app.ledgerly.co",
    status: "passing" as Status,
    time: `${i + 2}m ago`,
    detail: "All steps completed successfully",
    duration: 3.1 + i / 10,
    schedule: "Every 1 hour",
  })),
];

const pointsCache = new Map<string, RunPoint[]>();
/** 30 days of hourly sample runs for a demo flow (deterministic). */
export function demoFlowPoints(f: Pick<DemoFlow, "id" | "status" | "duration">): RunPoint[] {
  const key = `${f.id}:${f.status}`;
  if (!pointsCache.has(key)) pointsCache.set(key, f.status === "pending" ? [] : demoPoints(f.id, f.status, f.duration || 4, DEMO_NOW));
  return pointsCache.get(key)!;
}

export function demoDays(f: Pick<DemoFlow, "id" | "status" | "duration">): Bucket[] {
  return bucketize(demoFlowPoints(f), DEMO_NOW, RANGES["30d"].count, RANGES["30d"].size);
}

/** Workspace charts for the sample workspace: every demo flow's runs together. */
export function demoCharts(flows: DemoFlow[]): RangeBuckets {
  return allRanges(flows.flatMap((f) => demoFlowPoints(f)), DEMO_NOW);
}

export const demoActivity: Array<{ status: Status; title: string; desc: string; time: string }> = [
  { status: "failed", title: "Checkout flow failed", desc: "shopkemi.com · Step 5: “Pay now” did nothing", time: "14m ago" },
  { status: "passing", title: "Signup flow passed", desc: "app.ledgerly.co · All 5 steps completed", time: "8m ago" },
  { status: "warning", title: "Slow response detected", desc: "ledgerly.co · API latency exceeded 3s", time: "22m ago" },
];

export const demoBuilderSteps = [
  'Navigate to "/pricing"',
  'Click "Start Free Trial" button',
  "Fill email field with test inbox and submit form",
  'Assert dashboard loads and "Welcome" heading is visible',
];

/** Shape the replay page renders; filled from get_public_run() or from this demo. */
export interface ReplayData {
  source: "demo" | "live";
  runLabel: string;
  status: "PASSING" | "FAILED";
  flowName: string;
  domain: string;
  detectedAt: string;
  summaryTitle: string;
  summaryBody: string;
  steps: Array<{ instruction: string; status: "passed" | "failed" | "skipped"; duration: string; error?: string; /** Image URL of the page right after this step. */ screenshot?: string | null }>;
  /** Index of the step that failed, or null. */
  failedStep: number | null;
  /** Page the flow starts on, and the screen size it runs at. */
  startUrl: string;
  viewport: "desktop" | "mobile";
  consoleErrors: Array<{ title: string; message: string; stack?: string; at: string }>;
  networkErrors: Array<{ method: string; path: string; status: number | null; statusText: string; at: string; details?: string }>;
  domSnapshot: string;
  environment: Array<[string, string]>;
  /** What to do about it (from the worker's failure explanation). */
  suggestion: string;
  /** Console/network lines that back the explanation. */
  evidence: string[];
  videoUrl: string | null;
  durationSeconds: number;
}

/**
 * The sample incident. Its video and step screenshots are a real recording: a small test shop
 * opened in Chromium at 390 × 844, with "Pay now" broken on purpose
 * (docs/research/screenshots/v3/tools/record-sample.mjs → public/sample/).
 */
export const demoReplay: ReplayData = {
  source: "demo",
  runLabel: "RUN #482",
  status: "FAILED",
  flowName: "Guest Checkout & Paystack Modal",
  domain: "shopkemi.com",
  detectedAt: "Failed Oct 24, 14:02 UTC · sample incident",
  summaryTitle: "A JavaScript error stopped “Pay now” from working",
  summaryBody: "Steps 1–4 passed. Clicking “Pay now” threw a TypeError before the Paystack window could open, so no customer can pay right now.",
  failedStep: 4,
  startUrl: "https://shopkemi.com/",
  viewport: "mobile",
  steps: [
    { instruction: "Check that “Everyday Body Oil” is visible", status: "passed", duration: "1.2s", screenshot: "/sample/step-01.jpg" },
    { instruction: "Click “Add to bag”", status: "passed", duration: "1.4s", screenshot: "/sample/step-02.jpg" },
    { instruction: "Type “ada.k@example.com” into the email field", status: "passed", duration: "1.1s", screenshot: "/sample/step-03.jpg" },
    { instruction: "Type “0803 555 0142” into the phone field", status: "passed", duration: "1.0s", screenshot: "/sample/step-04.jpg" },
    {
      instruction: "Click “Pay now”",
      status: "failed",
      duration: "4.3s",
      error: "TypeError: Cannot read properties of undefined (reading 'setup'). The Paystack window never opened.",
      screenshot: "/sample/step-05.jpg",
    },
    { instruction: "Check that “Paystack” is visible", status: "skipped", duration: "" },
  ],
  consoleErrors: [
    {
      title: "TypeError",
      message: "Cannot read properties of undefined\n(reading 'setup')",
      stack: "at payNow\n  shopkemi.com/checkout:14:22\nat HTMLButtonElement.onclick\n  shopkemi.com/checkout:1:1",
      at: "00:07.412",
    },
  ],
  networkErrors: [
    {
      method: "POST",
      path: "/api/checkout",
      status: 500,
      statusText: "500 Internal Server Error",
      at: "00:07.398",
      details: 'Request body\n{ "amount": 20500,\n  "currency": "NGN" }\n\nResponse\n{ "error": "Payment provider\n  initialization failed" }',
    },
  ],
  domSnapshot:
    '<main>\n  <h1>Checkout</h1>\n  <input id="email" type="email"\n    value="ada.k@example.com" />\n  <input id="phone" type="tel"\n    value="0803 555 0142" />\n  <button id="pay" onclick="payNow()">\n    Pay now\n  </button>\n  <!-- Paystack window not found -->\n</main>',
  environment: [
    ["Browser", "Chromium, mobile emulation"],
    ["Viewport", "390 × 844 · iPhone-sized"],
    ["Runner", "GitHub Actions"],
    ["Total duration", "8.9 seconds"],
  ],
  suggestion: "Check that the Paystack script (js.paystack.co) loads on your checkout page, then look at /api/checkout in your server logs around 14:02 UTC.",
  evidence: [
    "JavaScript error: TypeError: Cannot read properties of undefined (reading 'setup')",
    "POST shopkemi.com/api/checkout returned 500",
  ],
  videoUrl: "/sample/checkout.webm",
  durationSeconds: 9,
};

export const DEMO_REPLAY_ID = "482";

export const demoUser = { name: "Tolu Adeyemi", email: "tolu@shopkemi.com", initials: "TA" };
export const DEFAULT_WORKSPACE = "Kemi Skincare";

/** Real output of `npm run scan -- --url https://books.toscrape.com` (docs/examples). */
export const sampleScan = {
  url: "https://books.toscrape.com/",
  seconds: 18,
  score: 90,
  pages: 15,
  links: 135,
  rows: [
    ["Broken links", "None of the 135 links checked returned an error."],
    ["Mobile layout", "No page scrolls sideways at 390px wide."],
    ["JavaScript", "1 error on all 15 pages: the site loads jQuery over plain http:// (ajax.googleapis.com), which browsers block on an https page. Anything that depends on that script is broken."],
  ] as Array<[string, string]>,
};

const DEMO_STEPS: Record<string, string[]> = {
  "f-checkout": demoReplay.steps.map((s) => s.instruction),
  "f-signup": ['Click "Sign up"', "Type {{random_email}} into the email field", 'Type "correct-horse-42" into the password field and press Enter', 'Check that "Welcome to Ledgerly" is visible', "Check the URL contains /onboarding"],
  "f-demo": ["Go to /pricing", 'Click "Book a demo"', 'Type "Ada Obi" into the name field', 'Check that "Thanks, we’ll be in touch" is visible'],
};

/** The /flows/[id] view of a demo flow, built from the same sample runs as the charts. */
export function demoDetail(f: DemoFlow): FlowDetail {
  const points = demoFlowPoints(f);
  const runs = [...points].reverse();
  return {
    source: "demo",
    id: f.id,
    name: f.name,
    startUrl: `https://${f.domain}/`,
    domain: f.domain,
    viewport: f.id === "f-checkout" ? "mobile" : "desktop",
    scheduleCron: "0 * * * *",
    scheduleLabel: f.schedule,
    status: f.schedule === "Paused" ? "paused" : "active",
    steps: DEMO_STEPS[f.id] ?? demoBuilderSteps,
    charts: allRanges(points, DEMO_NOW),
    days: bucketize(points, DEMO_NOW, RANGES["30d"].count, RANGES["30d"].size),
    runCount: points.length,
    latestRunId: runs[0] ? `${f.id}-${runs[0].t}` : null,
    runs: runs.slice(0, 50).map((p) => ({
      id: `${f.id}-${p.t}`,
      startedAt: p.t,
      status: p.s === "fail" ? "FAILED" : "PASSING",
      flaky: p.s === "flaky",
      durationMs: p.ms,
      failedStep: p.s === "fail" ? 4 : null,
      summary: p.s === "fail" ? demoReplay.summaryTitle : p.s === "flaky" ? "Passed on retry" : "All steps passed",
      token: p.s === "fail" ? DEMO_REPLAY_ID : null,
    })),
  };
}

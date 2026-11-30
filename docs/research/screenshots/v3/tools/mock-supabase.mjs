// A tiny stand-in for Supabase, used only to screenshot the "live" pages without a real
// project: the sign-in forms, a signed-in workspace (empty and with flows), a public replay
// and a public scan report. Nothing here ships with the app.
//
//   node docs/research/screenshots/v3/tools/mock-supabase.mjs   (listens on 127.0.0.1:54329)
//
// Point a build at it with NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54329,
// NEXT_PUBLIC_SUPABASE_ANON_KEY=anon, SUPABASE_SERVICE_ROLE_KEY=service.
// The signed-in user is chosen by the access token in the session cookie: "empty" or "full".
import { createServer } from "node:http";
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.MOCK_PORT || 54329);
const DAY = 86_400_000;
const now = Date.now();

export const RUN_TOKEN = "f".repeat(8) + "0".repeat(24) + "run1";
export const SCAN_DONE = "d".repeat(36);
export const SCAN_RUNNING = "r".repeat(36);
// Special ids for screenshotting the loading and crash pages (nothing in the app knows them):
const SLOW_FLOW = "aaaaaaaa-0000-0000-0000-0000000000aa";   // flow page waits 15 s → (app)/loading.tsx
const CRASH_FLOW = "aaaaaaaa-0000-0000-0000-0000000000bb";  // steps_json isn't a list → (app)/error.tsx
const SLOW_RUN = "s".repeat(36);                             // replay waits 15 s → app/loading.tsx
const CRASH_RUN = "c".repeat(36);                            // steps isn't a list → app/error.tsx
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const WS = { id: "11111111-1111-1111-1111-111111111111", name: "Kemi Skincare", plan: "free", slack_webhook_url: "", alert_email: true, public_replays: true };
const flows = [
  { id: "aaaaaaaa-0000-0000-0000-000000000001", name: "Guest checkout to Paystack", start_url: "https://shopkemi.com/", schedule_cron: "0 * * * *", status: "active", viewport: "mobile", created_at: new Date(now - 40 * DAY).toISOString(),
    steps_json: [{ instruction: "Check that “Everyday Body Oil” is visible" }, { instruction: "Click “Add to bag”" }, { instruction: "Type {{random_email}} into the email field" }, { instruction: "Type “0803 555 0142” into the phone field" }, { instruction: "Click “Pay now”" }, { instruction: "Check that “Paystack” is visible" }] },
  { id: "aaaaaaaa-0000-0000-0000-000000000002", name: "Signup", start_url: "https://app.ledgerly.co/signup", schedule_cron: "0 * * * *", status: "active", viewport: "desktop", created_at: new Date(now - 30 * DAY).toISOString(),
    steps_json: [{ instruction: "Type {{random_email}} into the email field" }, { instruction: "Type “correct-horse-42” into the password field and press Enter" }, { instruction: "Check that “Welcome” is visible" }] },
  { id: "aaaaaaaa-0000-0000-0000-000000000003", name: "Login", start_url: "https://app.ledgerly.co/login", schedule_cron: "0 */6 * * *", status: "paused", viewport: "desktop", created_at: new Date(now - 20 * DAY).toISOString(),
    steps_json: [{ instruction: "Type “ada@ledgerly.co” into the email field" }, { instruction: "Click “Log in”" }] },
];

// 30 days of hourly runs, deterministic.
let seed = 7;
const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const runs = [];
for (const f of flows) {
  const every = f.schedule_cron === "0 */6 * * *" ? 6 : 1;
  for (let h = 0; h < 30 * 24; h += every) {
    const t = now - h * 3_600_000 - 7 * 60_000;
    const first = f === flows[0] && h === 0;
    const failed = first || rand() < 0.01;
    const flaky = !failed && rand() < 0.015;
    runs.push({
      id: `${f.id.slice(0, 24)}${String(h).padStart(12, "0")}`, flow_id: f.id, status: failed ? "FAILED" : "PASSING", started_at: new Date(t).toISOString(),
      duration_ms: Math.round(3500 + rand() * 2500 + (f === flows[0] ? 4000 : 0)), failed_step_index: failed ? 4 : null,
      error_message: failed ? "Step 5 (“Click “Pay now””) failed: TypeError: Cannot read properties of undefined (reading 'setup')" : null,
      public_share_token: first ? RUN_TOKEN : `tok${f.id.slice(-4)}${String(h).padStart(30, "0")}`, flaky,
      explanation: failed ? { title: "A JavaScript error stopped “Pay now” from working" } : null,
    });
  }
}

const publicRun = {
  id: runs[0].id, status: "FAILED", started_at: runs[0].started_at, duration_ms: 11040, failed_step_index: 4,
  error_message: "Step 5 failed", attempts: 2, flaky: false, video_path: `${WS.id}/${runs[0].id}/video.webm`,
  explanation: {
    title: "A JavaScript error stopped “Pay now” from working",
    detail: "Clicking “Pay now” threw a TypeError before the Paystack window opened, so customers can’t pay.",
    suggestion: "Check that the Paystack script (js.paystack.co) loads on your checkout page, then look at /api/checkout in your server logs.",
    evidence: ["JavaScript error: TypeError: Cannot read properties of undefined (reading 'setup')", "POST shopkemi.com/api/checkout returned 500"],
  },
  console_logs: [{ type: "pageerror", text: "TypeError: Cannot read properties of undefined (reading 'setup')\n    at payNow (https://shopkemi.com/checkout.js:142:18)", at_ms: 9800 }],
  network_errors: [{ method: "POST", url: "https://shopkemi.com/api/checkout", status: 500, status_text: "Internal Server Error", resource_type: "fetch", at_ms: 9900 }],
  steps: [
    { index: 0, instruction: "Check that “Everyday Body Oil” is visible", status: "passed", duration_ms: 1200, actions: [], reasoning: "", screenshot: "steps/step-01.jpg" },
    { index: 1, instruction: "Click “Add to bag”", status: "passed", duration_ms: 1400, actions: [], reasoning: "", screenshot: "steps/step-02.jpg" },
    { index: 2, instruction: "Type “ada.k@example.com” into the email field", status: "passed", duration_ms: 1100, actions: [], reasoning: "", screenshot: "steps/step-03.jpg" },
    { index: 3, instruction: "Type “0803 555 0142” into the phone field", status: "passed", duration_ms: 1000, actions: [], reasoning: "", screenshot: "steps/step-04.jpg" },
    { index: 4, instruction: "Click “Pay now”", status: "failed", duration_ms: 6100, actions: [], reasoning: "", error: "TypeError: Cannot read properties of undefined (reading 'setup')", screenshot: "steps/step-05.jpg" },
    { index: 5, instruction: "Check that “Paystack” is visible", status: "skipped", duration_ms: 0, actions: [], reasoning: "Skipped after an earlier failure." },
  ],
  flow: { name: flows[0].name, start_url: flows[0].start_url, viewport: "mobile", steps: flows[0].steps_json },
};

const scanReport = {
  scan_id: "s1", url: "https://shopkemi.com/", started_at: new Date(now - 120_000).toISOString(), duration_ms: 52_000, budget_ms: 90_000,
  pages_scanned: Array.from({ length: 12 }, (_, i) => ({ url: `https://shopkemi.com/${["", "shop", "about", "faq", "contact", "bag", "checkout", "body-oil", "shea-butter", "black-soap", "delivery", "returns"][i]}`, status: 200, load_ms: 800 + i * 90 })),
  links_checked: 96,
  broken_links: [{ url: "https://shopkemi.com/gift-cards", status: 404, found_on: "https://shopkemi.com/faq" }],
  mobile_overflow: [{ page: "https://shopkemi.com/delivery", scroll_width: 512, viewport_width: 390, offenders: ["table.rates"] }],
  console_errors: [{ page: "https://shopkemi.com/checkout", type: "pageerror", text: "TypeError: Cannot read properties of undefined (reading 'setup')", count: 1, also_on: [] }],
  score: 72, summary: "1 broken link, 1 page scrolls sideways on phones, 1 JavaScript error on checkout.", video: null,
};

function json(res, status, body, headers = {}) {
  res.writeHead(status, { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*", ...headers });
  res.end(JSON.stringify(body));
}

function userFor(req) {
  const auth = req.headers.authorization || "";
  const tok = auth.replace(/^Bearer\s+/i, "");
  if (tok === "empty") return { id: "u-empty", email: "ada@shopkemi.com", aud: "authenticated", role: "authenticated" };
  if (tok === "full") return { id: "u-full", email: "tolu@shopkemi.com", aud: "authenticated", role: "authenticated" };
  return null;
}

function rows(table, user, url) {
  if (!user) return [];
  const empty = user.id === "u-empty";
  if (table === "workspaces") return [{ ...WS, name: empty ? "Ada’s Workspace" : WS.name }];
  if (table === "flows") {
    if (empty) return [];
    const id = url.searchParams.get("id");
    return id ? flows.filter((f) => `eq.${f.id}` === id) : flows;
  }
  if (table === "flow_runs") {
    if (empty) return [];
    const fid = url.searchParams.get("flow_id");
    const tok = url.searchParams.get("public_share_token");
    let out = runs;
    if (fid?.startsWith("eq.")) out = out.filter((r) => r.flow_id === fid.slice(3));
    if (tok?.startsWith("eq.")) out = out.filter((r) => r.public_share_token === tok.slice(3));
    return out;
  }
  return [];
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host}`);
  let body = "";
  for await (const c of req) body += c;
  const p = url.pathname;
  if (req.method === "OPTIONS") return json(res, 200, {});
  if (p === "/auth/v1/user") {
    const u = userFor(req);
    return u ? json(res, 200, u) : json(res, 401, { code: 401, msg: "invalid JWT" });
  }
  if (p.startsWith("/auth/v1/")) return json(res, 400, { msg: "not supported by the mock" });
  if (p === "/rest/v1/rpc/get_public_run") {
    const { token } = JSON.parse(body || "{}");
    if (token === SLOW_RUN) { await sleep(15_000); return json(res, 200, publicRun); }
    if (token === CRASH_RUN) return json(res, 200, { ...publicRun, steps: "not a list" });
    return token === RUN_TOKEN ? json(res, 200, publicRun) : json(res, 200, null);
  }
  if (p === "/rest/v1/rpc/get_public_scan") {
    const { token } = JSON.parse(body || "{}");
    if (token === SCAN_DONE) return json(res, 200, { id: "s1", url: scanReport.url, status: "done", score: 72, report: scanReport, video_path: null, created_at: scanReport.started_at });
    if (token === SCAN_RUNNING) return json(res, 200, { id: "s2", url: "https://shopkemi.com/", status: "running", score: null, report: null, video_path: null, created_at: new Date(Date.now() - 38_000).toISOString() });
    return json(res, 200, null);
  }
  if (p === "/rest/v1/flows" && url.searchParams.get("id") === `eq.${SLOW_FLOW}`) await sleep(15_000);
  if (p === "/rest/v1/flows" && url.searchParams.get("id") === `eq.${CRASH_FLOW}` && userFor(req)) {
    const crash = { ...flows[0], id: CRASH_FLOW, steps_json: "not a list" };
    return (req.headers.accept || "").includes("vnd.pgrst.object") ? json(res, 200, crash) : json(res, 200, [crash]);
  }
  if (p.startsWith("/rest/v1/")) {
    const table = p.split("/")[3];
    const user = userFor(req) ?? (req.headers.authorization === "Bearer service" ? { id: "admin" } : null);
    const out = user?.id === "admin" && table === "flow_runs" ? [{ flow_id: flows[0].id, flows: { workspace_id: WS.id } }] : rows(table, user, url);
    const single = (req.headers.accept || "").includes("vnd.pgrst.object");
    if (single) return out.length ? json(res, 200, out[0]) : json(res, 406, { code: "PGRST116", message: "no rows" });
    return json(res, 200, out);
  }
  if (p.startsWith("/storage/v1/object/sign/replays/")) {
    const paths = body ? JSON.parse(body).paths : null;
    const signed = (key) => `/object/public-mock/${key}`;
    if (paths) return json(res, 200, paths.map((k) => ({ path: k, signedURL: signed(k), error: null })));
    return json(res, 200, { signedURL: signed(p.replace("/storage/v1/object/sign/replays/", "")) });
  }
  if (p.startsWith("/storage/v1/object/sign/replays")) {
    const { paths } = JSON.parse(body || "{}");
    return json(res, 200, (paths ?? []).map((k) => ({ path: k, signedURL: `/object/public-mock/${k}`, error: null })));
  }
  if (p.startsWith("/storage/v1/object/public-mock/")) {
    const name = p.split("/").pop().split("?")[0].replace("video.webm", "checkout.webm");
    const file = join(here, "..", "..", "..", "..", "..", "apps", "web", "public", "sample", name);
    if (existsSync(file)) {
      res.writeHead(200, { "Content-Type": name.endsWith(".webm") ? "video/webm" : "image/jpeg" });
      return res.end(readFileSync(file));
    }
    res.writeHead(404); return res.end();
  }
  json(res, 404, { message: `mock: no route for ${req.method} ${p}` });
});
server.listen(PORT, "127.0.0.1", () => console.log(`mock supabase on http://127.0.0.1:${PORT}`));

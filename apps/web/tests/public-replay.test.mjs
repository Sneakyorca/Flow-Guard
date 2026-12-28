// "Passwords, card numbers and tokens are masked" on public replay links.
// Builds the web app against a fake Supabase whose run contains secrets in every place a real
// run can carry them (steps, error, explanation, console, network), opens the replay link as
// an anonymous visitor and searches everything the page sends (HTML and the embedded page data).
//
//   npm run test:e2e -w @flowguard/web      (builds the app; about a minute)
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";

const web = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const TOKEN = "t".repeat(40);

const SECRETS = {
  quotedPassword: "MyP@ss-9921",
  unquotedPassword: "Hunter2025!",
  passphrase: "correct horse battery staple",
  card: "4084 0840 8408 4081",
  jwt: "eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxMjM0NTY3ODkwIn0.SflKxwRJSMeKKF2QT4fw",
  liveKey: "sk_live_51HxYzAbCdEfGhIj",
};

const run = {
  id: "aaaaaaaa-0000-4000-8000-000000000001", status: "FAILED", started_at: "2026-12-28T14:02:00Z", duration_ms: 9000,
  failed_step_index: 3, attempts: 2, flaky: false, video_path: null,
  error_message: `Step 4 ("Type “${SECRETS.passphrase}” into the passphrase field") failed: field disabled`,
  explanation: { title: "The passphrase field couldn't be used", detail: `Step 2 typed “${SECRETS.quotedPassword}” into the password field.`, suggestion: "Check the form.", evidence: [`Authorization: Bearer ${SECRETS.jwt}`] },
  console_logs: [{ type: "error", text: `401 for Bearer ${SECRETS.jwt}`, at_ms: 100 }],
  network_errors: [{ method: "GET", url: `https://kemi.example/api/pay?key=${SECRETS.liveKey}`, status: 500, status_text: "Server Error", resource_type: "fetch", at_ms: 200 }],
  steps: [
    { index: 0, instruction: `Type “${SECRETS.card}” into the card number field`, status: "passed", duration_ms: 500, actions: [], reasoning: "" },
    { index: 1, instruction: `Type “${SECRETS.quotedPassword}” into the password field`, status: "passed", duration_ms: 500, actions: [], reasoning: "" },
    { index: 2, instruction: `Type ${SECRETS.unquotedPassword} into the password field`, status: "passed", duration_ms: 500, actions: [], reasoning: "" },
    { index: 3, instruction: `Type “${SECRETS.passphrase}” into the passphrase field`, status: "failed", duration_ms: 500, actions: [], reasoning: "", error: "field disabled" },
  ],
  flow: { name: "Guest checkout", start_url: "https://kemi.example/", viewport: "mobile", steps: [] },
};

let fake, server, html = "";
const port = 3100 + Math.floor(Math.random() * 500);

before(async () => {
  fake = createServer(async (req, res) => {
    let body = ""; for await (const c of req) body += c;
    res.setHeader("content-type", "application/json");
    // The server reads runs with get_replay_for (service role, migration 0007); get_public_run is the older path.
    if (req.url.startsWith("/rest/v1/rpc/get_replay_for") || req.url.startsWith("/rest/v1/rpc/get_public_run")) return res.end(JSON.stringify(JSON.parse(body || "{}").token === TOKEN ? run : null));
    if (req.url.startsWith("/auth/v1/user")) { res.statusCode = 401; return res.end("{}"); }
    res.statusCode = 404; res.end("{}");
  });
  await new Promise((r) => fake.listen(0, "127.0.0.1", r));
  const env = { ...process.env, NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${fake.address().port}`, NEXT_PUBLIC_SUPABASE_ANON_KEY: "anon-not-real", SUPABASE_SERVICE_ROLE_KEY: "service-role-not-real", NEXT_TELEMETRY_DISABLED: "1" };
  const b = spawnSync("npx", ["next", "build"], { cwd: web, env, encoding: "utf8" });
  assert.equal(b.status, 0, b.stdout + b.stderr);
  server = spawn("npx", ["next", "start", "-p", String(port)], { cwd: web, env, stdio: "ignore", detached: true });
  for (let i = 0; i < 60; i++) { try { await fetch(`http://127.0.0.1:${port}/`); break; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  const res = await fetch(`http://127.0.0.1:${port}/replay/${TOKEN}`);
  assert.equal(res.status, 200);
  html = await res.text();
}, { timeout: 300_000 });

after(() => { try { process.kill(-server.pid); } catch {} fake?.close(); });

describe("public replay link", () => {
  test("renders the run for an anonymous visitor", () => {
    assert.ok(html.includes("Guest checkout"));
    assert.ok(html.includes("••••••"), "shows the mask");
  });
  for (const [kind, secret] of Object.entries(SECRETS)) {
    test(`doesn't show the ${kind.replace(/[A-Z]/g, (c) => ` ${c.toLowerCase()}`)}`, () => {
      // The page data escapes some characters; search for the secret's most distinctive part too.
      const core = secret.replace(/[^A-Za-z0-9]/g, "").slice(0, 12);
      assert.ok(!html.includes(secret) && !html.includes(core), `"${secret}" is in the page`);
    });
  }
});

describe("signed-out visitors", () => {
  const base = () => `http://127.0.0.1:${port}`;
  test("the dashboard sends them to log in", async () => {
    for (const p of ["/monitors", "/flows/new", "/alerts", "/settings"]) {
      const r = await fetch(base() + p, { redirect: "manual" });
      assert.equal(r.status, 307, p);
      assert.match(r.headers.get("location") ?? "", /\/login\?next=/, p);
    }
  });
  test("can't run, delete or read flows, or delete an account, through the API", async () => {
    const id = "aaaaaaaa-0000-4000-8000-000000000009";
    const calls = [["POST", `/api/flows/${id}/run`], ["DELETE", `/api/flows/${id}`], ["GET", `/api/flows/${id}/latest`], ["DELETE", "/api/account"], ["POST", "/api/alerts/test"]];
    for (const [method, p] of calls) {
      const r = await fetch(base() + p, { method, headers: { "content-type": "application/json" }, body: method === "GET" ? undefined : JSON.stringify({ confirm: "delete my account", url: "https://hooks.slack.com/services/T/B/x" }) });
      assert.equal(r.status, 401, `${method} ${p}`);
    }
  });
});

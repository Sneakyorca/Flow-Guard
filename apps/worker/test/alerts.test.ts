// "When it breaks, you get the replay": a confirmed failure sends one Slack message and one
// email with a link to the replay; passing and flaky runs alert nobody; passwords typed in steps
// never reach Slack or email. Runs the worker's real run-save-alert path (executeAndPersist)
// against test shops, a fake Supabase, and captured (not sent) Slack/Brevo requests.
import { after, before, beforeEach, describe, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { CHECKOUT_STEPS, checkoutShop, startShops, useProxy, type ShopServer } from "./helpers/test-shops.ts";
import { captureAlerts, startFakeSupabase, type FakeState } from "./helpers/fake-supabase.ts";
import { executeAndPersist, supabaseFromEnv, type FlowWithWorkspace } from "../src/persist.ts";

for (const k of ["ANTHROPIC_API_KEY", "GEMINI_API_KEY", "GROQ_API_KEY", "FLOWGUARD_RESOLVER", "SLACK_WEBHOOK_URL"]) delete process.env[k];
process.env.FLOWGUARD_RETRY_ON_FAILURE = "1";
process.env.PUBLIC_APP_URL = "https://oluso.example";
process.env.BREVO_API_KEY = "test-key-not-real";
process.env.ALERT_FROM_EMAIL = "alerts@oluso.example";

const CUSTOMER_SLACK = "https://hooks.slack.com/services/T000/B000/customer";
const OPERATOR_SLACK = "https://hooks.slack.com/services/T000/B000/operator";

let shops: ShopServer;
let fake: { url: string; close(): Promise<void> };
let state: FakeState;
let dir: string;
let alerts: ReturnType<typeof captureAlerts>;

function freshState(over: Partial<FakeState["workspace"]> = {}): FakeState {
  return {
    workspace: { id: "11111111-1111-4111-8111-111111111111", owner_id: "22222222-2222-4222-8222-222222222222", slack_webhook_url: CUSTOMER_SLACK, alert_email: true, ...over },
    ownerEmail: "owner@kemi.example", runs: [], uploads: [], flowUpdates: [], requests: [],
  };
}

async function runFlow(host: string, steps = CHECKOUT_STEPS) {
  const db = supabaseFromEnv()!;
  const flow: FlowWithWorkspace = {
    id: "33333333-3333-4333-8333-333333333333", workspace_id: state.workspace.id, name: "Guest checkout", start_url: `http://${host}/`,
    viewport: "mobile", schedule_cron: "0 * * * *", status: "active", steps_json: steps.map((instruction) => ({ instruction })), last_run_at: null,
    workspaces: { id: state.workspace.id, slack_webhook_url: state.workspace.slack_webhook_url },
  };
  return executeAndPersist(db, flow, dir);
}
const slackPosts = () => alerts.sent.filter((s) => s.url.startsWith("https://hooks.slack.com/"));
const emails = () => alerts.sent.filter((s) => s.url.startsWith("https://api.brevo.com/"));

before(async () => {
  shops = await startShops({ "working.example": checkoutShop("working"), "broken.example": checkoutShop("broken"), "flaky.example": checkoutShop("flaky") });
  useProxy(shops.proxy);
  dir = await mkdtemp(path.join(tmpdir(), "oluso-alerts-"));
  alerts = captureAlerts();
});
beforeEach(async () => {
  await fake?.close();
  state = freshState();
  fake = await startFakeSupabase(state);
  process.env.SUPABASE_URL = fake.url;
  process.env.SUPABASE_SERVICE_ROLE_KEY = "service-role-not-real";
  delete process.env.SLACK_WEBHOOK_URL;
  alerts.sent.length = 0;
});
after(async () => { alerts.restore(); await fake?.close(); await shops.close(); });

describe("alerts when a flow breaks", () => {
  test("a confirmed failure is saved and sends one Slack message and one email with the replay link", async () => {
    const r = await runFlow("broken.example");
    assert.equal(r.diagnostics.status, "FAILED");
    assert.equal(state.runs.length, 1);
    assert.equal(state.runs[0].status, "FAILED");
    assert.equal(state.runs[0].attempts, 2);
    assert.ok(state.uploads.some((u) => u.endsWith("/video.webm")), `video uploaded: ${state.uploads}`);
    assert.ok(state.uploads.some((u) => /steps\/step-\d+\.jpg$/.test(u)), "step screenshots uploaded");
    assert.ok(state.flowUpdates.some((u) => u.last_run_at), "last run time updated, so it isn't run again this hour");

    const link = `https://oluso.example/replay/${state.runs[0].public_share_token}`;
    assert.equal(slackPosts().length, 1);
    assert.equal(slackPosts()[0].url, CUSTOMER_SLACK);
    assert.ok(slackPosts()[0].body.includes("Guest checkout") && slackPosts()[0].body.includes(link), slackPosts()[0].body.slice(0, 300));
    assert.equal(emails().length, 1);
    const mail = JSON.parse(emails()[0].body);
    assert.deepEqual(mail.to, [{ email: "owner@kemi.example" }]);
    assert.ok(mail.textContent.includes(link));
  });

  test("a passing run alerts nobody", async () => {
    const r = await runFlow("working.example");
    assert.equal(r.diagnostics.status, "PASSING");
    assert.equal(state.runs[0].status, "PASSING");
    assert.deepEqual(alerts.sent, []);
  });

  test("a flaky run (fails, then passes) is recorded but alerts nobody", async () => {
    const r = await runFlow("flaky.example");
    assert.equal(r.diagnostics.flaky, true);
    assert.equal(state.runs[0].flaky, true);
    assert.deepEqual(alerts.sent, []);
  });

  test("with email alerts switched off, only Slack is told", async () => {
    state.workspace.alert_email = false;
    await runFlow("broken.example");
    assert.equal(slackPosts().length, 1);
    assert.equal(emails().length, 0);
  });

  test("a password written into a step never reaches Slack or email", async () => {
    const secret = "Sup3r-S3cret-Pw!";
    await runFlow("broken.example", ["Click “Add to bag”", `Type “${secret}” into the password field`, "Click “Pay now”", "Check that “Paystack” is visible"]);
    assert.ok(alerts.sent.length >= 1, "an alert was sent");
    for (const s of alerts.sent) assert.ok(!s.body.includes(secret), `leaked to ${new URL(s.url).host}`);
  });

  test("a webhook address that isn't Slack is never called", async () => {
    state.workspace.slack_webhook_url = "https://attacker.example/collect";
    await runFlow("broken.example");
    assert.ok(!alerts.sent.some((s) => s.url.includes("attacker.example")));
  });

  // The Alerts page says "Leave it empty to turn Slack alerts off". With the optional
  // SLACK_WEBHOOK_URL set on the worker, the customer's failure goes to the operator's channel.
  test("with no Slack channel set, a customer's failure isn't posted to anyone's Slack", async () => {
    state.workspace.slack_webhook_url = null;
    process.env.SLACK_WEBHOOK_URL = OPERATOR_SLACK;
    await runFlow("broken.example");
    assert.deepEqual(slackPosts().map((s) => s.url), [], "posted to the operator's Slack");
  });
});

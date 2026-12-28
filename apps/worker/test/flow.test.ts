// The monitored flow, as promised to shop owners: it clicks through checkout like a customer,
// passes a working checkout, catches a broken one (checked twice before believing it),
// records a video and a screenshot after each step, and blacks out card and password fields
// in those screenshots. Real Chromium, test shops only, no AI keys (the built-in resolver).
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import type { RunDiagnostics } from "@flowguard/shared";
import { CHECKOUT_STEPS, checkoutShop, startShops, useProxy, type ShopServer } from "./helpers/test-shops.ts";
import { runFlowConfirmed } from "../src/confirm.ts";
import { getResolver } from "../src/resolvers/index.ts";
import { NAME_SHIM } from "../src/browser.ts";

for (const k of ["ANTHROPIC_API_KEY", "GEMINI_API_KEY", "GROQ_API_KEY", "FLOWGUARD_RESOLVER"]) delete process.env[k];

let shops: ShopServer;
let dir: string;
async function run(host: string, steps = CHECKOUT_STEPS, startPath = "/"): Promise<{ d: RunDiagnostics; outDir: string }> {
  const outDir = path.join(dir, `${host}-${Math.random().toString(36).slice(2, 8)}`);
  const d = await runFlowConfirmed({
    runId: path.basename(outDir), startUrl: `http://${host}${startPath}`, steps: steps.map((instruction) => ({ instruction })),
    viewport: "mobile", resolver: getResolver("heuristic"), outDir, stepTimeoutMs: 4_000,
  }, 1);
  return { d, outDir };
}

before(async () => {
  shops = await startShops({
    "working.example": checkoutShop("working"),
    "broken.example": checkoutShop("broken"),
    "flaky.example": checkoutShop("flaky"),
  });
  useProxy(shops.proxy);
  dir = await mkdtemp(path.join(tmpdir(), "oluso-flow-"));
});
after(() => shops.close());

describe("monitored checkout flow", () => {
  let working: { d: RunDiagnostics; outDir: string };
  before(async () => { working = await run("working.example"); });

  test("a working checkout passes every step, first time", () => {
    const { d } = working;
    assert.equal(d.status, "PASSING", d.error_message ?? "");
    assert.deepEqual(d.steps.map((s) => s.status), CHECKOUT_STEPS.map(() => "passed"));
    assert.equal(d.attempts, 1);
    assert.equal(d.flaky, false);
  });

  test("records a video and a screenshot after each step", () => {
    const { d, outDir } = working;
    assert.ok(d.artifacts.video && existsSync(d.artifacts.video), "video exists");
    assert.ok(statSync(d.artifacts.video!).size > 1000, "video isn't empty");
    for (const s of d.steps) assert.ok(s.screenshot && existsSync(path.join(outDir, s.screenshot)), `screenshot for step ${s.index + 1}`);
    assert.ok(existsSync(path.join(outDir, "diagnostics.json")), "diagnostics saved");
  });

  test("card and password fields are blacked out in step screenshots; the email field isn't", async () => {
    const { d, outDir } = working;
    const after3 = d.steps[2]; // card number typed
    const shot = path.join(outDir, after3.screenshot!);
    // Where are the fields on the page? Same page, same phone size.
    const b = await chromium.launch({ proxy: { server: shops.proxy } });
    try {
    const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await ctx.addInitScript({ content: NAME_SHIM });
    const p = await ctx.newPage();
    await p.goto("http://working.example/checkout");
    const box = async (sel: string) => { const r = (await p.locator(sel).boundingBox())!; return { x: Math.round((r.x + 12) * 2), y: Math.round((r.y + r.height / 2) * 2) }; };
    const at = { card: await box("#card"), pw: await box("#pw"), email: await box("#email") };
    // Read pixel colours from the JPEG the run saved.
    const img = `data:image/jpeg;base64,${readFileSync(shot).toString("base64")}`;
    const px = await p.evaluate(async ({ img, at }) => {
      const i = new Image(); i.src = img; await i.decode();
      const c = document.createElement("canvas"); c.width = i.width; c.height = i.height;
      const g = c.getContext("2d")!; g.drawImage(i, 0, 0);
      const get = (pt: { x: number; y: number }) => Array.from(g.getImageData(pt.x, pt.y, 1, 1).data.slice(0, 3));
      return { card: get(at.card), pw: get(at.pw), email: get(at.email), size: [i.width, i.height] };
    }, { img, at });
    const dark = (rgb: number[]) => rgb.every((v) => v < 60);
    assert.ok(dark(px.card), `card field should be painted over, got rgb(${px.card}) at ${JSON.stringify(at.card)} in ${px.size}`);
    assert.ok(dark(px.pw), `password field should be painted over, got rgb(${px.pw})`);
    assert.ok(!dark(px.email), `email field should stay visible, got rgb(${px.email})`);
    } finally {
      await b.close();
    }
  });

  test("a broken Pay button fails, confirmed on a second try, with the evidence", async () => {
    const { d } = await run("broken.example");
    assert.equal(d.status, "FAILED");
    assert.equal(d.attempts, 2, "re-run once before believing it");
    assert.equal(d.flaky, false);
    assert.ok(d.failed_step_index !== null && d.failed_step_index >= 3, `fails at "Pay now" or the check after it, got step ${d.failed_step_index! + 1}`);
    assert.ok(d.console_logs.some((c) => /PaystackPop|setup/.test(c.text)), "the JavaScript error is recorded");
    assert.ok(d.network_errors.some((n) => n.status === 500 && n.url.includes("/api/checkout")), "the failing API call is recorded");
    assert.ok(d.explanation, "has a plain-language explanation");
    assert.equal(d.explanation!.category, "js_error", `explanation: ${JSON.stringify(d.explanation)}`);
    assert.ok(d.artifacts.video && existsSync(d.artifacts.video), "video of the failing run");
    assert.ok(d.artifacts.failure_screenshot && existsSync(d.artifacts.failure_screenshot), "screenshot of the failure");
    assert.deepEqual(d.steps.slice(d.failed_step_index! + 1).map((s) => s.status), d.steps.slice(d.failed_step_index! + 1).map(() => "skipped"));
  });

  test("fails once then passes: marked flaky, not failed", async () => {
    const { d } = await run("flaky.example");
    assert.equal(d.status, "PASSING");
    assert.equal(d.flaky, true);
    assert.equal(d.attempts, 2);
    assert.ok(d.first_attempt_error, "keeps the first attempt's error");
  });

  test("a check for text that never appears fails the run", async () => {
    const { d } = await run("working.example", ["Click “Add to bag”", "Check that “Order confirmed” is visible"]);
    assert.equal(d.status, "FAILED");
    assert.equal(d.failed_step_index, 1);
    assert.equal(d.explanation?.category, "text_missing");
  });

  test("a step naming a button that doesn't exist fails at that step", async () => {
    const { d } = await run("working.example", ["Click “Apply coupon”"]);
    assert.equal(d.status, "FAILED");
    assert.equal(d.failed_step_index, 0);
  });

  test("refuses to open a private-network address and says why", async () => {
    const before = shops.log.length;
    const d = await runFlowConfirmed({
      runId: "private", startUrl: "http://127.0.0.1:5432/", steps: [{ instruction: "Click “Go”" }],
      viewport: "desktop", resolver: getResolver("heuristic"), outDir: path.join(dir, "private"), stepTimeoutMs: 2_000,
    }, 0);
    assert.equal(d.status, "FAILED");
    assert.match(d.error_message ?? "", /private network/i);
    assert.equal(shops.log.length, before);
  });
});

// "Runs every hour, every 6 hours or daily": the scheduler (GitHub Actions at minute 7 of each
// hour, src/cli/run-due.ts) decides which flows are due with isDue(), and fairOrder() decides
// who goes first when more are due than one tick runs.
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isDue, parseCron } from "../src/cron.ts";

delete process.env.SUPABASE_URL; // importing run-due runs its main(), which must then do nothing
const { fairOrder } = await import("../src/cli/run-due.ts");

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const at = (s: string) => new Date(`2026-12-28T${s}:00Z`);
const iso = (s: string) => at(s).toISOString();

// The choices the flow builder offers (apps/web/lib/flow-detail.ts), read from the file so the
// test follows the app.
const webSchedules = [...readFileSync(path.join(root, "apps/web/lib/flow-detail.ts"), "utf8").matchAll(/\["([^"]+)", "([^"]+)"\]/g)].map((m) => [m[1], m[2]] as const);
const HOURLY = webSchedules.find(([l]) => /hour/i.test(l) && !/6/.test(l))![1];
const SIX = webSchedules.find(([l]) => /6/.test(l))![1];
const DAILY = webSchedules.find(([l]) => /daily/i.test(l))![1];

describe("which flows are due", () => {
  test("every schedule the app offers is understood by the worker", () => {
    assert.ok(webSchedules.length >= 3, JSON.stringify(webSchedules));
    for (const [, cron] of webSchedules) assert.doesNotThrow(() => parseCron(cron), cron);
  });

  test("the GitHub Actions job runs at least every hour", () => {
    const yml = readFileSync(path.join(root, ".github/workflows/scheduled-runs.yml"), "utf8");
    const cron = yml.match(/- cron:\s*"([^"]+)"/)![1];
    const c = parseCron(cron);
    const hours = new Set<number>();
    for (let m = 0; m < 24 * 60; m++) { const d = new Date(Date.UTC(2026, 11, 28, 0, m)); if (c.matches(d)) hours.add(d.getUTCHours()); }
    assert.equal(hours.size, 24, `${cron} runs in ${hours.size} of 24 hours`);
  });

  test("a new flow runs at the next tick", () => assert.equal(isDue(HOURLY, null, at("10:07")), true));

  test("hourly: runs once each hour, not twice", () => {
    assert.equal(isDue(HOURLY, iso("14:07"), at("15:07")), true, "next hour");
    assert.equal(isDue(HOURLY, iso("14:07"), at("14:59")), false, "same hour");
    assert.equal(isDue(HOURLY, iso("15:07"), at("15:30")), false, "a Run now earlier this hour doesn't make it run again");
  });

  test("hourly: a late or missed GitHub tick still runs it (once)", () => {
    assert.equal(isDue(HOURLY, iso("13:07"), at("15:41")), true);
    assert.equal(isDue(HOURLY, iso("15:41"), at("15:50")), false);
  });

  test("every 6 hours: at 00, 06, 12, 18 only", () => {
    assert.equal(isDue(SIX, iso("06:07"), at("11:07")), false);
    assert.equal(isDue(SIX, iso("06:07"), at("12:07")), true);
  });

  test("daily: once a day", () => {
    assert.equal(isDue(DAILY, "2026-12-27T06:07:00Z", at("05:07")), false);
    assert.equal(isDue(DAILY, "2026-12-27T06:07:00Z", at("06:07")), true);
    assert.equal(isDue(DAILY, iso("06:07"), at("23:07")), false);
  });

  test("a flow with no schedule never runs on its own", () => assert.equal(isDue(null, null, at("10:07")), false));
});

describe("fair turns when many flows are due", () => {
  const flow = (ws: string, n: number, last: string | null) => ({ id: `${ws}-${n}`, workspace_id: ws, last_run_at: last });

  test("one customer with many flows can't push another out", () => {
    const due = [...Array.from({ length: 30 }, (_, i) => flow("big", i, iso("09:07"))), flow("small", 0, iso("09:07"))];
    const order = fairOrder(due).map((f) => f.workspace_id);
    assert.ok(order.slice(0, 2).includes("small"), order.slice(0, 4).join());
  });

  test("never-run and longest-waiting flows go first", () => {
    const order = fairOrder([flow("a", 1, iso("12:07")), flow("a", 2, null), flow("a", 3, iso("08:07"))]).map((f) => f.id);
    assert.deepEqual(order, ["a-2", "a-3", "a-1"]);
  });

  // The per-tick cap, as the worker reads it (FLOWGUARD_MAX_RUNS_PER_TICK, default in run-due.ts).
  const LIMIT = Number(process.env.FLOWGUARD_MAX_RUNS_PER_TICK || readFileSync(path.join(root, "apps/worker/src/cli/run-due.ts"), "utf8").match(/FLOWGUARD_MAX_RUNS_PER_TICK \|\| (\d+)/)![1]);

  /** Simulate `hours` hourly ticks; returns how many times each flow ran. */
  function simulate(perWorkspace: Record<string, number>, hours = 12) {
    const flows = Object.entries(perWorkspace).flatMap(([ws, n]) => Array.from({ length: n }, (_, i) => ({ ...flow(ws, i, null), runs: 0 })));
    for (let h = 0; h < hours; h++) {
      const now = new Date(Date.UTC(2026, 11, 28, h, 7));
      const due = flows.filter((f) => isDue(HOURLY, f.last_run_at, now));
      for (const f of fairOrder(due).slice(0, LIMIT)) { f.last_run_at = now.toISOString(); f.runs++; }
    }
    return flows;
  }

  test("when the work fits in one tick, every hourly flow runs every hour", () => {
    const flows = simulate({ a: 6, b: 6, c: 6 });
    assert.deepEqual([...new Set(flows.map((f) => f.runs))], [12]);
  });

  test("when there's more work than fits, no flow is starved", () => {
    const flows = simulate({ a: 25, b: 25, c: 10 });
    assert.ok(flows.every((f) => f.runs >= 2), `fewest runs in 12 hours: ${Math.min(...flows.map((f) => f.runs))}`);
  });

  // The plan allows 25 flows, and "Hourly" is the default schedule. The scheduler runs at most
  // LIMIT flows per hour for the whole service, so one customer on the full plan already can't
  // get hourly runs, and every extra customer makes it worse.
  test("a customer using the full 25-flow allowance gets every flow run every hour", () => {
    const flows = simulate({ a: 25 });
    const fewest = Math.min(...flows.map((f) => f.runs));
    assert.equal(fewest, 12, `with ${LIMIT} runs per tick, some flows ran only ${fewest} times in 12 hours`);
  });

});

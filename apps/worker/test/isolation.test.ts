// "You can see this one run and nothing else from their account": each customer sees and changes
// only their own sites, flows and results, run results come only from Oluso's worker, replay
// links follow the owner's "public links" switch, and the beta limits hold.
// Runs Oluso's real migrations (supabase/migrations) on a throwaway local Postgres.
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { createUser, postgresUnavailable, startPostgres, type Db } from "./helpers/postgres.ts";

const skip = postgresUnavailable();
let db: Db;
let A: { id: string; workspace: string };
let B: { id: string; workspace: string };
let flowA: string;
let tokenA: string;
const steps = (n: number) => JSON.stringify(Array.from({ length: n }, (_, i) => ({ instruction: `Click “Step ${i + 1}”` })));
const newFlow = (ws: string, name = "Checkout", n = 3) =>
  `insert into public.flows (workspace_id, name, start_url, steps_json) values ('${ws}', '${name}', 'https://kemi.example/', '${steps(n)}'::jsonb)`;
const one = (rows: string[][]) => rows[0]?.[0];

if (!skip) {
  before(() => { db = startPostgres(); });
  after(() => db?.stop());
}

describe("customers are kept apart", { skip: skip ?? false }, () => {
  before(() => {
    A = createUser(db, "ada@kemi.example");
    B = createUser(db, "bola@other.example");
    flowA = one(db.as(A.id, `${newFlow(A.workspace)} returning id`))!;
    // Run results are written by the worker with the service role (here: the database owner).
    tokenA = one(db.admin(`insert into public.flow_runs (flow_id, status, error_message) values ('${flowA}', 'FAILED', 'Step 4 failed') returning public_share_token`))!;
    db.admin(`insert into storage.objects (bucket_id, name) values ('replays', '${A.workspace}/run-1/video.webm')`);
    db.admin(`update public.workspaces set slack_webhook_url = 'https://hooks.slack.com/services/T/B/ada' where id = '${A.workspace}'`);
  });
  test("a new account gets exactly one workspace of its own", () => {
    assert.equal(one(db.as(A.id, "select count(*) from public.workspaces")), "1");
    assert.equal(one(db.as(A.id, "select id from public.workspaces")), A.workspace);
  });

  test("an owner sees their own flow and its runs", () => {
    assert.equal(one(db.as(A.id, "select count(*) from public.flows")), "1");
    assert.equal(one(db.as(A.id, "select count(*) from public.flow_runs")), "1");
  });

  test("another customer sees none of it: workspace, Slack address, flows, runs", () => {
    assert.equal(one(db.as(B.id, `select count(*) from public.workspaces where id = '${A.workspace}'`)), "0");
    assert.equal(one(db.as(B.id, "select count(*) from public.workspaces where slack_webhook_url is not null")), "0");
    assert.equal(one(db.as(B.id, "select count(*) from public.flows")), "0");
    assert.equal(one(db.as(B.id, "select count(*) from public.flow_runs")), "0");
    assert.equal(one(db.as(B.id, `select count(*) from public.flow_runs where public_share_token = '${tokenA}'`)), "0");
  });

  test("another customer can't change, delete or add to someone else's flows", () => {
    assert.equal(db.as(B.id, `update public.flows set name = 'hacked' where id = '${flowA}' returning id`).length, 0);
    assert.equal(db.as(B.id, `delete from public.flows where id = '${flowA}' returning id`).length, 0);
    assert.equal(one(db.admin(`select name from public.flows where id = '${flowA}'`)), "Checkout");
    assert.match(db.tryAs(B.id, newFlow(A.workspace)), /row-level security/);
  });

  test("a customer can't move their own flow into someone else's workspace", () => {
    const flowB = one(db.as(B.id, `${newFlow(B.workspace, "Signup")} returning id`))!;
    assert.match(db.tryAs(B.id, `update public.flows set workspace_id = '${A.workspace}' where id = '${flowB}'`), /row-level security/);
  });

  test("a customer can't write or edit run results (only Oluso's worker can)", () => {
    assert.match(db.tryAs(A.id, `insert into public.flow_runs (flow_id, status) values ('${flowA}', 'PASSING')`), /row-level security|permission/);
    assert.equal(db.as(A.id, `update public.flow_runs set status = 'PASSING' where flow_id = '${flowA}' returning id`).length, 0);
    assert.equal(one(db.admin(`select status from public.flow_runs where flow_id = '${flowA}'`)), "FAILED");
  });

  test("anonymous visitors can't list anything", () => {
    for (const t of ["workspaces", "flows", "flow_runs", "public_scans"]) assert.equal(one(db.as(null, `select count(*) from public.${t}`)), "0", t);
  });

  test("recordings in storage: only the owner can read their workspace's files", () => {
    assert.equal(one(db.as(A.id, "select count(*) from storage.objects")), "1");
    assert.equal(one(db.as(B.id, "select count(*) from storage.objects")), "0");
    assert.equal(one(db.as(null, "select count(*) from storage.objects")), "0");
  });

  // Replay links are read by Oluso's web server only (migration 0007): it calls
  // get_replay_for(token, viewer) with the service role, passing who is looking.
  const replay = (viewer: string | null, token: string, field = "error_message") =>
    one(db.admin(`select coalesce(public.get_replay_for('${token}', ${viewer ? `'${viewer}'` : "null"})->>'${field}', 'none')`));

  test("a replay link opens that one run for anyone while public links are on", () => {
    assert.equal(replay(null, tokenA), "Step 4 failed");
    assert.equal(one(db.admin(`select coalesce(public.get_replay_for('${tokenA}', null)->'flow'->>'workspace_id', 'hidden')`)), "hidden", "doesn't reveal the workspace");
  });

  test("with public links off, only the owner can open the replay", () => {
    db.as(A.id, `update public.workspaces set public_replays = false where id = '${A.workspace}'`);
    try {
      assert.equal(replay(null, tokenA), "none", "anonymous");
      assert.equal(replay(B.id, tokenA), "none", "another customer");
      assert.equal(replay(A.id, tokenA), "Step 4 failed", "owner");
    } finally {
      db.as(A.id, `update public.workspaces set public_replays = true where id = '${A.workspace}'`);
    }
  });

  test("short or guessed tokens open nothing", () => {
    assert.equal(replay(null, tokenA.slice(0, 31)), "none");
    assert.equal(replay(null, ""), "none");
    assert.equal(replay(null, "%"), "none");
  });

  // Runs are stored unmasked (the owner sees them as written). Anyone holding a replay link has
  // the token, and the public (anon) key is in every page, so the lookup must not be callable
  // with it: otherwise passwords typed into steps can be read straight from the database.
  test("visitors and other customers can't read a run from the database directly", () => {
    for (const who of [null, B.id, A.id]) {
      assert.match(db.tryAs(who, `select public.get_public_run('${tokenA}')`), /permission denied/, `get_public_run as ${who ?? "anonymous"}`);
      assert.match(db.tryAs(who, `select public.get_replay_for('${tokenA}', '${A.id}')`), /permission denied/, `get_replay_for as ${who ?? "anonymous"}`);
    }
  });
});

describe("beta limits", { skip: skip ?? false }, () => {
  let C: { id: string; workspace: string };
  before(() => { C = createUser(db, "chidi@limits.example"); });

  test("a flow can have up to 25 steps, not 26", () => {
    assert.equal(db.tryAs(C.id, newFlow(C.workspace, "Long", 25)), "");
    assert.match(db.tryAs(C.id, newFlow(C.workspace, "Too long", 26)), /1 to 25 steps/);
    db.as(C.id, `delete from public.flows where workspace_id = '${C.workspace}'`);
  });

  test("only the schedules the app offers are accepted", () => {
    assert.match(db.tryAs(C.id, `insert into public.flows (workspace_id, name, start_url, steps_json, schedule_cron) values ('${C.workspace}', 'Spam', 'https://kemi.example/', '${steps(1)}'::jsonb, '* * * * *')`), /hourly, every 6 hours or daily/);
  });

  test("a workspace can hold 25 flows, not 26", () => {
    for (let i = 0; i < 25; i++) assert.equal(db.tryAs(C.id, newFlow(C.workspace, `F${i}`)), "", `flow ${i + 1}`);
    assert.match(db.tryAs(C.id, newFlow(C.workspace, "F26")), /already has 25 flows/);
  });

  // The limit counts per workspace, and a signed-in customer may create workspaces for
  // themselves (policy "workspaces: owner insert"). Extra workspaces also get extra turns in
  // the scheduler's per-workspace fairness.
  test("one account can't get past 25 flows by making another workspace", () => {
    const err = db.tryAs(C.id, `insert into public.workspaces (owner_id, name) values ('${C.id}', 'Second')`);
    if (!err) {
      const ws2 = one(db.as(C.id, "select id from public.workspaces where name = 'Second'"))!;
      db.tryAs(C.id, newFlow(ws2, "F26"));
    }
    const total = one(db.as(C.id, "select count(*) from public.flows"));
    assert.equal(total, "25", `the account now has ${total} flows`);
  });

  // "workspaces: owner update" lets the owner change every column, including plan.
  test("a customer can't change their own plan", () => {
    db.tryAs(C.id, `update public.workspaces set plan = 'team' where owner_id = '${C.id}'`);
    const plans = db.as(C.id, "select distinct plan from public.workspaces").map((r) => r[0]);
    assert.deepEqual(plans, ["free"], `plan is now ${plans}`);
  });
});

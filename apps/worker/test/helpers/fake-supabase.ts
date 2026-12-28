/**
 * Just enough of Supabase (PostgREST, Storage, Auth admin) for executeAndPersist(): it stores
 * what the worker writes so tests can check it. Not a real database; isolation between
 * customers is tested against real Postgres in test/isolation.test.ts.
 */
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";

export interface FakeState {
  workspace: { id: string; owner_id: string; slack_webhook_url: string | null; alert_email: boolean };
  ownerEmail: string;
  runs: Array<Record<string, unknown>>;
  uploads: string[];
  flowUpdates: Array<Record<string, unknown>>;
  requests: string[];
}

export async function startFakeSupabase(state: FakeState): Promise<{ url: string; close(): Promise<void> }> {
  const server: Server = createServer(async (req, res) => {
    let raw = "";
    for await (const c of req) raw += c;
    const url = new URL(req.url ?? "/", "http://x");
    state.requests.push(`${req.method} ${url.pathname}${url.search}`);
    const json = (status: number, body: unknown) => { res.writeHead(status, { "content-type": "application/json" }); res.end(JSON.stringify(body)); };
    const wantsObject = String(req.headers.accept ?? "").includes("vnd.pgrst.object");

    if (url.pathname.startsWith("/storage/v1/object/replays/") && req.method === "POST") {
      state.uploads.push(decodeURIComponent(url.pathname.replace("/storage/v1/object/replays/", "")));
      return json(200, { Key: url.pathname });
    }
    if (url.pathname === "/rest/v1/flow_runs" && req.method === "POST") {
      const row = JSON.parse(raw);
      const token = `tok_${"x".repeat(40)}_${state.runs.length}`;
      state.runs.push({ ...row, public_share_token: token });
      const out = { public_share_token: token };
      return json(201, wantsObject ? out : [out]);
    }
    if (url.pathname === "/rest/v1/flows" && req.method === "PATCH") {
      state.flowUpdates.push(JSON.parse(raw));
      res.writeHead(204).end();
      return;
    }
    if (url.pathname === "/rest/v1/workspaces" && req.method === "GET") {
      const ws = url.searchParams.get("id") === `eq.${state.workspace.id}` ? { owner_id: state.workspace.owner_id, alert_email: state.workspace.alert_email } : null;
      if (wantsObject) return ws ? json(200, ws) : json(406, { code: "PGRST116", message: "no rows" });
      return json(200, ws ? [ws] : []);
    }
    if (url.pathname === `/auth/v1/admin/users/${state.workspace.owner_id}`) {
      return json(200, { id: state.workspace.owner_id, email: state.ownerEmail, aud: "authenticated", role: "authenticated" });
    }
    json(404, { message: `fake supabase: no route for ${req.method} ${url.pathname}` });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address() as AddressInfo;
  return { url: `http://127.0.0.1:${port}`, close: () => new Promise((r) => { server.closeAllConnections(); server.close(() => r()); }) };
}

/** Outgoing alert requests (Slack, Brevo), captured instead of sent. */
export interface Captured { url: string; body: string }

/** Replace fetch: alert hosts are captured; local addresses pass through; anything else fails. */
export function captureAlerts(): { sent: Captured[]; restore(): void } {
  const real = globalThis.fetch;
  const sent: Captured[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    const host = new URL(url).hostname;
    if (host === "127.0.0.1") return real(input, init);
    sent.push({ url, body: typeof init?.body === "string" ? init.body : String(init?.body ?? "") });
    return new Response("ok", { status: 200 });
  }) as typeof fetch;
  return { sent, restore: () => { globalThis.fetch = real; } };
}

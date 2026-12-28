/**
 * A throwaway local Postgres with Oluso's real migrations (supabase/migrations) applied, for
 * testing the database's own rules: row-level security between customers, the public replay
 * function and the flow limits.
 *
 * Supabase provides `auth.users`, `auth.uid()`, the storage schema and the anon/authenticated
 * roles; supabase-shim.sql stands in for those, as small as the migrations need. auth.uid()
 * reads `request.jwt.claim.sub`, which is what PostgREST sets for a signed-in request.
 */
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir, userInfo } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const MIGRATIONS = path.resolve(here, "../../../../supabase/migrations");

function pgBin(): string | null {
  if (process.env.PG_BIN && existsSync(path.join(process.env.PG_BIN, "initdb"))) return process.env.PG_BIN;
  const base = "/usr/lib/postgresql";
  if (!existsSync(base)) return null;
  const v = readdirSync(base).sort((a, b) => Number(b) - Number(a)).find((d) => existsSync(path.join(base, d, "bin/initdb")));
  return v ? path.join(base, v, "bin") : null;
}

export interface Db {
  /** Run SQL as the database owner (like Supabase's service role); returns rows as arrays of strings. */
  admin(sql: string): string[][];
  /** Run SQL as a signed-in user (role authenticated, auth.uid() = userId), or anonymously (null). */
  as(userId: string | null, sql: string): string[][];
  /** Like `as`, but returns the error message instead of throwing ('' when it worked). */
  tryAs(userId: string | null, sql: string): string;
  stop(): void;
}

/** Why the database tests can't run here, or null when they can. */
export function postgresUnavailable(): string | null {
  return pgBin() ? null : "no Postgres server binaries found (set PG_BIN to the folder with initdb)";
}

export function startPostgres(): Db {
  const bin = pgBin()!;
  const root = userInfo().uid === 0;
  const dir = mkdtempSync(path.join(tmpdir(), "oluso-pg-"));
  chmodSync(dir, 0o777);
  const data = path.join(dir, "data");
  const port = String(20000 + Math.floor(Math.random() * 20000));
  // Postgres refuses to run as root; use the postgres account when the tests run as root.
  const run = (cmd: string, args: string[], input?: string) => {
    const full = root ? ["runuser", ["-u", "postgres", "--", path.join(bin, cmd), ...args]] as const : [path.join(bin, cmd), args] as const;
    return execFileSync(full[0], full[1] as string[], { input, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });
  };
  run("initdb", ["-D", data, "-U", "postgres", "--auth=trust", "-E", "UTF8"]);
  run("pg_ctl", ["-D", data, "-w", "-l", path.join(dir, "log"), "-o", `-k ${dir} -p ${port} -c listen_addresses=''`, "start"]);

  const psql = (sql: string, allowError = false) => {
    const args = ["-h", dir, "-p", port, "-U", "postgres", "-d", "postgres", "-X", "-q", "-At", "-F", "\t", "-v", "ON_ERROR_STOP=1"];
    const full = root ? ["runuser", ["-u", "postgres", "--", path.join(bin, "psql"), ...args]] as const : [path.join(bin, "psql"), args] as const;
    const r = spawnSync(full[0], full[1] as string[], { input: sql, encoding: "utf8" });
    if (r.status !== 0) {
      const msg = (r.stderr || "").replace(/^psql:<stdin>:\d+: /gm, "").trim();
      if (allowError) return { rows: [] as string[][], error: msg };
      throw new Error(msg);
    }
    const rows = r.stdout.split("\n").filter((l) => l.length).map((l) => l.split("\t"));
    return { rows, error: "" };
  };
  const asUser = (userId: string | null, sql: string) =>
    `begin;\nset local role ${userId ? "authenticated" : "anon"};\nselect set_config('request.jwt.claim.sub', '${userId ?? ""}', true) \\g /dev/null\n${sql};\ncommit;`;

  psql(readFileSync(path.join(here, "supabase-shim.sql"), "utf8"));
  for (const f of readdirSync(MIGRATIONS).filter((f) => f.endsWith(".sql")).sort()) psql(readFileSync(path.join(MIGRATIONS, f), "utf8"));
  // Supabase's default privileges: the API roles can use public tables; RLS decides the rows.
  psql("grant usage on schema public to anon, authenticated; grant all on all tables in schema public to anon, authenticated; grant all on all sequences in schema public to anon, authenticated;");

  return {
    admin: (sql) => psql(sql).rows,
    as: (userId, sql) => psql(asUser(userId, sql)).rows,
    tryAs: (userId, sql) => psql(asUser(userId, sql), true).error,
    stop: () => {
      try { run("pg_ctl", ["-D", data, "-m", "immediate", "stop"]); } catch {}
      rmSync(dir, { recursive: true, force: true });
    },
  };
}

/** Make a user the way Supabase sign-up does (the on_auth_user_created trigger makes their workspace). */
export function createUser(db: Db, email: string): { id: string; workspace: string } {
  const [[id]] = db.admin(`insert into auth.users (email) values ('${email}') returning id;`);
  const [[workspace]] = db.admin(`select id from public.workspaces where owner_id = '${id}';`);
  return { id, workspace };
}

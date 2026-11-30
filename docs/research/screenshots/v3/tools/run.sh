#!/usr/bin/env bash
# Build the web app twice (sample mode, then pointed at the mock Supabase) and screenshot both.
#   bash docs/research/screenshots/v3/tools/run.sh docs/research/screenshots/v3/after
#   bash docs/research/screenshots/v3/tools/run.sh - --overflow     (overflow check only)
set -euo pipefail
OUT="${1:?output dir or -}"
FLAG="${2:-}"
TOOLS="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$TOOLS/../../../../.." && pwd)"
WEB="$ROOT/apps/web"
[[ "$OUT" != "-" ]] && OUT="$(mkdir -p "$OUT" && cd "$OUT" && pwd)"
export NODE_PATH="$ROOT/node_modules:${NODE_PATH:-}"

stop() { pkill -f "next start" || true; pkill -f next-server || true; [[ -n "${SERVER:-}" ]] && kill "$SERVER" 2>/dev/null || true; [[ -n "${MOCK:-}" ]] && kill "$MOCK" 2>/dev/null || true; }
trap stop EXIT

serve() {
  (cd "$WEB" && npx next build >/dev/null && (npx next start -p 3000 >/dev/null 2>&1 & echo $! > /tmp/fg-next.pid))
  SERVER=$(cat /tmp/fg-next.pid)
  for _ in $(seq 1 60); do curl -s -o /dev/null http://localhost:3000/ && break; sleep 0.5; done
}

# 1. Sample mode: no Supabase.
NEXT_PUBLIC_SUPABASE_URL= NEXT_PUBLIC_SUPABASE_ANON_KEY= serve
(cd "$TOOLS" && node shoot.mjs "$OUT" demo $FLAG)
kill "$SERVER" 2>/dev/null || true; pkill -f "next start" || true; pkill -f next-server || true; SERVER=""; sleep 1

# 2. "Live" mode against the mock.
node "$TOOLS/mock-supabase.mjs" & MOCK=$!
export NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54329 NEXT_PUBLIC_SUPABASE_ANON_KEY=anon SUPABASE_SERVICE_ROLE_KEY=service
serve
(cd "$TOOLS" && node shoot.mjs "$OUT" live $FLAG)

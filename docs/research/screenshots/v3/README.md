# Round 3 screenshots

`before/` is `main` at the start of the round; `after/` is the end. Every route at 375 and 1440 px wide, light and dark, full page: `<route>-<width>-<light|dark>.jpg`.

Routes without a prefix are **sample mode** (no Supabase env vars). These come from a build pointed at `tools/mock-supabase.mjs`, a small fake Supabase:

- `live-landing`, `login`, `signup`: signed out.
- `replay-public`, `scan-report`, `scan-running`, `*-missing`: public links.
- `monitors-first-run`, `flow-new-first`, `alerts-live`, `settings-live`: a new account with no flows.
- `monitors-live`, `flow-live`, `replay-owner`: an account with three flows and a month of runs.
- `loading-app`, `loading-public`: a page caught while its data is still loading. `error-app`, `error-public`: a page that crashed. Both come from special ids in the mock, not from anything in the app.

## Tools

- `tools/run.sh <outDir>`: builds twice (sample mode, then pointed at the mock) and screenshots both. Add `--overflow` (with `-` as the out dir) to check for sideways scrolling at 320–1440 px, or `--contrast` to check WCAG AA text contrast on every route.
- `tools/outline-wordmark.mjs`, `tools/gen-brand-outlines.mjs`: turn the wordmark and ₦0 into SVG paths from the self-hosted Plex font.
- `tools/record-sample.mjs`: records the sample replay in `apps/web/public/sample/` (a made-up test shop with a broken Pay button, run in Chromium at 390 × 844).

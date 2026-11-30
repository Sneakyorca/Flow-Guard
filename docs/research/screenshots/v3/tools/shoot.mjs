// Screenshot every route at 375 and 1440 px, light and dark, and check for sideways scrolling
// at 320/375/414/768/1024/1440. Run against `next start` on BASE (default http://localhost:3000).
//
//   node shoot.mjs <outDir> demo|live          screenshots
//   node shoot.mjs - demo|live --overflow      overflow check only (prints offenders)
//
// "demo" = a build with no Supabase env vars. "live" = a build pointed at mock-supabase.mjs.
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const [, , outDir, mode = "demo", flag] = process.argv;
const BASE = process.env.BASE || "http://localhost:3000";
const RUN_TOKEN = "f".repeat(8) + "0".repeat(24) + "run1";
const SCAN_DONE = "d".repeat(36);
const SCAN_RUNNING = "r".repeat(36);
const FLOW = "aaaaaaaa-0000-0000-0000-000000000001";

/** [name, path, signed-in user ("" | "empty" | "full")] */
const ROUTES = mode === "demo"
  ? [
      ["landing", "/", ""],
      ["help", "/help", ""],
      ["terms", "/terms", ""],
      ["privacy", "/privacy", ""],
      ["monitors", "/monitors", ""],
      ["flow", "/flows/f-checkout", ""],
      ["flow-new", "/flows/new", ""],
      ["flow-edit", "/flows/f-signup/edit", ""],
      ["alerts", "/alerts", ""],
      ["settings", "/settings", ""],
      ["scan-in-app", "/scan", ""],
      ["replay-sample", "/replay/482", ""],
      ["not-found", "/this-page-does-not-exist", ""],
    ]
  : [
      ["live-landing", "/", ""],
      ["login", "/login", ""],
      ["signup", "/signup", ""],
      ["replay-public", `/replay/${RUN_TOKEN}`, ""],
      ["replay-missing", "/replay/not-a-real-token-not-a-real-token-xx", ""],
      ["scan-report", `/scan/${SCAN_DONE}`, ""],
      ["scan-running", `/scan/${SCAN_RUNNING}`, ""],
      ["scan-missing", "/scan/not-a-real-token-not-a-real-token-xx", ""],
      ["monitors-first-run", "/monitors", "empty"],
      ["flow-new-first", "/flows/new", "empty"],
      ["alerts-live", "/alerts", "empty"],
      ["settings-live", "/settings", "empty"],
      ["monitors-live", "/monitors", "full"],
      ["flow-live", `/flows/${FLOW}`, "full"],
      ["replay-owner", `/replay/${RUN_TOKEN}`, "full"],
    ];

function sessionCookie(token) {
  const session = {
    access_token: token, token_type: "bearer", expires_in: 36000, expires_at: Math.floor(Date.now() / 1000) + 36000, refresh_token: "r",
    user: { id: `u-${token}`, email: token === "empty" ? "ada@shopkemi.com" : "tolu@shopkemi.com", aud: "authenticated", role: "authenticated" },
  };
  return { name: "sb-127-auth-token", value: `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`, url: BASE };
}

async function page(browser, width, scheme, user) {
  const ctx = await browser.newContext({ viewport: { width, height: width < 600 ? 800 : 900 }, colorScheme: scheme, deviceScaleFactor: 1, reducedMotion: "reduce" });
  if (user) await ctx.addCookies([sessionCookie(user)]);
  return [ctx, await ctx.newPage()];
}

async function settle(p) {
  await p.waitForLoadState("networkidle").catch(() => {});
  await p.evaluate(() => document.fonts.ready).catch(() => {});
  await p.waitForTimeout(400);
}

const browser = await chromium.launch();
if (flag === "--overflow") {
  const bad = [];
  for (const [name, path, user] of ROUTES) {
    for (const w of [320, 375, 414, 768, 1024, 1440]) {
      const [ctx, p] = await page(browser, w, "light", user);
      await p.goto(BASE + path, { waitUntil: "domcontentloaded" });
      await settle(p);
      const r = await p.evaluate(() => {
        const vw = document.documentElement.clientWidth;
        const sw = document.documentElement.scrollWidth;
        const offenders = sw > vw ? [...document.querySelectorAll("body *")].filter((e) => e.getBoundingClientRect().right > vw + 1 && getComputedStyle(e).position !== "fixed").slice(0, 5).map((e) => `${e.tagName.toLowerCase()}.${[...e.classList].join(".")}`) : [];
        return { vw, sw, offenders };
      });
      if (r.sw > r.vw) bad.push(`${name} @${w}: scrollWidth ${r.sw} > ${r.vw} ${r.offenders.join(" ")}`);
      await ctx.close();
    }
  }
  console.log(bad.length ? bad.join("\n") : "No horizontal overflow on any route.");
} else {
  mkdirSync(outDir, { recursive: true });
  for (const [name, path, user] of ROUTES) {
    for (const w of [375, 1440]) {
      for (const scheme of ["light", "dark"]) {
        const [ctx, p] = await page(browser, w, scheme, user);
        await p.goto(BASE + path, { waitUntil: "domcontentloaded" });
        await settle(p);
        const file = join(outDir, `${name}-${w}-${scheme}.jpg`);
        await p.screenshot({ path: file, fullPage: true, type: "jpeg", quality: 70 });
        await ctx.close();
      }
    }
    console.log("shot", name);
  }
}
await browser.close();

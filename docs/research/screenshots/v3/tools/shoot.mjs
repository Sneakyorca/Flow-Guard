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
      // Loading and crash states, from special ids in mock-supabase.mjs.
      ["loading-app", "/flows/aaaaaaaa-0000-0000-0000-0000000000aa", "full", "loading"],
      ["error-app", "/flows/aaaaaaaa-0000-0000-0000-0000000000bb", "full"],
      ["loading-public", `/replay/${"s".repeat(36)}`, "", "loading"],
      ["error-public", `/replay/${"c".repeat(36)}`, ""],
    ];

// ONLY=landing,live-landing limits a run to those routes.
if (process.env.ONLY) { const only = process.env.ONLY.split(","); ROUTES.splice(0, ROUTES.length, ...ROUTES.filter(([n]) => only.includes(n))); }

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
if (flag === "--contrast") {
  // WCAG contrast of every element that has its own text, against the first opaque background behind it.
  const bad = new Set();
  for (const [name, path, user, how] of ROUTES) { if (how === "loading") continue;
    for (const scheme of ["light", "dark"]) {
      for (const w of [375, 1440]) {
        const [ctx, p] = await page(browser, w, scheme, user);
        await p.goto(BASE + path, { waitUntil: "domcontentloaded" });
        await settle(p);
        const found = await p.evaluate(() => {
          const rgb = (c) => { const srgb = c.startsWith("color(srgb"); const m = c.replace("color(srgb", "").match(/[\d.e-]+/g)?.map(Number) ?? [0, 0, 0, 0]; const k = srgb ? 255 : 1; return { r: m[0] * k, g: m[1] * k, b: m[2] * k, a: m.length > 3 ? m[3] : 1 }; };
          const lum = ({ r, g, b }) => [r, g, b].map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
          const mix = (top, bot) => ({ r: top.r * top.a + bot.r * (1 - top.a), g: top.g * top.a + bot.g * (1 - top.a), b: top.b * top.a + bot.b * (1 - top.a), a: 1 });
          const bgOf = (el) => { const layers = []; for (let e = el; e; e = e.parentElement) { const c = rgb(getComputedStyle(e).backgroundColor); if (c.a > 0) { layers.push(c); if (c.a >= 1) break; } } let out = { r: 255, g: 255, b: 255, a: 1 }; for (const l of layers.reverse()) out = mix(l, out); return out; };
          const out = [];
          for (const el of document.querySelectorAll("body *")) {
            if (!["SVG", "PATH", "VIDEO", "IMG"].includes(el.tagName.toUpperCase()) && [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) {
              const cs = getComputedStyle(el);
              if (cs.visibility === "hidden" || cs.display === "none" || el.closest("[aria-hidden=true]") || el.closest(".sr-only") || el.closest(":disabled") || el.closest("mark.ph")) continue;
              const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
              const fg = mix(rgb(cs.color), bgOf(el)); const bg = bgOf(el);
              const L1 = lum(fg), L2 = lum(bg); const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
              const size = parseFloat(cs.fontSize), bold = Number(cs.fontWeight) >= 700;
              const need = size >= 24 || (bold && size >= 18.66) ? 3 : 4.5;
              if (ratio < need) out.push(`${el.tagName.toLowerCase()}.${[...el.classList].join(".")} "${el.textContent.trim().slice(0, 30)}" ${ratio.toFixed(2)}`);
            }
          }
          return out;
        });
        for (const f of found) bad.add(`${scheme} ${name}: ${f}`);
        await ctx.close();
      }
    }
  }
  console.log(bad.size ? [...bad].join("\n") : "All text passes WCAG AA contrast.");
} else if (flag === "--overflow") {
  const bad = [];
  for (const [name, path, user, how] of ROUTES) { if (how === "loading") continue;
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
  for (const [name, path, user, how] of ROUTES) {
    for (const w of [375, 1440]) {
      for (const scheme of ["light", "dark"]) {
        const [ctx, p] = await page(browser, w, scheme, user);
        if (how === "loading") {
          // The page streams its loading state first; capture it before the slow data arrives.
          p.goto(BASE + path, { waitUntil: "commit" }).catch(() => {});
          await p.waitForTimeout(2500);
        } else {
          await p.goto(BASE + path, { waitUntil: "domcontentloaded" });
          await settle(p);
        }
        const file = join(outDir, `${name}-${w}-${scheme}.jpg`);
        await p.screenshot({ path: file, fullPage: true, type: "jpeg", quality: 70 });
        await ctx.close();
      }
    }
    console.log("shot", name);
  }
}
await browser.close();

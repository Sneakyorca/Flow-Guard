// Records the sample replay shown on the landing page and at /replay/482: a small test shop
// ("Kemi Skincare", made up) served from memory, opened in a real Chromium at 390 × 844 like a
// monitored mobile flow, with a JPEG after each step and a video of the whole run, the same
// artifacts the worker stores. Step 4's "Pay now" throws a TypeError, as in the sample incident.
//
//   node docs/research/screenshots/v3/tools/record-sample.mjs   → apps/web/public/sample/
import { chromium } from "playwright";
import { mkdirSync, readdirSync, renameSync, rmSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const OUT = join(dirname(fileURLToPath(import.meta.url)), "../../../../../apps/web/public/sample");
const TMP = join(OUT, ".video-tmp");
mkdirSync(TMP, { recursive: true });

const css = `
*{box-sizing:border-box;margin:0}body{font-family:Georgia,serif;background:#fbfaf6;color:#26301f}
header{display:flex;justify-content:space-between;align-items:center;padding:16px 20px;border-bottom:1px solid #e6e4dc}
.logo{font-size:26px;font-weight:700}.logo span{color:#b08752}.bag{font:14px system-ui;color:#5d6157}
main{padding:20px}h1{font-weight:400;font-size:28px;margin-bottom:6px}p.sub{font:14px system-ui;color:#6a6f63;margin-bottom:18px}
.card{display:flex;gap:14px;padding:12px;border:1px solid #e6e4dc;border-radius:10px;background:#fff;margin-bottom:12px;font:15px system-ui}
.img{width:84px;height:84px;border-radius:8px;background:linear-gradient(#e9dcc4,#cdb38a)}.img.b{background:linear-gradient(#efe7d6,#d9c7a3)}.img.c{background:linear-gradient(#5c4a3a,#2d241c)}
.card b{display:block;margin-bottom:4px}.card small{color:#6a6f63}
button{font:600 15px system-ui;border:0;border-radius:6px;padding:12px 14px;background:#33492f;color:#f4f5ea;width:100%;margin-top:14px}
label{display:block;font:600 13px system-ui;color:#6a6f63;margin:14px 0 6px}input{width:100%;font:15px system-ui;padding:11px;border:1px solid #d9dbd1;border-radius:6px;background:#fff}
.line{display:flex;justify-content:space-between;font:15px system-ui;padding:8px 0;color:#5d6157}.total{border-top:1px solid #e6e4dc;color:#26301f;font-weight:600;margin-top:6px;padding-top:12px}
.small{font:12px system-ui;color:#7b8176;text-align:center;margin-top:10px}`;

const page = (body) => `<!doctype html><html><head><meta charset=utf-8><meta name=viewport content="width=device-width"><title>Kemi Skincare</title><style>${css}</style></head><body>
<header><div class=logo>kemi<span>.</span></div><div class=bag id=bag>Bag (0)</div></header><main>${body}</main></body></html>`;

const SHOP = page(`<h1>Shop</h1><p class=sub>Small-batch skincare, made in Lagos.</p>
<div class=card><div class=img></div><div><b>Everyday Body Oil, 100ml</b><small>₦18,500</small><button onclick="add()">Add to bag</button></div></div>
<div class=card><div class="img b"></div><div><b>Shea Butter Balm</b><small>₦9,000</small></div></div>
<div class=card><div class="img c"></div><div><b>Black Soap Bar</b><small>₦4,500</small></div></div>
<script>function add(){document.getElementById('bag').textContent='Bag (1)';setTimeout(()=>location.href='/checkout',400)}</script>`);

const CHECKOUT = page(`<h1>Checkout</h1>
<div class=line><span>Everyday Body Oil, 100ml</span><span>₦18,500</span></div>
<div class=line><span>Delivery, Lagos</span><span>₦2,000</span></div>
<div class="line total"><span>Total</span><span>₦20,500</span></div>
<label for=email>Email</label><input id=email type=email placeholder="you@example.com">
<label for=phone>Phone</label><input id=phone type=tel placeholder="0803 000 0000">
<button id=pay onclick="payNow()">Pay now</button><p class=small>Payments by Paystack</p>
<script>document.getElementById('bag').textContent='Bag (1)';
function payNow(){fetch('/api/checkout',{method:'POST',body:JSON.stringify({amount:20500,currency:'NGN'})});
  // The Paystack script failed to load, so PaystackPop is undefined: the click does nothing.
  window.PaystackPop.setup({key:'pk_test_xxx',amount:2050000});}</script>`);

const browser = await chromium.launch();
const ctx = await browser.newContext({
  viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2,
  recordVideo: { dir: TMP, size: { width: 390, height: 844 } },
});
await ctx.route("https://shopkemi.com/**", (route) => {
  const u = new URL(route.request().url());
  if (u.pathname === "/api/checkout") return route.fulfill({ status: 500, contentType: "application/json", body: '{"error":"Payment provider initialization failed"}' });
  return route.fulfill({ contentType: "text/html; charset=utf-8", body: u.pathname === "/checkout" ? CHECKOUT : SHOP });
});
const p = await ctx.newPage();
const errors = [];
p.on("pageerror", (e) => errors.push(e.message));
const shot = (n) => p.screenshot({ path: join(OUT, `step-0${n}.jpg`), type: "jpeg", quality: 62, scale: "css" });
const pause = (ms) => p.waitForTimeout(ms);

// One JPEG after each step, like the worker. Steps (as written in the sample flow):
// 1 Check that “Everyday Body Oil” is visible · 2 Click “Add to bag” · 3 Type email · 4 Type phone · 5 Click “Pay now”
await p.goto("https://shopkemi.com/"); await pause(900); await shot(1);
await p.getByRole("button", { name: "Add to bag" }).click(); await p.waitForURL("**/checkout"); await pause(900); await shot(2);
await p.locator("#email").pressSequentially("ada.k@example.com", { delay: 45 }); await pause(300); await shot(3);
await p.locator("#phone").pressSequentially("0803 555 0142", { delay: 45 }); await pause(300); await shot(4);
await p.getByRole("button", { name: "Pay now" }).click(); await pause(2500); await shot(5);
await ctx.close();
await browser.close();

const [video] = readdirSync(TMP);
renameSync(join(TMP, video), join(OUT, "checkout.webm"));
rmSync(TMP, { recursive: true, force: true });
console.log("errors seen:", errors);
console.log("written to", OUT);

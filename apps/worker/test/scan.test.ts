// The free scan, as promised on the landing page: "broken links, pages that scroll sideways on
// a phone, JavaScript errors that stop buttons working", and nothing reported on a healthy site.
// Runs a real Chromium against test shops served by test/helpers/test-shops.ts.
import { after, before, describe, test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, statSync } from "node:fs";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Handler } from "./helpers/test-shops.ts";
import { brokenShop, sameErrorEverywhereShop, startShops, useProxy, type ShopServer } from "./helpers/test-shops.ts";
import { scanSite } from "../src/scanner.ts";

/** A healthy shop whose links are all ordinary pages. */
const healthyPagesOnly: Handler = ({ path: p }) => {
  const nav = `<nav><a href="/">Home</a> · <a href="/shop">Shop</a> · <a href="/about">About</a></nav>`;
  const pages: Record<string, string> = { "/": "Welcome", "/shop": "Shop", "/about": "About us" };
  if (pages[p]) return { body: `<!doctype html><meta name="viewport" content="width=device-width"><title>${pages[p]}</title>${nav}<h1>${pages[p]}</h1><p>Fits any phone.</p>` };
  return { status: 404, body: "not found" };
};

/** Same, plus a link to a PDF that exists (checked with a HEAD request, not opened as a page). */
const healthyWithPdf: Handler = (req) => (req.path === "/price-list.pdf" ? { type: "application/pdf", body: "%PDF-1.4" } : (() => {
  const r = healthyPagesOnly(req) as { status?: number; body: string };
  return req.path === "/" ? { ...r, body: r.body + `<a href="/price-list.pdf">Price list</a>` } : r;
})());

let shops: ShopServer;
let dir: string;
const scan = (host: string, extra: Partial<Parameters<typeof scanSite>[0]> = {}) =>
  scanSite({ scanId: host, url: `http://${host}/`, outDir: path.join(dir, host), budgetMs: 45_000, blockPrivateNetwork: true, ...extra });

before(async () => {
  shops = await startShops({
    "healthy.example": healthyPagesOnly,
    "healthy-pdf.example": healthyWithPdf,
    "broken.example": brokenShop,
    "same-error.example": sameErrorEverywhereShop,
  });
  useProxy(shops.proxy);
  dir = await mkdtemp(path.join(tmpdir(), "oluso-scan-"));
});
after(() => shops.close());

describe("free scan", () => {
  test("a healthy shop gets 100 and no problems", async () => {
    const r = await scan("healthy.example");
    assert.equal(r.pages_scanned.length, 3, "opens every page it can reach");
    assert.deepEqual(r.broken_links, []);
    assert.deepEqual(r.mobile_overflow, []);
    assert.deepEqual(r.console_errors, []);
    assert.equal(r.score, 100);
  });

  test("records a video of the homepage", async () => {
    const r = await scan("healthy.example", { outDir: path.join(dir, "video") });
    assert.ok(r.video && existsSync(r.video), "video file exists");
    assert.ok(statSync(r.video!).size > 1000, "video isn't empty");
  });

  test("finds a broken link, a page too wide for a phone and a JavaScript error", async () => {
    const r = await scan("broken.example");
    assert.deepEqual(r.broken_links.map((b) => [new URL(b.url).pathname, b.status]), [["/gift-cards", 404]]);
    assert.equal(new URL(r.broken_links[0].found_on).pathname, "/", "says which page the broken link is on");
    assert.deepEqual(r.mobile_overflow.map((o) => new URL(o.page).pathname), ["/delivery"]);
    assert.ok(r.mobile_overflow[0].scroll_width > 390, "reports how wide the page is");
    assert.ok(r.mobile_overflow[0].offenders.some((o) => o.includes("table#rates")), `names the element: ${r.mobile_overflow[0].offenders}`);
    assert.equal(r.console_errors.length, 1);
    assert.equal(new URL(r.console_errors[0].page).pathname, "/checkout");
    assert.match(r.console_errors[0].text, /PaystackPop|setup/);
    assert.equal(r.score, 70, "three problems cost 10 points each");
  });

  test("the same error on every page counts as one problem", async () => {
    const r = await scan("same-error.example");
    assert.equal(r.console_errors.length, 1, JSON.stringify(r.console_errors));
    assert.equal(r.console_errors[0].count, 3);
    assert.equal(r.score, 90);
  });

  test("never visits localhost, even when a page asks it to", async () => {
    const before = shops.log.length;
    const sneaky: Handler = () => ({ body: `<!doctype html><title>x</title><img src="http://127.0.0.1:9/x.png"><img src="http://localhost:9/y.png"><a href="http://169.254.169.254/latest/meta-data/">x</a>` });
    const s2 = await startShops({ "sneaky.example": sneaky });
    useProxy(s2.proxy);
    try {
      await scan("sneaky.example");
      assert.ok(!s2.log.some((l) => /127\.0\.0\.1|localhost|169\.254/.test(l)), s2.log.join("\n"));
    } finally {
      useProxy(shops.proxy);
      await s2.close();
    }
    assert.ok(shops.log.length >= before);
  });

  // browser.ts says link checks honour HTTPS_PROXY too, but only the browser does: the HEAD
  // requests for files (PDFs, images) go out directly. Behind a proxy, every such link is
  // reported broken on a healthy site.
  test("link checks for files use the same proxy as the browser (healthy PDF isn't 'broken')", async () => {
    const r = await scan("healthy-pdf.example");
    assert.deepEqual(r.broken_links, [], JSON.stringify(r.broken_links));
  });
});

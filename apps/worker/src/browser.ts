import { lookup } from "node:dns/promises";
import { chromium, type Browser, type BrowserContext } from "playwright";
import { isInternalHostname, isPrivateIp, VIEWPORTS, type Viewport } from "@flowguard/shared";

/**
 * Flows run on shared cloud machines (GitHub Actions). A customer-supplied URL must never
 * reach the machine's own services or the cloud metadata endpoint (169.254.169.254), and
 * the recording would show whatever it found. Abort any request to an internal host.
 * Hostnames are checked as written; assertPublicUrl() also resolves the start page's DNS.
 */
export async function blockPrivateNetwork(ctx: BrowserContext): Promise<void> {
  await ctx.route("**/*", (route) => {
    let host = "";
    try { host = new URL(route.request().url()).hostname; } catch { return route.abort("blockedbyclient"); }
    if (host && isInternalHostname(host)) return route.abort("blockedbyclient");
    return route.continue();
  });
}

/** Throws a readable error when a URL isn't http(s) on the public internet (checks DNS too). */
export async function assertPublicUrl(raw: string): Promise<void> {
  let u: URL;
  try { u = new URL(raw); } catch { throw new Error(`"${raw}" isn't a valid web address`); }
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("Only http and https addresses can be monitored");
  if (isInternalHostname(u.hostname)) throw new Error(`${u.hostname} is a private network address, which Oluso can't open`);
  const addrs = await lookup(u.hostname, { all: true }).catch(() => []);
  if (addrs.some((a) => isPrivateIp(a.address))) throw new Error(`${u.hostname} points to a private network address, which Oluso can't open`);
}

const MOBILE_UA =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

/** Honour HTTPS_PROXY for both the browser and Playwright's API request context (link checks). */
function proxyFromEnv() {
  const server = process.env.HTTPS_PROXY || process.env.https_proxy;
  if (!server) return undefined;
  const bypass = (process.env.NO_PROXY || process.env.no_proxy || "").split(",").map((s) => s.trim()).filter(Boolean).join(",");
  return { server, ...(bypass ? { bypass } : {}) };
}

export async function launchBrowser(): Promise<Browser> {
  return chromium.launch({ headless: process.env.HEADFUL !== "1", proxy: proxyFromEnv() });
}

/**
 * tsx/esbuild compiles nested functions with a `__name(fn, "name")` helper. Functions we pass
 * to page.evaluate() are serialised into the page, where that helper does not exist.
 * This no-op shim makes them run unchanged.
 */
export const NAME_SHIM = "globalThis.__name = globalThis.__name || ((f) => f);";

export async function newContext(browser: Browser, viewport: Viewport, videoDir?: string): Promise<BrowserContext> {
  const vp = VIEWPORTS[viewport];
  const context = await browser.newContext({
    viewport: { width: vp.width, height: vp.height },
    isMobile: vp.isMobile,
    hasTouch: vp.isMobile,
    deviceScaleFactor: vp.isMobile ? 2 : 1,
    userAgent: vp.isMobile ? MOBILE_UA : undefined,
    ignoreHTTPSErrors: false,
    ...(videoDir
      ? { recordVideo: { dir: videoDir, size: vp.isMobile ? { width: vp.width, height: vp.height } : { width: 1280, height: 800 } } }
      : {}),
  });
  await context.addInitScript({ content: NAME_SHIM });
  return context;
}

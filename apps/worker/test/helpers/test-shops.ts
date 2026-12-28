/**
 * Test shops for Oluso's own tests. Nothing here is a real site.
 *
 * The worker opens sites through HTTPS_PROXY when it is set (src/browser.ts). The tests point
 * it at this small proxy, which answers for made-up hosts under ".example" (a name reserved
 * for examples, so it can never be a real shop). Every page is built in memory.
 *
 * A request for any other host is refused, so a test can't reach the internet by mistake.
 */
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";

export interface Reply { status?: number; type?: string; body: string }
export type Handler = (req: { method: string; path: string; body: string; host: string }) => Reply | Promise<Reply>;

const page = (title: string, body: string, extraHead = "") =>
  `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title>
<style>body{font:16px system-ui;margin:0;padding:16px}button,input{font:inherit;padding:10px;margin:6px 0;display:block;width:100%;box-sizing:border-box}</style>${extraHead}</head>
<body>${body}</body></html>`;

/** A healthy shop: three pages, every link works, fits a phone, no errors. */
export const healthyShop: Handler = ({ path }) => {
  const nav = `<nav><a href="/">Home</a> · <a href="/shop">Shop</a> · <a href="/about">About</a> · <a href="/contact.pdf">Price list</a></nav>`;
  if (path === "/") return { body: page("Kemi test shop", `${nav}<h1>Welcome</h1><p>Small-batch skincare.</p><img src="/logo.png" alt="" width="40" height="40">`) };
  if (path === "/shop") return { body: page("Shop", `${nav}<h1>Shop</h1><ul><li><a href="/shop/oil">Body oil</a></li></ul>`) };
  if (path === "/shop/oil") return { body: page("Body oil", `${nav}<h1>Body oil</h1><p>₦18,500</p>`) };
  if (path === "/about") return { body: page("About", `${nav}<h1>About us</h1><p>Made in Lagos.</p>`) };
  if (path === "/logo.png") return { type: "image/png", body: "" };
  if (path === "/contact.pdf") return { type: "application/pdf", body: "%PDF-1.4" };
  return { status: 404, body: page("Not found", "<h1>Not found</h1>") };
};

/**
 * A shop with exactly three problems, one of each kind the scan promises to find:
 * a link to a missing page, a page wider than a phone, and a JavaScript error.
 */
export const brokenShop: Handler = ({ path }) => {
  const nav = `<nav><a href="/">Home</a> · <a href="/delivery">Delivery</a> · <a href="/gift-cards">Gift cards</a> · <a href="/checkout">Checkout</a></nav>`;
  if (path === "/") return { body: page("Broken test shop", `${nav}<h1>Welcome</h1>`) };
  if (path === "/delivery") return { body: page("Delivery", `${nav}<h1>Delivery rates</h1><table id="rates" style="width:900px"><tr><td>Lagos</td><td>₦2,000</td></tr></table>`) };
  if (path === "/checkout") return { body: page("Checkout", `${nav}<h1>Checkout</h1><script>window.PaystackPop.setup({ key: "pk_test_x" });</script>`) };
  return { status: 404, body: page("Not found", "<h1>Not found</h1>") };
};

/** The same broken shared script on every page: one problem, not one per page. */
export const sameErrorEverywhereShop: Handler = ({ path }) => {
  const nav = `<nav><a href="/">Home</a> · <a href="/a">A</a> · <a href="/b">B</a></nav>`;
  const script = `<script>undefinedHelper();</script>`;
  if (["/", "/a", "/b"].includes(path)) return { body: page(`Page ${path}`, `${nav}<h1>${path}</h1>${script}`) };
  return { status: 404, body: page("Not found", "<h1>Not found</h1>") };
};

/**
 * A checkout like a Paystack shop's. `mode` decides how "Pay now" behaves:
 * - "working": opens a payment window that says "Paystack"
 * - "broken":  throws a TypeError (the Paystack script didn't load) and calls a failing API
 * - "flaky":   broken on the first visit to /checkout, working after that
 */
export function checkoutShop(mode: "working" | "broken" | "flaky") {
  let checkoutVisits = 0;
  const handler: Handler = ({ path, method }) => {
    if (path === "/") {
      return { body: page("Kemi checkout test", `<h1>Shop</h1><p>Everyday Body Oil, ₦18,500</p><button onclick="location.href='/checkout'">Add to bag</button>`) };
    }
    if (path === "/checkout") {
      checkoutVisits++;
      const works = mode === "working" || (mode === "flaky" && checkoutVisits > 1);
      const pay = works
        ? `function payNow(){ var d=document.createElement('div'); d.setAttribute('role','dialog'); d.textContent='Paystack: pay ₦20,500'; document.body.appendChild(d); }`
        : `function payNow(){ fetch('/api/checkout',{method:'POST'}); window.PaystackPop.setup({ key: 'pk_test_x' }); }`;
      return {
        body: page("Checkout", `<h1>Checkout</h1>
<label for="email">Email</label><input id="email" name="email" type="email">
<label for="card">Card number</label><input id="card" name="cardNumber" autocomplete="cc-number">
<label for="pw">Password</label><input id="pw" name="password" type="password">
<button id="pay" onclick="payNow()">Pay now</button><script>${pay}</script>`),
      };
    }
    if (path === "/api/checkout" && method === "POST") return { status: 500, type: "application/json", body: `{"error":"Payment provider initialization failed"}` };
    return { status: 404, body: page("Not found", "<h1>Not found</h1>") };
  };
  return handler;
}

/** Steps a shop owner would write for the checkout shop (plain English, as in the builder). */
export const CHECKOUT_STEPS = [
  "Click “Add to bag”",
  "Type “ada@example.com” into the email field",
  "Type “4084 0840 8408 4081” into the card number field",
  "Click “Pay now”",
  "Check that “Paystack” is visible",
];

export interface ShopServer {
  /** http://127.0.0.1:port, to use as HTTPS_PROXY */
  proxy: string;
  /** Requests seen, in order: "GET http://host/path" */
  log: string[];
  close(): Promise<void>;
}

/** Start the proxy. `shops` maps a host (e.g. "healthy.example") to its handler. */
export async function startShops(shops: Record<string, Handler>): Promise<ShopServer> {
  const log: string[] = [];
  const server: Server = createServer(async (req: IncomingMessage, res) => {
    let body = "";
    for await (const c of req) body += c;
    let url: URL;
    try { url = new URL(req.url ?? "", `http://${req.headers.host}`); } catch { res.writeHead(400).end(); return; }
    log.push(`${req.method} ${url.origin}${url.pathname}`);
    const shop = shops[url.hostname];
    if (!shop) { res.writeHead(502, { "content-type": "text/plain" }).end(`test proxy: no test shop called ${url.hostname}`); return; }
    const r = await shop({ method: req.method ?? "GET", path: url.pathname, body, host: url.hostname });
    res.writeHead(r.status ?? 200, { "content-type": r.type ?? "text/html; charset=utf-8", "cache-control": "no-store" });
    res.end(req.method === "HEAD" ? undefined : r.body);
  });
  // HTTPS (CONNECT) would go to a real host: refuse it.
  server.on("connect", (_req, socket) => { socket.end("HTTP/1.1 403 Forbidden\r\n\r\n"); });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address() as AddressInfo;
  return { proxy: `http://127.0.0.1:${port}`, log, close: () => new Promise((r) => { server.closeAllConnections(); server.close(() => r()); }) };
}

/** Route the worker's browser through the test proxy for the rest of this test file. */
export function useProxy(proxy: string) {
  for (const k of ["HTTPS_PROXY", "https_proxy", "HTTP_PROXY", "http_proxy"]) process.env[k] = proxy;
  process.env.NO_PROXY = "";
  process.env.no_proxy = "";
}

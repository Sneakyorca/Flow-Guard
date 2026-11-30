"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { supabaseConfigured } from "@/lib/supabase/env";
import { DEMO_REPLAY_ID, sampleScan } from "@/lib/demo-data";
import { Button, Icon } from "./ui";
import { ReplayPlayer } from "./replay-player";
import { Wordmark } from "./brand-mark";
import { ThemeSwitch } from "./theme";

/**
 * The free-scan form. With Supabase connected it posts to /api/scans, which queues the scan
 * on GitHub Actions and opens /scan/<token>. In demo mode nothing is sent; it points at the
 * example report instead. `id` keeps labels unique when the form appears twice on a page.
 */
export function ScanForm({ id = "scan", variant = "accent", onDemoDone }: { id?: string; variant?: "accent" | "primary"; onDemoDone?: () => void }) {
  const router = useRouter();
  const [scanUrl, setScanUrl] = useState("");
  const [state, setState] = useState<"idle" | "running" | "done">("idle");
  const [message, setMessage] = useState("");

  async function start(e: React.FormEvent) {
    e.preventDefault();
    setMessage("");
    // People type "myshop.com" or paste "www.myshop.com": add https:// for them.
    const raw = scanUrl.trim();
    const url = /^https?:\/\//i.test(raw) ? raw : `https://${raw.replace(/^\/+/, "")}`;
    try {
      const u = new URL(url);
      if (!u.hostname.includes(".")) throw new Error("no dot");
    } catch {
      setMessage("That doesn’t look like a website address. Try something like myshop.com.");
      return;
    }
    if (url !== scanUrl) setScanUrl(url);
    setState("running");
    if (!supabaseConfigured) {
      window.setTimeout(() => { setState("done"); onDemoDone?.(); }, 1200);
      return;
    }
    const res = await fetch("/api/scans", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url }) }).catch(() => null);
    const body = (await res?.json().catch(() => ({}))) as { token?: string; message?: string; reused?: boolean } | undefined;
    if (res?.ok && body?.token) return router.push(`/scan/${body.token}${body.reused ? "?reused=1" : ""}`);
    setState("idle");
    setMessage(
      body?.message ??
        (res && res.status >= 500
          ? "Our scanner couldn’t start just now. Try again in a minute."
          : "Couldn’t reach Oluso. Check your connection and try again."),
    );
  }
  let host = "";
  try { host = new URL(/^https?:\/\//i.test(scanUrl) ? scanUrl : `https://${scanUrl}`).hostname; } catch {}

  return (
    <>
      <form className="scan-form" onSubmit={start} noValidate>
        <label className="sr-only" htmlFor={`${id}-url`}>Your website address</label>
        <span className="scan-input">
          <Icon name="globe" size={16} />
          <input id={`${id}-url`} className="input" required type="text" inputMode="url" autoComplete="url" autoCapitalize="none" spellCheck={false} value={scanUrl} onChange={(e) => { setScanUrl(e.target.value); if (message) setMessage(""); }} placeholder="yourshop.com" disabled={state === "running"} aria-invalid={message ? true : undefined} aria-describedby={message ? `${id}-msg` : `${id}-small`} />
        </span>
        <Button variant={variant} size="lg" type="submit" disabled={state === "running"}>
          {state === "running" ? <><Icon name="refresh" size={16} className="spin" /> Starting…</> : <>Scan my site <Icon name="arrow" size={16} /></>}
        </Button>
      </form>
      {message && (
        <p id={`${id}-msg`} className="form-alert" role="alert">
          <Icon name="alert-circle" size={16} />
          <span>{message}</span>
        </p>
      )}
      <p className="scan-small" id={`${id}-small`} role={state === "done" ? "status" : undefined}>
        {supabaseConfigured
          ? <>Free, no account. We open up to 15 public pages once, on a phone-sized screen. Only scan sites you’re happy for us to visit (<Link className="link" href="/terms">terms</Link>).</>
          : state === "done"
          ? <>Scans aren’t switched on in this copy of Oluso, so nothing was sent to {host || "your site"}. The example report on this page is real output from another site.</>
          : <>Scans aren’t switched on in this copy of Oluso yet. The example report on this page is real output from a test shop.</>}
      </p>
    </>
  );
}

/** Real output of the scanner on a public test shop (lib/demo-data.ts → sampleScan). */
export function ExampleReport({ compact = false }: { compact?: boolean }) {
  return (
    <section className={`panel report ${compact ? "compact" : ""}`} aria-labelledby="report-h" id="example-report">
      <div className="panel-head">
        <div>
          <h2 id="report-h">Example report: <span className="mono">{new URL(sampleScan.url).host}</span></h2>
          <span className="meta num">{sampleScan.pages} pages and {sampleScan.links} links in {sampleScan.seconds} seconds</span>
        </div>
        <div className="report-score"><strong className="num">{sampleScan.score}</strong><span className="muted">/ 100</span></div>
      </div>
      <table>
        <tbody>
          {sampleScan.rows.map(([k, v]) => (
            <tr key={k}>
              <th scope="row">{k}</th>
              <td>{v}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}

/** /scan inside the workspace: the same scan, plus the example report and a sample replay. */
export function Scanner() {
  return (
    <div style={{ maxWidth: 820 }}>
      <div className="page-head">
        <div>
          <h1>Public scans</h1>
          <p>The free one-minute check anyone can run from the homepage: broken links, sideways scrolling on phones, and JavaScript errors. Handy on a prospect’s site before you email them.</p>
        </div>
      </div>
      <section className="panel form-sec" style={{ paddingBottom: 16 }} aria-label="Scan a site">
        <ScanForm id="app-scan" variant="primary" />
      </section>
      <div style={{ marginTop: 24 }}><ExampleReport /></div>
      <h2 className="sec-title" style={{ marginTop: 32 }}>When a monitored flow breaks, you get the recording</h2>
      <p className="muted" style={{ margin: "4px 0 14px", maxWidth: "64ch" }}>
        A scan looks at pages. A flow clicks through checkout like a customer would. <Link className="link" href={`/replay/${DEMO_REPLAY_ID}`}>Open the full sample replay</Link>
      </p>
      <ReplayPlayer videoUrl="/sample/checkout.webm" poster="/sample/step-05.jpg" sample />
    </div>
  );
}

export function LandingFooter() {
  return (
    <footer className="site-foot">
      <div className="site-foot-in">
        <div>
          <Link href="/" aria-label="Oluso home"><Wordmark beta={false} /></Link>
          <p>Checks the pages that make you money (signup, login, checkout) in a real browser every hour. Made in Lagos.</p>
        </div>
        <nav aria-label="Footer">
          <Link className="link" href={`/replay/${DEMO_REPLAY_ID}`}>Sample replay</Link>
          <Link className="link" href="/help">Help</Link>
          <Link className="link" href="/terms">Terms</Link>
          <Link className="link" href="/privacy">Privacy</Link>
          <ThemeSwitch />
        </nav>
      </div>
    </footer>
  );
}

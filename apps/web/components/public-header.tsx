import Link from "next/link";
import { supabaseConfigured } from "@/lib/supabase/env";
import { isSignedIn } from "@/lib/supabase/server";
import { DEMO_REPLAY_ID } from "@/lib/demo-data";
import { Wordmark } from "./brand-mark";

/**
 * Top bar for public pages (landing, scan results, legal, help, shared replays).
 * Signed in → a way back to the dashboard, never "Log in".
 * Signed out → Log in + Start free. Demo mode (no Supabase) → the sample dashboard.
 * `landing` adds links to the page's sections; `extra` is one page-specific link
 * (e.g. "Privacy" on the Terms page).
 */
export async function PublicHeader({ extra, landing = false }: { extra?: { href: string; label: string }; landing?: boolean }) {
  const signedIn = supabaseConfigured && (await isSignedIn());
  return (
    <header className="site-head">
      <a href="#content" className="skip-link">Skip to content</a>
      <div className="site-head-in">
        <Link href="/" aria-label="Oluso home" className="site-logo"><Wordmark beta={false} /></Link>
        {landing && (
          <nav className="site-sections" aria-label="On this page">
            <a href="#how">How it works</a>
            <a href="#replay">Sample replay</a>
            <a href="#pricing">Pricing</a>
            <a href="#faq">Questions</a>
          </nav>
        )}
        <nav className="site-actions" aria-label="Account">
          {extra && <Link className="btn ghost hide-sm" href={extra.href}>{extra.label}</Link>}
          {!supabaseConfigured ? (
            <>
              {!extra && !landing && <Link className="btn ghost hide-sm" href={`/replay/${DEMO_REPLAY_ID}`}>Sample replay</Link>}
              <Link className="btn" href="/monitors">Dashboard</Link>
            </>
          ) : signedIn ? (
            <Link className="btn" href="/monitors">Your monitors</Link>
          ) : (
            <>
              <Link className="btn ghost" href="/login">Log in</Link>
              <Link className="btn primary" href="/signup">Start free</Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}

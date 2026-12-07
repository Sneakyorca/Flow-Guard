import Link from "next/link";
import type { ReactNode } from "react";
import { Wordmark } from "./brand-mark";

/**
 * Frame for 404s and errors outside the workspace: the same header as the public pages,
 * a small drawing of the mark's route stopping short, the message and the way out.
 * No server calls, so it also works from client error boundaries.
 */
export function StatePage({ kicker, title, children, actions, code, broken = true }: { kicker: string; title: string; children: ReactNode; actions: ReactNode; code?: string; broken?: boolean }) {
  return (
    <>
      <header className="site-head">
        <div className="site-head-in">
          <Link href="/" aria-label="Oluso home" className="site-logo"><Wordmark beta={false} /></Link>
        </div>
      </header>
      <main className="state-page" id="content">
        {broken && <BrokenRoute />}
        {/* kicker kept for screen readers only: the heading already says what happened */}
        <p className="sr-only">{kicker}</p>
        <h1>{title}</h1>
        <div className="state-body">{children}</div>
        <div className="state-actions">{actions}</div>
        {code && <p className="state-code">Error code: <code>{code}</code></p>}
      </main>
    </>
  );
}

/** The mark's route, drawn large, with the last leg dashed and the checked point missing. */
export function BrokenRoute() {
  return (
    <svg className="broken-route" width="120" height="64" viewBox="0 0 120 64" aria-hidden="true" focusable="false">
      <path d="M10 54c6-24 15-42 29-42 13 0 17 21 31 25" fill="none" stroke="var(--ink-2)" strokeWidth="3" strokeLinecap="round" />
      <path d="M78 39c10 2 18 0 28-4" fill="none" stroke="var(--line-strong)" strokeWidth="3" strokeLinecap="round" strokeDasharray="1 8" />
      <circle cx="10" cy="54" r="5" fill="var(--ink-2)" />
      <circle cx="39" cy="12" r="4.5" fill="var(--ink-2)" />
      <circle cx="108" cy="34" r="8" fill="none" stroke="var(--accent)" strokeWidth="2.5" strokeDasharray="4 4" />
    </svg>
  );
}

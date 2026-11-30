import Link from "next/link";
import { BrandMark, Wordmark } from "@/components/brand-mark";

// Shown while any public page (landing, replay, scan, legal) loads on the server.
export default function Loading() {
  return (
    <>
      <header className="site-head">
        <div className="site-head-in">
          <Link href="/" aria-label="Oluso home" className="site-logo"><Wordmark beta={false} /></Link>
        </div>
      </header>
      <div className="state-page loading-page" role="status" aria-live="polite">
        <BrandMark size={28} />
        <div className="loading-bar" aria-hidden="true"><i /></div>
        <p className="muted">Loading…</p>
      </div>
    </>
  );
}

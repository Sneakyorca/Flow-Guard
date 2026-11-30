import { BrandMark } from "@/components/brand-mark";

// Shown while any public page (landing, replay, scan, legal) loads on the server.
export default function Loading() {
  return (
    <div className="state-page loading-page" role="status" aria-live="polite">
      <BrandMark size={28} />
      <div className="loading-bar" aria-hidden="true"><i /></div>
      <p className="muted">Loading…</p>
    </div>
  );
}

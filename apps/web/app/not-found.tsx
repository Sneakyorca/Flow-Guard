import type { Metadata } from "next";
import Link from "next/link";
import { StatePage } from "@/components/state-page";

export const metadata: Metadata = { title: "Page not found", robots: { index: false } };

// Any URL that doesn't exist. Replay and scan links have their own, more specific pages.
export default function NotFound() {
  return (
    <StatePage
      kicker="404 · page not found"
      title="There’s no page at this address"
      actions={<><Link className="btn primary" href="/">Go to the home page</Link><Link className="btn" href="/monitors">Your monitors</Link><Link className="btn ghost" href="/help">Help</Link></>}
    >
      <p>It may be mistyped, or the page was moved. Nothing is wrong with your account, and your flows keep running.</p>
    </StatePage>
  );
}

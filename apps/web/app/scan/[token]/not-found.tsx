import Link from "next/link";
import { StatePage } from "@/components/state-page";

export default function ScanNotFound() {
  return (
    <StatePage
      kicker="Scan not found"
      title="This scan report doesn’t exist"
      actions={<Link className="btn accent" href="/">Scan a site free</Link>}
    >
      <p>The link may be mistyped, or the report expired (free scans are kept for 30 days). A new one takes about a minute.</p>
    </StatePage>
  );
}

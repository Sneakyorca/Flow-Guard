import Link from "next/link";
import { StatePage } from "@/components/state-page";

export default function ReplayNotFound() {
  return (
    <StatePage
      kicker="Replay not found"
      title="This replay link doesn’t work"
      actions={<><Link className="btn primary" href="/">Go to the home page</Link><Link className="btn ghost" href="/replay/482">See a sample replay</Link></>}
    >
      <p>It may have been mistyped, its owner made replays private, or the run was deleted when its history expired. Ask whoever sent it for a fresh link.</p>
    </StatePage>
  );
}

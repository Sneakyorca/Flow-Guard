"use client";
import Link from "next/link";
import { useEffect } from "react";
import { StatePage } from "@/components/state-page";

// A page crashed while rendering (public pages, or a workspace page when the (app) one can't help).
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <div role="alert">
      <StatePage
        kicker="Something went wrong"
        title="This page didn’t load"
        code={error.digest}
        actions={<><button className="btn primary" onClick={reset}>Try again</button><Link className="btn ghost" href="/">Go to the home page</Link></>}
      >
        <p>It’s on our side, not yours. Your flows keep running on their schedule. Try again, and if it keeps happening, send us the code below.</p>
      </StatePage>
    </div>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cache } from "react";
import { AppShell } from "@/components/shell";
import { PublicHeader } from "@/components/public-header";
import { redactDeep, redactSecrets } from "@flowguard/shared";
import { ToastProvider } from "@/components/toast";
import { Icon } from "@/components/ui";
import { LandingFooter } from "@/components/scanner";
import { getLiveData } from "@/lib/live";
import { getReplay } from "@/lib/replay";
import { getSupabaseServer } from "@/lib/supabase/server";
import { ReplayView } from "./replay-view";

const replay = cache(getReplay);

export async function generateMetadata({ params }: { params: Promise<{ runId: string }> }): Promise<Metadata> {
  const { runId } = await params;
  const data = await replay(runId);
  if (!data) return { title: "Replay not found", robots: { index: false } };
  const verb = data.status === "FAILED" ? "failed" : "passed";
  const title = `${data.flowName} ${verb} on ${data.domain}`;
  const description = redactSecrets(data.status === "FAILED" ? `${data.summaryTitle}. Watch the recording, the failing step and the errors.` : data.summaryBody);
  return {
    title,
    description,
    robots: { index: false, follow: false },
    openGraph: { title, description, type: "article" },
    twitter: { card: "summary_large_image", title, description },
  };
}

/** The flow id when the signed-in user owns this run (RLS hides other people's runs). */
async function ownedFlowId(token: string): Promise<string | null> {
  const supabase = await getSupabaseServer();
  if (!supabase) return null;
  const { data } = await supabase.from("flow_runs").select("flow_id").eq("public_share_token", token).maybeSingle();
  return (data?.flow_id as string | undefined) ?? null;
}

// `runId` is the run's public share token (or "482" for the sample incident).
// Owner → full workspace shell. Anyone else with the link → a minimal public page.
// Demo mode (no Supabase) → the sample workspace shell, so the walkthrough stays in one place.
export default async function ReplayPage({ params }: { params: Promise<{ runId: string }> }) {
  const { runId } = await params;
  const data = await replay(runId);
  if (!data) notFound();

  const live = await getLiveData();
  const configured = (await getSupabaseServer()) !== null;
  if (!configured) {
    return <AppShell live={null}><ReplayView data={data} shareId={runId} mode="demo" /></AppShell>;
  }
  const flowId = live && data.source === "live" ? await ownedFlowId(runId) : null;
  if (live && flowId) {
    return <AppShell live={live}><ReplayView data={data} shareId={runId} mode="owner" flowId={flowId} /></AppShell>;
  }

  return (
    <ToastProvider>
      <PublicHeader />
      <main className="public-replay" id="content">
        <p className="public-note">
          <Icon name="info" size={15} />
          <span>{data.source === "demo" ? "A sample failure on a test shop, so you can see what an Oluso replay looks like." : "Someone shared this Oluso run with you. You can see this one run and nothing else from their account. Passwords, card numbers and tokens are masked."}</span>
        </p>
        {/* Anyone with the link sees this: mask passwords, card numbers and tokens. The owner's view above is unmasked. */}
        <ReplayView data={redactDeep(data)} shareId={runId} mode="public" />
        <section className="cta-band" aria-labelledby="cta-h">
          <div>
            <h2 id="cta-h">Get a replay like this when your own site breaks</h2>
            <p>Oluso clicks through your signup, login or checkout in a real browser every hour. Free while in beta, no card.</p>
          </div>
          <Link className="btn accent lg" href={live ? "/flows/new" : "/signup"}>Monitor your own site free</Link>
        </section>
      </main>
      <LandingFooter />
    </ToastProvider>
  );
}

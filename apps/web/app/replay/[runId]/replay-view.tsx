"use client";
import Link from "next/link";
import { Fragment, useRef, useState } from "react";
import type { ReplayData } from "@/lib/demo-data";
import { Button, Icon, StatusLabel } from "@/components/ui";
import { useToast } from "@/components/toast";
import { ReplayPlayer } from "@/components/replay-player";
import { StepTimeline } from "@/components/step-timeline";
import { useRunTracker } from "@/components/run-tracker";

const TABS = [
  ["console", "Console"],
  ["network", "Network"],
  ["dom", "Page HTML"],
] as const;
type Tab = (typeof TABS)[number][0];

/**
 * owner: signed-in owner of the run (inside the app shell, real "Run again").
 * public: anyone else with the link (minimal frame, no workspace actions).
 * demo: the sample incident.
 */
export function ReplayView({ data, shareId, mode, flowId }: { data: ReplayData; shareId: string; mode: "owner" | "public" | "demo"; flowId?: string }) {
  const notify = useToast();
  const tracker = useRunTracker();
  const [tab, setTab] = useState<Tab>("console");
  const [rerunning, setRerunning] = useState(false);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const passed = data.steps.filter((s) => s.status === "passed").length;
  const failed = data.status === "FAILED";
  const failIdx = data.failedStep ?? data.steps.findIndex((s) => s.status === "failed");
  const failStep = failIdx !== null && failIdx >= 0 ? data.steps[failIdx] : undefined;
  const counts: Record<Tab, number> = { console: data.consoleErrors.length, network: data.networkErrors.length, dom: 0 };

  const copy = async () => {
    const link = `${window.location.origin}/replay/${shareId}`;
    try {
      await navigator.clipboard.writeText(link);
      notify(data.source === "demo" ? "Link copied. It opens this sample replay." : "Link copied. Anyone with it can watch this run, nothing else.");
    } catch {
      notify(`Couldn’t reach the clipboard. The link is ${link}`);
    }
  };
  const rerun = () => {
    if (mode === "owner" && flowId) {
      void tracker.start(flowId, data.flowName);
      return;
    }
    setRerunning(true);
    window.setTimeout(() => { setRerunning(false); notify("Sample re-run finished. In demo mode no site is visited."); }, 1400);
  };
  const onTabKey = (e: React.KeyboardEvent) => {
    const i = TABS.findIndex(([id]) => id === tab);
    const next = e.key === "ArrowRight" ? (i + 1) % TABS.length : e.key === "ArrowLeft" ? (i + TABS.length - 1) % TABS.length : e.key === "Home" ? 0 : e.key === "End" ? TABS.length - 1 : -1;
    if (next < 0) return;
    e.preventDefault();
    setTab(TABS[next][0]);
    tabRefs.current[TABS[next][0]]?.focus();
  };
  const busy = rerunning || (mode === "owner" && !!flowId && tracker.running(flowId));

  return (
    <>
      <div className="page-head replay-head">
        <div>
          {mode === "owner" && flowId && <Link className="back" href={`/flows/${flowId}`}><Icon name="back" size={14} /> {data.flowName}</Link>}
          {mode === "demo" && <Link className="back" href="/monitors"><Icon name="back" size={14} /> Monitors</Link>}
          <h1>{data.flowName}</h1>
          <div className="facts">
            <StatusLabel status={failed ? "failed" : "passing"} text={failed ? "Failed" : "Passed"} />
            <span className="mono">{data.domain}</span>
            <span>{data.detectedAt}</span>
            <span className="mono faint">{data.runLabel.toLowerCase()}</span>
          </div>
        </div>
        <div className="head-actions">
          {mode !== "public" && (
            <Button onClick={rerun} disabled={busy}><Icon name="refresh" size={14} className={busy ? "spin" : undefined} />{busy ? "Running…" : "Run again"}</Button>
          )}
          <Button variant="primary" onClick={copy}><Icon name="link" size={14} /> Copy share link</Button>
        </div>
      </div>

      {failed ? (
        <section className="story" aria-labelledby="story-h">
          <div className="story-what">
            <span className="story-label"><Icon name="x-circle" size={15} /> What broke</span>
            <h2 id="story-h">{data.summaryTitle}</h2>
            <p>{data.summaryBody}</p>
          </div>
          <div className="story-where">
            <span className="story-label"><Icon name="cursor" size={15} /> Where</span>
            {failStep ? (
              <>
                <p className="story-step"><span className="num">Step {failIdx! + 1} of {data.steps.length}</span>{failStep.instruction}</p>
                <p className="story-meta"><span className="mono">{data.domain}</span> · {data.viewport === "mobile" ? "phone" : "desktop"} · {passed} step{passed === 1 ? "" : "s"} passed before it</p>
              </>
            ) : (
              <p className="story-step">Before the first step: the start page <span className="mono">{data.startUrl}</span> didn’t load.</p>
            )}
          </div>
          <div className="story-check">
            <span className="story-label"><Icon name="search" size={15} /> What to check</span>
            <p>{data.suggestion || "Watch the recording, then look at the console and network tabs below."}</p>
            {data.evidence.length > 0 && <ul>{data.evidence.map((e) => <li key={e}>{e}</li>)}</ul>}
          </div>
        </section>
      ) : (
        <section className="story ok" aria-labelledby="story-h">
          <div className="story-what">
            <span className="story-label"><Icon name="check-circle" size={15} /> Result</span>
            <h2 id="story-h">{data.summaryTitle}</h2>
            <p>{data.summaryBody}</p>
          </div>
        </section>
      )}

      <div className="replay-grid">
        <div className="rg-video">
          {data.videoUrl ? (
            <ReplayPlayer videoUrl={data.videoUrl} poster={failStep?.screenshot ?? undefined} label={data.viewport === "mobile" ? "390 × 844 · phone" : "1440 × 900 · desktop"} sample={data.source === "demo"} />
          ) : (
            // A real run without a stored video: say so rather than showing a sample.
            <section className="panel player" aria-label="Recording">
              <div className="player-bar"><span>Recording</span></div>
              <p className="player-empty">
                No video for this run. Recordings are kept for 7 days (30 for failures), or the upload didn’t finish. The steps and logs here are from the real run.
              </p>
            </section>
          )}
        </div>

        <section className="panel rg-steps" aria-labelledby="steps-h">
          <div className="panel-head"><h2 id="steps-h">Steps</h2><span className="meta num">{passed} of {data.steps.length} passed</span></div>
          <StepTimeline steps={data.steps} />
        </section>

        <section className="panel rg-diag" aria-labelledby="diag-h">
          <div className="panel-head"><h2 id="diag-h">For whoever fixes it</h2><span className="meta">errors seen during the run</span></div>
          <div className="tabs" role="tablist" aria-label="Diagnostics" onKeyDown={onTabKey}>
            {TABS.map(([id, title]) => (
              <button role="tab" key={id} id={`tab-${id}`} ref={(el) => { tabRefs.current[id] = el; }} aria-controls="tabpanel" aria-selected={tab === id} tabIndex={tab === id ? 0 : -1} onClick={() => setTab(id)}>
                {title}{counts[id] > 0 && <span className="n">{counts[id]}</span>}
              </button>
            ))}
          </div>
          <div className="tab-body" role="tabpanel" id="tabpanel" aria-labelledby={`tab-${tab}`} tabIndex={0}>
            {tab === "console" && (
              data.consoleErrors.length === 0 ? <p className="muted">No console errors during this run.</p> :
              data.consoleErrors.map((c, i) => (
                <div className="err-block" key={i}>
                  <header><b>{c.title}</b><span className="mono faint">at {c.at}</span></header>
                  <pre>{c.message}{c.stack ? `\n\n${c.stack}` : ""}</pre>
                </div>
              ))
            )}
            {tab === "network" && (
              data.networkErrors.length === 0 ? <p className="muted">No failed requests (4xx/5xx) during this run.</p> :
              data.networkErrors.map((n, i) => (
                <div className="err-block" key={i}>
                  <header><span className="mono">{n.method} {n.path}</span><b className="num">{n.status ?? "failed"}</b></header>
                  <pre>{n.statusText} · at {n.at}{n.details ? `\n\n${n.details}` : ""}</pre>
                </div>
              ))
            )}
            {tab === "dom" && <div className="err-block"><header><span>Page HTML at the failing step</span></header><pre>{data.domSnapshot}</pre></div>}
          </div>
          <dl className="kv">
            {data.environment.map(([k, v]) => <Fragment key={k}><dt>{k}</dt><dd>{v}</dd></Fragment>)}
          </dl>
        </section>
      </div>
    </>
  );
}

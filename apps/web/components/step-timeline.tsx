"use client";
import { useRef, useState } from "react";
import type { ReplayData } from "@/lib/demo-data";
import { Icon, StepIcon } from "./ui";

type Step = ReplayData["steps"][number];

/**
 * The run as a vertical timeline: number, result, the step as written, how long it took,
 * and the screenshot taken right after it. The failing step is marked and carries its error.
 * Screenshots open full size in a <dialog> (Esc or the close button returns focus).
 */
export function StepTimeline({ steps, compact = false }: { steps: Step[]; compact?: boolean }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState<number | null>(null);
  const failedAt = steps.findIndex((s) => s.status === "failed");
  const show = (i: number) => { setOpen(i); dialog.current?.showModal(); };
  const shot = open === null ? null : steps[open];

  return (
    <>
      <ol className={`timeline ${compact ? "compact" : ""}`}>
        {steps.map((s, i) => (
          <li key={i} className={`tl-${s.status}`} aria-current={i === failedAt ? "step" : undefined}>
            <span className="tl-marker"><StepIcon status={s.status} /></span>
            <div className="tl-body">
              <div className="tl-line">
                <span className="tl-n num">Step {i + 1}</span>
                <span className="tl-dur num">{s.status === "skipped" ? "skipped" : s.duration}</span>
              </div>
              <p className="tl-text">{s.instruction}</p>
              {s.error && <p className="tl-err">{s.error}</p>}
              {s.status === "skipped" && failedAt >= 0 && <p className="tl-skip">Not run, because step {failedAt + 1} failed.</p>}
            </div>
            {s.screenshot ? (
              <button type="button" className="tl-shot" onClick={() => show(i)} aria-label={`Enlarge the screenshot after step ${i + 1}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={s.screenshot} alt="" loading="lazy" width={78} height={78} />
              </button>
            ) : (
              <span className="tl-shot empty" aria-hidden="true" />
            )}
          </li>
        ))}
      </ol>
      <dialog ref={dialog} className="shot-dialog" aria-labelledby="shot-h" onClose={() => setOpen(null)} onClick={(e) => { if (e.target === dialog.current) dialog.current?.close(); }}>
        {shot && open !== null && (
          <div className="shot-dialog-in">
            <header>
              <div>
                <span className="muted num">Step {open + 1} of {steps.length} · after the step ran</span>
                <h2 id="shot-h">{shot.instruction}</h2>
              </div>
              <button type="button" className="btn ghost sm" onClick={() => dialog.current?.close()} aria-label="Close"><Icon name="x" size={16} /></button>
            </header>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={shot.screenshot!} alt={`The page right after step ${open + 1}: ${shot.instruction}`} />
            <footer>
              <button type="button" className="btn sm" disabled={!steps.slice(0, open).some((s) => s.screenshot)} onClick={() => { const p = steps.slice(0, open).map((s, n) => (s.screenshot ? n : -1)).filter((n) => n >= 0).pop(); if (p !== undefined) setOpen(p); }}><Icon name="back" size={14} /> Previous</button>
              <button type="button" className="btn sm" disabled={!steps.slice(open + 1).some((s) => s.screenshot)} onClick={() => { const n = steps.findIndex((s, k) => k > open && s.screenshot); if (n >= 0) setOpen(n); }}>Next <Icon name="arrow" size={14} /></button>
            </footer>
          </div>
        )}
      </dialog>
    </>
  );
}

"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { FLOW_TEMPLATES, STEP_STARTERS, stepHint } from "@flowguard/shared";
import { SCHEDULES } from "@/lib/flow-detail";
import { getSupabaseBrowser } from "@/lib/supabase/client";
import { Button, Icon } from "@/components/ui";
import { useToast } from "@/components/toast";
import { addFlow, updateFlow } from "@/components/flows-store";
import { useLive } from "@/components/live-data";
import { useRunTracker } from "@/components/run-tracker";

/** Same limit as the database (migration 0006). */
const MAX_STEPS = 25;

/** Existing flow being edited; absent for a new flow. */
export interface BuilderInitial {
  id: string;
  name: string;
  url: string;
  viewport: "desktop" | "mobile";
  scheduleCron: string | null;
  steps: string[];
  source: "live" | "demo";
}

export function Builder({ initial, template }: { initial?: BuilderInitial; template?: string }) {
  const router = useRouter();
  const notify = useToast();
  const live = useLive();
  const tracker = useRunTracker();
  const editing = Boolean(initial);
  const start = FLOW_TEMPLATES.find((t) => t.id === template);
  const [flowName, setFlowName] = useState(initial?.name ?? start?.name ?? "");
  const [url, setUrl] = useState(initial?.url ?? "");
  const [device, setDevice] = useState(initial?.viewport === "desktop" ? "Desktop" : initial ? "Mobile" : start?.id === "signup" || start?.id === "login" ? "Desktop" : "Mobile");
  const [schedule, setSchedule] = useState(SCHEDULES.find(([, c]) => c === initial?.scheduleCron)?.[0] ?? SCHEDULES[0][0]);
  const [steps, setSteps] = useState<string[]>(initial?.steps.length ? initial.steps : start?.steps ?? [""]);
  const [picked, setPicked] = useState(start?.id ?? "");
  const [tested, setTested] = useState(false);
  const [saving, setSaving] = useState(false);
  const refs = useRef<Array<HTMLTextAreaElement | null>>([]);
  const back = initial ? `/flows/${initial.id}` : "/monitors";
  const full = steps.length >= MAX_STEPS;

  const edit = (fn: (s: string[]) => string[]) => { setSteps(fn); setTested(false); };
  const focusStep = (i: number, caret?: number) => window.setTimeout(() => {
    const el = refs.current[i];
    if (!el) return;
    el.focus();
    if (caret !== undefined) el.setSelectionRange(caret, caret);
  }, 0);
  const move = (i: number, d: -1 | 1) => {
    edit((ss) => { const n = [...ss]; [n[i], n[i + d]] = [n[i + d], n[i]]; return n; });
    focusStep(i + d);
  };
  /** Add a starter like Click “” and put the cursor between the quotes. */
  const addStarter = (text: string) => {
    if (full) return;
    const caret = text.indexOf("”") >= 0 ? text.indexOf("”") : text.length;
    const emptyAt = steps.findIndex((s) => !s.trim());
    if (emptyAt >= 0) { edit((ss) => ss.map((v, n) => (n === emptyAt ? text : v))); focusStep(emptyAt, caret); return; }
    edit((ss) => [...ss, text]);
    focusStep(steps.length, caret);
  };
  const applyTemplate = (id: string) => {
    const t = FLOW_TEMPLATES.find((x) => x.id === id)!;
    const dirty = steps.some((s) => s.trim()) && picked !== id;
    if (dirty && !window.confirm(`Replace your ${steps.length} step${steps.length === 1 ? "" : "s"} with the “${t.label}” template?`)) return;
    setPicked(id);
    edit(() => [...t.steps]);
    if (!flowName.trim() || FLOW_TEMPLATES.some((x) => x.name === flowName)) setFlowName(t.name);
  };

  /** Save (insert or update). Returns the flow id, or null on failure. */
  async function save(): Promise<string | null> {
    const domain = new URL(url).hostname;
    const supabase = getSupabaseBrowser();
    const row = {
      name: flowName.trim(),
      start_url: url,
      viewport: device === "Mobile" ? "mobile" : "desktop",
      schedule_cron: SCHEDULES.find(([l]) => l === schedule)?.[1] ?? "0 * * * *",
      steps_json: steps.filter((s) => s.trim()).map((instruction) => ({ instruction: instruction.trim() })),
    };
    if (supabase && live) {
      // Live mode: RLS makes sure the flow belongs to the signed-in user's workspace.
      setSaving(true);
      if (initial) {
        const { error } = await supabase.from("flows").update(row).eq("id", initial.id);
        setSaving(false);
        if (error) { notify(`Couldn’t save the flow: ${error.message}`, "bad"); return null; }
        return initial.id;
      }
      const { data: ws } = await supabase.from("workspaces").select("id").limit(1).maybeSingle();
      if (!ws) { setSaving(false); notify("Couldn’t find your workspace. Log out and back in, then try again.", "bad"); return null; }
      const { data, error } = await supabase.from("flows").insert({ ...row, workspace_id: ws.id }).select("id").single();
      setSaving(false);
      if (error) { notify(`Couldn’t save the flow: ${error.message}`, "bad"); return null; }
      return data.id as string;
    }
    if (initial) {
      updateFlow(initial.id, { name: row.name, domain, schedule, detail: `${row.steps_json.length} steps` });
      return initial.id;
    }
    const id = `f-${Date.now()}`;
    addFlow({ id, name: row.name, domain, status: "pending", time: "not run yet", detail: "Waiting for its first run.", duration: 0, schedule, lastRunLabel: "Not run yet" });
    return id;
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    const id = await save();
    if (!id) return;
    notify(live
      ? editing ? "Saved. The next run uses the new steps." : "Saved. It runs at the next scheduled check, or press Run now."
      : editing ? "Saved in this sample workspace." : "Added to this sample workspace. Connect Supabase to schedule real runs.");
    router.push(live || editing ? `/flows/${id}` : "/monitors");
    router.refresh();
  }

  /** Live: save, start a real run on GitHub Actions, and go to the flow page to watch it. */
  async function saveAndRun() {
    const form = document.getElementById("builder-form") as HTMLFormElement | null;
    if (form && !form.reportValidity()) return;
    const id = await save();
    if (!id) return;
    await tracker.start(id, flowName.trim());
    router.push(`/flows/${id}`);
    router.refresh();
  }

  const unclear = steps.filter((s) => s.trim() && !stepHint(s).ok).length;

  return (
    <>
      <div className="page-head">
        <div>
          <Link className="back" href={back}><Icon name="back" size={14} /> {initial ? initial.name : "Monitors"}</Link>
          <h1>{editing ? "Edit flow" : "New flow"}</h1>
          <p>Write the journey the way you’d explain it to a new teammate, one action per step. Each run, Oluso opens the page and works out which button or field you mean.</p>
        </div>
      </div>

      {!editing && (
        <section className="templates" aria-labelledby="tpl-h">
          <h2 id="tpl-h">Start from a template <span className="muted">or write your own below</span></h2>
          <div className="tpl-row">
            {FLOW_TEMPLATES.map((t) => (
              <button type="button" key={t.id} className="tpl" aria-pressed={picked === t.id} onClick={() => applyTemplate(t.id)}>
                <b>{t.label}</b>
                <small>{t.steps.length} steps · {t.hint}</small>
              </button>
            ))}
          </div>
        </section>
      )}

      <form id="builder-form" onSubmit={onSubmit} className="builder">
        <section className="panel" aria-labelledby="cfg">
          <div className="panel-head"><h2 id="cfg"><span className="sec-n" aria-hidden="true">1</span>Where and when</h2></div>
          <div className="form-sec">
            <label className="field">Name<span className="hint">What you’ll see in alerts, e.g. “Guest checkout”.</span><input required value={flowName} onChange={(e) => setFlowName(e.target.value)} placeholder="Guest checkout" maxLength={120} /></label>
            <label className="field">Start page<span className="hint">The first address the browser opens. Public sites only.</span><input required type="url" className="mono" value={url} onChange={(e) => setUrl(e.target.value)} onBlur={() => { const v = url.trim(); if (v && !/^https?:\/\//i.test(v)) setUrl(`https://${v}`); }} placeholder="https://yourshop.com/" /></label>
            <div className="field" role="group" aria-labelledby="screen-l">
              <span id="screen-l">Screen size</span>
              <div className="choice">
                {[["Mobile", "mobile", "390 × 844, most shoppers"], ["Desktop", "monitor", "1440 × 900"]].map(([d, icon, sub]) => (
                  <button type="button" key={d} aria-pressed={device === d} onClick={() => setDevice(d)}>
                    <Icon name={icon} size={18} /><span><b>{d}</b><small>{sub}</small></span>
                  </button>
                ))}
              </div>
            </div>
            <label className="field">How often
              <select value={schedule} onChange={(e) => setSchedule(e.target.value)}>
                {SCHEDULES.map(([label]) => <option key={label}>{label}</option>)}
              </select>
            </label>
            <div className="field-note">
              <Icon name="bell" size={15} />
              <p>A failed run is tried again before anyone is alerted, so one network blip won’t wake you. Who gets told is set once for the workspace in <Link className="link" href="/alerts">Alerts</Link>.</p>
            </div>
          </div>
        </section>

        <section className="panel" aria-labelledby="steps-h">
          <div className="panel-head">
            <h2 id="steps-h"><span className="sec-n" aria-hidden="true">2</span>Steps</h2>
            <span className={`meta num ${full ? "t-warn" : ""}`}>{steps.length} of {MAX_STEPS}</span>
          </div>
          <div className="form-sec" style={{ paddingTop: 4 }}>
            <ol className="steps">
              {steps.map((s, i) => {
                const h = stepHint(s);
                return (
                  <li key={i}>
                    <span className="step-n num" aria-hidden="true">{i + 1}</span>
                    <div className="step-main">
                      <textarea ref={(el) => { refs.current[i] = el; }} required rows={1} aria-label={`Step ${i + 1}`} aria-describedby={`hint-${i}`} value={s} placeholder={i === 0 ? "Click “Add to cart”" : "Next action, e.g. Check that “Order confirmed” is visible"} onChange={(e) => edit((ss) => ss.map((v, n) => (n === i ? e.target.value : v)))} maxLength={500} />
                      <p id={`hint-${i}`} className={`step-hint ${h.ok ? "" : "warn"} ${h.kind === "empty" ? "empty" : ""}`}>
                        {h.kind !== "empty" && <Icon name={h.ok ? "check" : "alert-circle"} size={13} />}
                        {h.text}
                      </p>
                    </div>
                    <div className="step-tools">
                      <button type="button" aria-label={`Move step ${i + 1} up`} disabled={i === 0} onClick={() => move(i, -1)}><Icon name="up" size={14} /></button>
                      <button type="button" aria-label={`Move step ${i + 1} down`} disabled={i === steps.length - 1} onClick={() => move(i, 1)}><Icon name="down" size={14} /></button>
                      <button type="button" className="rm" aria-label={`Remove step ${i + 1}`} disabled={steps.length === 1} onClick={() => edit((ss) => ss.filter((_, n) => n !== i))}><Icon name="x" size={14} /></button>
                    </div>
                  </li>
                );
              })}
            </ol>
            <div className="starters" role="group" aria-label="Add a step">
              <span className="muted">Add a step:</span>
              {STEP_STARTERS.map((st) => (
                <button type="button" key={st.label} className="starter" disabled={full} onClick={() => addStarter(st.text)}><Icon name="plus" size={13} />{st.label}</button>
              ))}
              <button type="button" className="starter ghost" disabled={full} onClick={() => { edit((ss) => [...ss, ""]); focusStep(steps.length); }}>Blank</button>
            </div>
            {full && <p className="muted" style={{ fontSize: 12.5, marginTop: 8 }}>That’s the limit of {MAX_STEPS} steps. Split a long journey into two flows.</p>}
            <details className="guide">
              <summary>Phrasing that works, and test data</summary>
              <ul>
                <li><code>Click “Sign up”</code> uses the words on the button or link.</li>
                <li><code>Type “ada@example.com” into the email field</code>; add <code>and press Enter</code> to submit.</li>
                <li><code>Go to /pricing</code> or a full address.</li>
                <li><code>Check that “Order confirmed” is visible</code> or <code>Check the URL contains /thank-you</code>. End with a check, so an error page still fails.</li>
                <li>Fresh values every run: <code>{"{{random_email}}"}</code>, <code>{"{{random_name}}"}</code>, <code>{"{{random_number}}"}</code>, <code>{"{{timestamp}}"}</code>.</li>
                <li>Use a test account and stop before paying. Never put a real card number or your own password in a step.</li>
              </ul>
            </details>
          </div>
          <div className="actions">
            {unclear > 0 && <span className="msg warn" role="status"><Icon name="alert-circle" size={14} /> {unclear} step{unclear === 1 ? "" : "s"} may not be understood</span>}
            {live ? (
              <>
                {unclear === 0 && <span className="msg muted">Runs in a real browser on GitHub Actions, about 2–3 minutes.</span>}
                <Button onClick={saveAndRun} disabled={saving}><Icon name="play" size={14} /> Save and run now</Button>
              </>
            ) : (
              <>
                {tested && unclear === 0 && <span className="msg" role="status"><Icon name="check-circle" size={14} /> Steps look runnable (sample check, no site visited)</span>}
                <Button onClick={() => { setTested(true); notify(`Checked ${steps.length} steps for a ${device.toLowerCase()} browser. Sample mode: no site was visited.`, "info"); }}>
                  <Icon name="play" size={14} /> {tested ? "Check again" : "Check steps"}
                </Button>
              </>
            )}
            <Button variant="primary" type="submit" disabled={saving}>{saving ? "Saving…" : editing ? "Save changes" : "Create flow"}</Button>
          </div>
        </section>
      </form>
    </>
  );
}

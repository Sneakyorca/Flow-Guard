import Link from "next/link";
import type { ReactNode } from "react";
import { OPERATOR } from "@/lib/operator";
import { PublicHeader } from "./public-header";
import { LandingFooter } from "./scanner";

export interface LegalSection { id: string; title: string; body: ReactNode }

/** Placeholder the owner must fill in before launch; highlighted so it can't be missed. */
export function Ph({ children }: { children: ReactNode }) {
  return <mark className="ph">[{children}]</mark>;
}

// Operator details from lib/operator.ts, or a placeholder while they're empty.
export const OperatorName = () => (OPERATOR.name ? <>{OPERATOR.name}</> : <Ph>Your full name (trading as Oluso)</Ph>);
export const OperatorPlace = () => (OPERATOR.place ? <>{OPERATOR.place}</> : <Ph>City, country</Ph>);
export const OperatorEmail = () =>
  OPERATOR.email ? <a className="link" href={`mailto:${OPERATOR.email}`}>{OPERATOR.email}</a> : <Ph>Contact email</Ph>;

/**
 * Reading layout shared by /help, /terms and /privacy: title, intro, a contents list
 * (a sticky side column on wide screens), then the sections.
 */
export function DocPage({ title, meta, intro, sections, numbered = true, extra }: { title: string; meta?: ReactNode; intro: ReactNode; sections: LegalSection[]; numbered?: boolean; extra?: { href: string; label: string } }) {
  return (
    <>
      <PublicHeader extra={extra} />
      <main className="doc legal" id="content">
        <div className="doc-head">
          <h1>{title}</h1>
          {meta && <p className="legal-meta">{meta}</p>}
          <div className="legal-intro">{intro}</div>
        </div>
        <nav className="legal-toc" aria-label="Contents">
          <b>Contents</b>
          <ol>{sections.map((s) => <li key={s.id}><a href={`#${s.id}`}>{s.title}</a></li>)}</ol>
        </nav>
        <div className="doc-body">
          {sections.map((s, i) => (
            <section key={s.id} id={s.id} aria-labelledby={`${s.id}-h`}>
              <h2 id={`${s.id}-h`}>{numbered ? `${i + 1}. ` : ""}{s.title}</h2>
              {s.body}
            </section>
          ))}
          <p className="doc-back"><a className="link" href="#content">Back to top</a> · <Link className="link" href="/help">Help</Link> · <Link className="link" href="/terms">Terms</Link> · <Link className="link" href="/privacy">Privacy</Link></p>
        </div>
      </main>
      <LandingFooter />
    </>
  );
}

/** /terms and /privacy. */
export function LegalPage({ title, intro, sections, other }: { title: string; intro: ReactNode; sections: LegalSection[]; other: { href: string; label: string } }) {
  return <DocPage title={title} meta="Effective 25 November 2026 · Last updated 25 November 2026" intro={intro} sections={sections} extra={other} />;
}

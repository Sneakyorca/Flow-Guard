import Link from "next/link";

/**
 * The landing hero's centrepiece: one page of a gateman's logbook, which is what Oluso keeps
 * for a shop's checkout. Every hour an entry; at 10:00 the Pay button stopped working.
 * The entries are written in on load (CSS only; off under reduced motion).
 */
const ENTRIES: Array<{ time: string; ok: boolean; text: string; note?: string }> = [
  { time: "07:00", ok: true, text: "Checkout works. Reached the Paystack window." },
  { time: "08:00", ok: true, text: "Checkout works." },
  { time: "09:00", ok: true, text: "Checkout works." },
  { time: "10:00", ok: false, text: "“Pay now” did nothing.", note: "A JavaScript error stopped the Paystack window opening. Tried again to be sure, then told you at 10:02." },
];

export function Logbook({ replayHref }: { replayHref: string }) {
  return (
    <figure className="logbook" aria-label="An example logbook page: Oluso checks a shop's checkout every hour">
      <figcaption className="logbook-head">
        <b>shopkemi.com</b>
        <span>Guest checkout, today</span>
      </figcaption>
      <ol>
        {ENTRIES.map((e) => (
          <li key={e.time} className={e.ok ? "ok" : "bad"}>
            <time>{e.time}</time>
            <div className="entry">
              {e.ok ? e.text : <b>{e.text}</b>}
              {e.note && <small>{e.note}</small>}
              {!e.ok && <Link className="link" href={replayHref}>Watch what happened</Link>}
            </div>
            <span className="sign" aria-label={e.ok ? "passed" : "failed"}>{e.ok ? "✓" : "✗"}</span>
          </li>
        ))}
      </ol>
    </figure>
  );
}

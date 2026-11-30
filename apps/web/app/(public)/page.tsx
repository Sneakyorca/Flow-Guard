import Link from "next/link";
import { ExampleReport, LandingFooter, ScanForm } from "@/components/scanner";
import { PublicHeader } from "@/components/public-header";
import { ToastProvider } from "@/components/toast";
import { ReplayPlayer } from "@/components/replay-player";
import { StepTimeline } from "@/components/step-timeline";
import { Icon } from "@/components/ui";
import { DEMO_REPLAY_ID, demoReplay } from "@/lib/demo-data";
import { NAIRA_ZERO } from "@/lib/brand-outlines";
import { supabaseConfigured } from "@/lib/supabase/env";
import { isSignedIn } from "@/lib/supabase/server";

// Public landing page: the free scan first, then what monitoring adds, the sample replay,
// pricing and questions. Copy rules: docs/research/brand.md (plain, specific, no slogans).

const SCAN_CHECKS: Array<[string, string]> = [
  ["link", "Broken links on up to 15 pages"],
  ["mobile", "Pages that scroll sideways on a phone"],
  ["code", "JavaScript errors that stop buttons working"],
];

const FOR_WHOM = [
  {
    who: "Online shops",
    line: "Your shop can be online and still not take money. A plugin update, a failed script or a payment route that’s down, and the Pay button does nothing. Your uptime checker stays green.",
    where: "Paystack or Flutterwave checkouts on Shopify, WooCommerce, Bumpa, Selar or your own build.",
    flow: "Guest checkout",
    steps: ["Click “Add to cart”", "Click “Checkout”", "Type {{random_email}} into the email field", "Click “Pay now”", "Check that “Paystack” is visible"],
  },
  {
    who: "SaaS teams",
    line: "Signup breaks after a Friday deploy and nobody notices until Monday’s numbers. Checkly and Playwright want code; this wants sentences.",
    where: "Signup, login, onboarding, the upgrade page.",
    flow: "Signup",
    steps: ["Click “Start free trial”", "Type {{random_email}} into the email field", "Type “a-long-test-password” into the password field and press Enter", "Check that “Welcome” is visible"],
  },
];

const ON_FAILURE: Array<[string, string, string]> = [
  ["play", "The video", "The whole run, start page to the step that broke, as a customer would have seen it."],
  ["file", "A screenshot after every step", "Scan down the timeline to see the exact moment the page went wrong."],
  ["alert-circle", "One sentence on what broke", "“A JavaScript error stopped Pay now from working”, then what to check first."],
  ["code", "The evidence", "Console errors and failed requests from the run, with timings, for whoever fixes it."],
  ["link", "A link you can forward", "Opens without an account. Passwords, card numbers and tokens are masked."],
  ["bell", "Email or Slack, once", "A failed run is tried again before anyone is told, so one network blip won’t wake you."],
];

const FAQ: Array<[string, React.ReactNode]> = [
  ["Does it make real payments?", <>No. A checkout flow stops when the payment window opens, with a step like <code>Check that “Paystack” is visible</code>. Never put a real card number in a step.</>],
  ["Do I need to write code?", <>No. You write steps the way you’d explain them to a new teammate: <code>Click “Add to cart”</code>, <code>Type … into the email field</code>. Each run, Oluso looks at the page and works out which button or field you mean.</>],
  ["What if I change my site?", <>If a button is renamed or moved, Oluso looks for the closest match. If it can’t find one, the run fails and tells you which step to update, with a screenshot of what it saw.</>],
  ["Will it send false alarms?", <>A failed run is re-run once before anyone is alerted. If the second try passes, the run is marked flaky and nobody is woken up.</>],
  ["Who can see my replays?", <>Only people you send the link to; links are long and unguessable. On shared links, passwords, PINs, card numbers and tokens are masked in the text, and password and card fields are blacked out in step screenshots (not in the video). You can make links private in Alerts. Use a test account, not a real one: step text is also sent to the AI that finds the right button.</>],
  ["Where do the checks run from?", <>From GitHub Actions cloud machines, not from Nigeria. If your site or payment provider blocks visitors from abroad, allow it or pick a page that doesn’t.</>],
  ["What does the free scan do?", <>It opens up to 15 of your public pages once, on a phone-sized screen, and reports broken links, sideways scrolling and JavaScript errors. It doesn’t log in or fill in forms; monitored flows do that.</>],
];

export default async function LandingPage() {
  const signedIn = supabaseConfigured && (await isSignedIn());
  const startHref = !supabaseConfigured ? "/monitors" : signedIn ? "/flows/new" : "/signup";
  const startLabel = signedIn ? "Add a flow" : !supabaseConfigured ? "Open the sample dashboard" : "Start monitoring free";
  return (
    <ToastProvider>
      <PublicHeader landing />
      <main id="content" className="lp">
        {/* 1. Hero: the free scan */}
        <section className="lp-hero lp-wrap" aria-labelledby="hero-h">
          <div className="hero-copy">
            <p className="kicker">Free one-minute scan · no account</p>
            <h1 id="hero-h">Is your checkout working right now?</h1>
            <p className="lead">Your homepage can load fine while the Pay button does nothing. Paste your address and we’ll open your site on a phone-sized screen and tell you what’s broken, in about a minute.</p>
            <ScanForm id="hero-scan" />
            <ul className="scan-checks" aria-label="What the scan checks">
              {SCAN_CHECKS.map(([icon, text]) => <li key={text}><Icon name={icon} size={15} />{text}</li>)}
            </ul>
          </div>
          <figure className="hero-visual" aria-label="What a failure alert looks like">
            <div className="hero-phone">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/sample/step-05.jpg" width={390} height={844} alt="A checkout page with a Pay now button, captured by Oluso at the moment the button stopped working" />
            </div>
            <div className="hero-alert" aria-hidden="true">
              <span className="hero-alert-top"><Icon name="x-circle" size={15} /> Checkout failed at step 5</span>
              <b>“Pay now” did nothing</b>
              <span>A JavaScript error stopped the Paystack window opening. shopkemi.com, 14:02</span>
              <span className="hero-alert-link">Watch the replay <Icon name="arrow" size={13} /></span>
            </div>
            <figcaption>From the sample replay: a test shop with a broken Pay button.</figcaption>
          </figure>
        </section>

        {/* 2. The scan's example report */}
        <section className="lp-sec lp-wrap" aria-labelledby="scan-h">
          <div className="sec-head">
            <h2 id="scan-h">What the free scan sends back</h2>
            <p>A score out of 100 and a plain list of what’s wrong. This one is real output from a public test shop.</p>
          </div>
          <ExampleReport />
        </section>

        {/* 3. Who it's for */}
        <section className="lp-sec lp-wrap" aria-labelledby="who-h">
          <div className="sec-head">
            <h2 id="who-h">A scan checks pages. Oluso checks the journey.</h2>
            <p>Uptime checkers ping your homepage. Oluso clicks through signup or checkout every hour, the way a customer would.</p>
          </div>
          <div className="who">
            {FOR_WHOM.map((w) => (
              <article key={w.who} className="who-card">
                <h3>{w.who}</h3>
                <p>{w.line}</p>
                <p className="who-where">{w.where}</p>
                <div className="mini-flow" aria-label={`Example flow: ${w.flow}`}>
                  <span className="mini-flow-name">{w.flow}</span>
                  <ol>{w.steps.map((s) => <li key={s}>{s}</li>)}</ol>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* 4. How it works */}
        <section className="lp-sec lp-wrap" id="how" aria-labelledby="how-h">
          <div className="sec-head">
            <h2 id="how-h">How it works</h2>
            <p>Three steps. The first takes about two minutes; the rest happen without you.</p>
          </div>
          <ol className="how">
            <li>
              <span className="how-n" aria-hidden="true">1</span>
              <h3>Write the journey in sentences</h3>
              <p>Give it your start page and the steps, one action each. The builder tells you as you type whether a step will be understood.</p>
              <p className="how-eg"><code>Click “Add to cart”</code></p>
            </li>
            <li>
              <span className="how-n" aria-hidden="true">2</span>
              <h3>It runs every hour in a real browser</h3>
              <p>Chrome, at phone or desktop size, on GitHub Actions. Every hour, every 6 hours or once a day; you choose.</p>
              <p className="how-eg mono">14:07 passed · 15:07 passed · 16:07 failed</p>
            </li>
            <li>
              <span className="how-n" aria-hidden="true">3</span>
              <h3>When it breaks, you get the replay</h3>
              <p>An email or Slack message with what broke, at which step, and a link to the recording you can forward to whoever fixes it.</p>
              <p className="how-eg"><Icon name="bell" size={14} /> Checkout failed at step 5</p>
            </li>
          </ol>
        </section>

        {/* 5. The sample replay */}
        <section className="lp-sec lp-wrap" id="replay" aria-labelledby="replay-h">
          <div className="sec-head">
            <h2 id="replay-h">A real replay</h2>
            <p>We built a small test shop and broke its Pay button. This is what Oluso recorded. <Link className="link" href={`/replay/${DEMO_REPLAY_ID}`}>Open the full replay</Link></p>
          </div>
          <div className="lp-replay">
            <ReplayPlayer videoUrl={demoReplay.videoUrl!} poster="/sample/step-01.jpg" sample />
            <div className="lp-replay-side">
              <div className="story-mini">
                <span className="status failed"><span className="d" aria-hidden="true" />Failed at step 5 of 6</span>
                <h3>{demoReplay.summaryTitle}</h3>
                <p>{demoReplay.summaryBody}</p>
                <p className="story-mini-check"><b>What to check:</b> {demoReplay.suggestion}</p>
              </div>
              <StepTimeline steps={demoReplay.steps} compact />
            </div>
          </div>
        </section>

        {/* 6. What you get */}
        <section className="lp-sec lp-wrap" aria-labelledby="get-h">
          <div className="sec-head">
            <h2 id="get-h">What you get when something breaks</h2>
            <p>Enough to fix it without asking anyone to reproduce it.</p>
          </div>
          <ul className="get">
            {ON_FAILURE.map(([icon, title, text]) => (
              <li key={title}>
                <Icon name={icon} size={18} />
                <div><b>{title}</b><p>{text}</p></div>
              </li>
            ))}
          </ul>
        </section>

        {/* 7. Pricing */}
        <section className="lp-sec lp-wrap" id="pricing" aria-labelledby="price-h">
          <div className="sec-head">
            <h2 id="price-h">Pricing</h2>
            <p>Oluso is in beta. While it is, it’s free.</p>
          </div>
          <div className="price">
            <div className="price-main">
              <span className="price-plan">Beta</span>
              <span className="price-amount">
                {/* IBM Plex has no naira sign; this is Plex's N with two bars, so it matches the 0. */}
                <svg className="naira" role="img" aria-label="₦0" height={31} width={Math.round((NAIRA_ZERO.width / NAIRA_ZERO.height) * 31)} viewBox={`0 0 ${NAIRA_ZERO.width} ${NAIRA_ZERO.height}`}><path d={NAIRA_ZERO.d} fill="currentColor" /></svg>
                <small> / month</small>
              </span>
              <p>No card, so nothing can be charged. When paid plans arrive, you’ll hear about them first, and they’ll be priced for a Lagos shop, not a San Francisco startup.</p>
              <Link className="btn accent lg" href={startHref}>{startLabel}</Link>
            </div>
            <ul className="price-list">
              <li><Icon name="check" size={16} /><span>Up to <b>25 flows</b>, each up to <b>25 steps</b></span></li>
              <li><Icon name="check" size={16} /><span>Runs every hour, every 6 hours or daily</span></li>
              <li><Icon name="check" size={16} /><span>Phone or desktop screen size</span></li>
              <li><Icon name="check" size={16} /><span>Video and step screenshots, kept 7 days (30 for failures)</span></li>
              <li><Icon name="check" size={16} /><span>Email and Slack alerts, after a confirming re-run</span></li>
              <li><Icon name="check" size={16} /><span>Free one-minute scans of any public site</span></li>
              <li className="price-not"><Icon name="minus" size={16} /><span>Not included: load testing, API checks, checks from several countries</span></li>
            </ul>
          </div>
        </section>

        {/* 8. FAQ */}
        <section className="lp-sec lp-wrap" id="faq" aria-labelledby="faq-h">
          <div className="sec-head">
            <h2 id="faq-h">Questions</h2>
            <p>More in <Link className="link" href="/help">Help</Link>.</p>
          </div>
          <div className="faq">
            {FAQ.map(([q, a]) => (
              <details key={q}>
                <summary>{q}<Icon name="plus" size={16} /></summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* 9. Final call to action */}
        <section className="lp-final" aria-labelledby="final-h">
          <div className="lp-wrap lp-final-in">
            <div>
              <h2 id="final-h">Find out before a customer tells you.</h2>
              <p>Start with the free scan. If it finds nothing, set up a checkout flow and let it check every hour.</p>
            </div>
            <div className="lp-final-form">
              <ScanForm id="final-scan" />
              <p className="lp-final-alt">Already know what to watch? <Link href={startHref}>{startLabel} <Icon name="arrow" size={13} /></Link></p>
            </div>
          </div>
        </section>
      </main>
      <LandingFooter />
    </ToastProvider>
  );
}

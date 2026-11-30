import Link from "next/link";
import type { ReactNode } from "react";
import { Wordmark } from "./brand-mark";
import { Icon } from "./ui";

/** Plain page around the login/sign-up card: the public header, the card, what happens next. */
export function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <div className="auth-page">
      <header className="site-head">
        <div className="site-head-in">
          <Link href="/" aria-label="Oluso home" className="site-logo"><Wordmark beta={false} /></Link>
          <nav className="site-actions" aria-label="Elsewhere">
            <Link className="btn ghost" href="/">Free site scan</Link>
            <Link className="btn ghost hide-sm" href="/help">Help</Link>
          </nav>
        </div>
      </header>
      <main className="auth-main" id="content">
        {children}
        <ul className="auth-aside">
          <li><Icon name="check" size={14} />Free during beta, no card</li>
          <li><Icon name="check" size={14} />Your first flow takes about two minutes</li>
          <li><Icon name="check" size={14} />A video and screenshots whenever one breaks</li>
        </ul>
      </main>
    </div>
  );
}

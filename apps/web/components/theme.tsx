"use client";
import { useEffect, useState } from "react";
import { Icon } from "./ui";

export type Theme = "system" | "light" | "dark";
const KEY = "oluso-theme";
const PAPER = { light: "#fbfcfe", dark: "#111935" };

/**
 * Runs in <head> before the first paint, so a chosen theme never flashes the other one.
 * Kept as a string because it must not wait for React. Storage can throw (private mode,
 * blocked cookies); then the page simply follows the system.
 */
export const THEME_SCRIPT = `try{var t=localStorage.getItem("${KEY}");if(t==="light"||t==="dark")document.documentElement.dataset.theme=t}catch(e){}`;

function apply(t: Theme) {
  const root = document.documentElement;
  if (t === "system") delete root.dataset.theme;
  else root.dataset.theme = t;
  try { if (t === "system") localStorage.removeItem(KEY); else localStorage.setItem(KEY, t); } catch {}
  // Keep the browser's toolbar colour in step with the page.
  const dark = t === "dark" || (t === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.querySelectorAll('meta[name="theme-color"]').forEach((m) => m.setAttribute("content", dark ? PAPER.dark : PAPER.light));
}

const OPTIONS: Array<[Theme, string, string]> = [["system", "monitor", "Match system"], ["light", "sun", "Light"], ["dark", "moon", "Dark"]];

/** System / light / dark, as a small radio group. `labelled` shows the words next to the icons. */
export function ThemeSwitch({ labelled = false }: { labelled?: boolean }) {
  const [theme, setTheme] = useState<Theme>("system");
  useEffect(() => {
    const t = document.documentElement.dataset.theme;
    setTheme(t === "light" || t === "dark" ? t : "system");
  }, []);
  const choose = (t: Theme) => { setTheme(t); apply(t); };
  return (
    <div className={`theme-switch ${labelled ? "labelled" : ""}`} role="radiogroup" aria-label="Colour theme">
      {OPTIONS.map(([t, icon, label]) => (
        <button
          key={t}
          type="button"
          role="radio"
          aria-checked={theme === t}
          aria-label={labelled ? undefined : label}
          title={label}
          tabIndex={theme === t ? 0 : -1}
          onClick={() => choose(t)}
          onKeyDown={(e) => {
            const i = OPTIONS.findIndex(([x]) => x === theme);
            const n = e.key === "ArrowRight" || e.key === "ArrowDown" ? (i + 1) % 3 : e.key === "ArrowLeft" || e.key === "ArrowUp" ? (i + 2) % 3 : -1;
            if (n < 0) return;
            e.preventDefault();
            choose(OPTIONS[n][0]);
            (e.currentTarget.parentElement?.children[n] as HTMLElement | undefined)?.focus();
          }}
        >
          <Icon name={icon} size={14} />
          {labelled && <span>{label}</span>}
        </button>
      ))}
    </div>
  );
}

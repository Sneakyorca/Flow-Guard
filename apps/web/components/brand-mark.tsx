import { MARK } from "@/lib/brand";
import { WORDMARK } from "@/lib/brand-outlines";

/** The "checked path" mark (docs/research/brand.md), drawn with theme tokens so it follows dark mode. */
export function BrandMark({ size = 22 }: { size?: number }) {
  return (
    <svg className="mark" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <rect width="32" height="32" rx={MARK.radius} fill="var(--ink)" />
      <path d={MARK.route} fill="none" stroke="var(--bg)" strokeWidth={MARK.stroke} strokeLinecap="round" />
      <circle {...MARK.start} fill="var(--bg)" />
      <circle {...MARK.middle} fill="var(--bg)" />
      <circle {...MARK.end} fill="var(--accent)" />
    </svg>
  );
}

/**
 * Mark + "Oluso". The letters are outlines of IBM Plex Sans SemiBold (lib/brand-outlines.ts),
 * so the wordmark is identical everywhere, before the web font loads and in share cards.
 * `beta` adds the small beta label.
 */
export function Wordmark({ beta = true, size = "md" }: { beta?: boolean; size?: "md" | "lg" }) {
  const mark = size === "lg" ? 28 : 22;
  const h = Math.round(mark * 0.62 * 10) / 10;
  return (
    <span className={`wordmark ${size}`}>
      <BrandMark size={mark} />
      <svg className="wordmark-name" height={h} width={Math.round((WORDMARK.width / WORDMARK.height) * h * 10) / 10} viewBox={`0 0 ${WORDMARK.width} ${WORDMARK.height}`} aria-hidden="true" focusable="false">
        <path d={WORDMARK.d} fill="currentColor" />
      </svg>
      <span className="sr-only">Oluso</span>
      {beta && <small>beta</small>}
    </span>
  );
}

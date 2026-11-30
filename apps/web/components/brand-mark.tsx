import { MARK } from "@/lib/brand";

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

/** Mark + "Oluso" in Plex Sans semibold with tight tracking. `beta` adds the small beta label. */
export function Wordmark({ beta = true, size = "md" }: { beta?: boolean; size?: "md" | "lg" }) {
  return (
    <span className={`wordmark ${size}`}>
      <BrandMark size={size === "lg" ? 28 : 22} />
      <span className="wordmark-name">Oluso</span>
      {beta && <small>beta</small>}
    </span>
  );
}

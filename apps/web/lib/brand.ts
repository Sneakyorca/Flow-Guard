import { WORDMARK } from "./brand-outlines";

/** Brand constants shared by icons, the web manifest and Open Graph images. */
export const BRAND = {
  name: "Oluso",
  tagline: "Someone checks your checkout every hour.",
  description: "Oluso tries your signup, login and checkout in a real browser every hour, writes down what happened, and sends you the video when something breaks.",
  // The gateman's logbook palette (globals.css): exercise-book paper, biro ink, margin red.
  paper: "#fbfcfe",
  ink: "#1d2b53",
  muted: "#5b6687",
  line: "#c7d6ec",
  /** Biro blue: actions and the mark's checked point. */
  accent: "#2445b5",
  /** Biro blue behind white text (buttons): 7.9:1. */
  accentButton: "#2445b5",
  /** Margin red: failures only. */
  margin: "#d2344a",
  ok: "#1f7a4e",
  bad: "#c62b42",
  warn: "#875b00",
  darkBg: "#111935",
};

/**
 * The mark (docs/research/brand.md, "the checked path"): a route through a site, two plain
 * points and the last one checked in signal orange. Drawn on a 32 × 32 grid.
 * Shared by app/icon.svg, the in-app BrandMark, generated PNG icons and share cards.
 */
export const MARK = {
  route: "M8 23c1.6-6.2 3.9-11 7.5-11 3.9 0 4.6 7 8.5 7",
  start: { cx: 8, cy: 23, r: 2.4 },
  middle: { cx: 15.5, cy: 12, r: 2.1 },
  end: { cx: 24, cy: 19, r: 4.3 },
  stroke: 2.4,
  radius: 8,
};

/** The app icon as an SVG string (same drawing as app/icon.svg), for generated PNGs. */
export function markSvg(size: number, { tile = BRAND.ink, line = BRAND.paper, rounded = true } = {}): string {
  const c = (p: { cx: number; cy: number; r: number }, fill: string) => `<circle cx="${p.cx}" cy="${p.cy}" r="${p.r}" fill="${fill}"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 32 32"><rect width="32" height="32" rx="${rounded ? MARK.radius : 0}" fill="${tile}"/><path d="${MARK.route}" fill="none" stroke="${line}" stroke-width="${MARK.stroke}" stroke-linecap="round"/>${c(MARK.start, line)}${c(MARK.middle, line)}${c(MARK.end, "#4cc38a")}</svg>`;
}

/**
 * Mark + outlined "Oluso", side by side, as one SVG string (share cards, public/brand files).
 * Letters are 0.62 of the mark's height, the same proportion as the in-app Wordmark.
 */
export const lockupWidth = (height: number) => Math.ceil(height * 1.4 + WORDMARK.width * ((height * 0.62) / WORDMARK.height));

export function lockupSvg(height: number, { text = BRAND.ink, tile = BRAND.ink, line = BRAND.paper } = {}): string {
  const letters = height * 0.62;
  const scale = letters / WORDMARK.height;
  const gap = height * 0.4;
  const width = lockupWidth(height);
  const mark = markSvg(height, { tile, line }).replace("<svg ", `<svg x="0" y="0" `);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${mark}<path transform="translate(${height + gap} ${(height - letters) / 2}) scale(${scale})" d="${WORDMARK.d}" fill="${text}"/></svg>`;
}

export const lockupDataUri = (height: number, opts?: Parameters<typeof lockupSvg>[1]) => `data:image/svg+xml;base64,${Buffer.from(lockupSvg(height, opts)).toString("base64")}`;

export const markDataUri = (size: number, opts?: Parameters<typeof markSvg>[1]) => `data:image/svg+xml;base64,${Buffer.from(markSvg(size, opts)).toString("base64")}`;

/** Absolute site URL for metadata and share cards. */
export function siteUrl(): URL {
  const explicit = process.env.NEXT_PUBLIC_APP_URL;
  if (explicit) return new URL(explicit);
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
  if (vercel) return new URL(`https://${vercel}`);
  return new URL("http://localhost:3000");
}

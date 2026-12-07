import { getPublicScan } from "@/lib/scan-report";

/**
 * A small badge a shop can put on its own site: "Checked by Oluso · 90/100", linking back to
 * the public report. Every shop that shows it tells its visitors about Oluso, so the product
 * spreads without anyone having to sell it.
 *   <a href="https://…/scan/<token>"><img src="https://…/scan/<token>/badge.svg" alt="…"></a>
 */
export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const scan = await getPublicScan(token);
  const score = scan?.status === "done" ? scan.score : null;
  const value = score === null ? "not ready" : `${score}/100`;
  // Logbook palette: tick green, amber, margin red.
  const tone = score === null ? "#5b6687" : score >= 90 ? "#1f7a4e" : score >= 70 ? "#875b00" : "#c62b42";

  const label = "Checked by Oluso";
  // Verdana 11.5px is about 7px per character (bold about 8px); the label starts after the mark.
  const lw = Math.round(25 + label.length * 7 + 8);
  const vw = 16 + value.length * 8;
  const w = Math.round(lw + vw);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="24" viewBox="0 0 ${w} 24" role="img" aria-label="${label}: ${value}">
<title>${label}: ${value}</title>
<rect width="${w}" height="24" rx="5" fill="#1d2b53"/>
<rect x="${lw}" width="${w - lw}" height="24" rx="5" fill="${tone}"/>
<rect x="${lw}" width="6" height="24" fill="${tone}"/>
<g transform="translate(6 4) scale(0.5)" fill="none"><path d="M8 23c1.6-6.2 3.9-11 7.5-11 3.9 0 4.6 7 8.5 7" stroke="#fbfcfe" stroke-width="2.4" stroke-linecap="round"/><circle cx="8" cy="23" r="2.4" fill="#fbfcfe"/><circle cx="15.5" cy="12" r="2.1" fill="#fbfcfe"/><circle cx="24" cy="19" r="4.3" fill="#4cc38a"/></g>
<g font-family="Verdana,DejaVu Sans,sans-serif" font-size="11.5" fill="#fbfcfe"><text x="25" y="16">${label}</text><text x="${lw + 7}" y="16" font-weight="bold">${value}</text></g>
</svg>`;

  return new Response(svg, {
    status: scan ? 200 : 404,
    headers: {
      "Content-Type": "image/svg+xml; charset=utf-8",
      // Badges are embedded on other sites: cache for an hour, allow cross-origin images.
      "Cache-Control": "public, max-age=3600, s-maxage=3600",
      "Access-Control-Allow-Origin": "*",
    },
  });
}

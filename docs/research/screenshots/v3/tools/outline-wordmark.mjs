// Turns text set in IBM Plex Sans SemiBold (the self-hosted WOFF in apps/web/assets/fonts)
// into SVG path data, so the wordmark is a drawing that looks the same without the font.
// A minimal WOFF 1 / TrueType reader: cmap format 4, hmtx, loca, simple and composite glyf.
//
//   node outline-wordmark.mjs "Oluso" -0.025     → prints JSON { d, width, ascent, descent, unitsPerEm, missing }
import { readFileSync } from "node:fs";
import { inflateSync } from "node:zlib";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const FONT = join(dirname(fileURLToPath(import.meta.url)), "../../../../../apps/web/assets/fonts/ibm-plex-sans-latin-600-normal.woff");

export function loadFont(file = FONT) {
  const b = readFileSync(file);
  if (b.toString("ascii", 0, 4) !== "wOFF") throw new Error("not a WOFF 1 file");
  const n = b.readUInt16BE(12);
  const tables = {};
  for (let i = 0; i < n; i++) {
    const o = 44 + i * 20;
    const tag = b.toString("ascii", o, o + 4);
    const off = b.readUInt32BE(o + 4), comp = b.readUInt32BE(o + 8), orig = b.readUInt32BE(o + 12);
    const raw = b.subarray(off, off + comp);
    tables[tag] = comp < orig ? inflateSync(raw) : raw;
  }
  const head = tables.head, hhea = tables.hhea, maxp = tables.maxp;
  const unitsPerEm = head.readUInt16BE(18);
  const longLoca = head.readInt16BE(50) === 1;
  const numGlyphs = maxp.readUInt16BE(4);
  const numHMetrics = hhea.readUInt16BE(34);
  const ascent = hhea.readInt16BE(4), descent = hhea.readInt16BE(6);
  const loca = (i) => (longLoca ? tables.loca.readUInt32BE(i * 4) : tables.loca.readUInt16BE(i * 2) * 2);
  const advance = (g) => tables.hmtx.readUInt16BE(Math.min(g, numHMetrics - 1) * 4);

  // cmap: first format-4 subtable.
  const cmap = tables.cmap;
  let sub = -1;
  for (let i = 0; i < cmap.readUInt16BE(2); i++) {
    const off = cmap.readUInt32BE(4 + i * 8 + 4);
    if (cmap.readUInt16BE(off) === 4) { sub = off; break; }
  }
  const glyphFor = (code) => {
    const segX2 = cmap.readUInt16BE(sub + 6);
    const ends = sub + 14, starts = ends + segX2 + 2, deltas = starts + segX2, ranges = deltas + segX2;
    for (let s = 0; s < segX2 / 2; s++) {
      const end = cmap.readUInt16BE(ends + s * 2), start = cmap.readUInt16BE(starts + s * 2);
      if (code < start || code > end) continue;
      const delta = cmap.readInt16BE(deltas + s * 2), ro = cmap.readUInt16BE(ranges + s * 2);
      if (ro === 0) return (code + delta) & 0xffff;
      const g = cmap.readUInt16BE(ranges + s * 2 + ro + (code - start) * 2);
      return g ? (g + delta) & 0xffff : 0;
    }
    return 0;
  };

  /** Contours of a glyph as arrays of {x, y, on}. */
  const contours = (g) => {
    const start = loca(g), end = loca(g + 1);
    if (start === end) return [];
    const d = tables.glyf.subarray(start, end);
    const nc = d.readInt16BE(0);
    if (nc < 0) {
      // Composite: offsets only (enough for Latin letters).
      const out = [];
      let p = 10, more = true;
      while (more) {
        const flags = d.readUInt16BE(p), gi = d.readUInt16BE(p + 2); p += 4;
        let dx, dy;
        if (flags & 1) { dx = d.readInt16BE(p); dy = d.readInt16BE(p + 2); p += 4; } else { dx = d.readInt8(p); dy = d.readInt8(p + 1); p += 2; }
        if (flags & 8) p += 2; else if (flags & 0x40) p += 4; else if (flags & 0x80) p += 8;
        for (const c of contours(gi)) out.push(c.map((pt) => ({ ...pt, x: pt.x + dx, y: pt.y + dy })));
        more = Boolean(flags & 0x20);
      }
      return out;
    }
    const endPts = Array.from({ length: nc }, (_, i) => d.readUInt16BE(10 + i * 2));
    const nPts = endPts[nc - 1] + 1;
    let p = 10 + nc * 2;
    p += 2 + d.readUInt16BE(p);
    const flags = [];
    while (flags.length < nPts) {
      const f = d[p++]; flags.push(f);
      if (f & 8) { let r = d[p++]; while (r--) flags.push(f); }
    }
    const read = (short, same) => {
      const out = []; let v = 0;
      for (const f of flags) {
        if (f & short) { const x = d[p++]; v += f & same ? x : -x; }
        else if (!(f & same)) { v += d.readInt16BE(p); p += 2; }
        out.push(v);
      }
      return out;
    };
    const xs = read(2, 16), ys = read(4, 32);
    const out = []; let s = 0;
    for (const e of endPts) { out.push(flags.slice(s, e + 1).map((f, i) => ({ x: xs[s + i], y: ys[s + i], on: Boolean(f & 1) }))); s = e + 1; }
    return out;
  };

  return { unitsPerEm, ascent, descent, glyphFor, advance, contours };
}

/** SVG path data for `text`; y grows downwards, baseline at `ascent` (font units). */
export function outline(text, trackingEm = 0, font = loadFont()) {
  const r = (v) => Math.round(v * 10) / 10;
  let pen = 0, d = "";
  const missing = [];
  const track = trackingEm * font.unitsPerEm;
  for (const ch of text) {
    const g = font.glyphFor(ch.codePointAt(0));
    if (!g) missing.push(ch);
    for (const c of font.contours(g)) {
      const P = (pt) => [r(pen + pt.x), r(font.ascent - pt.y)];
      // Rotate so the contour starts on an on-curve point (insert a midpoint if none).
      let pts = c;
      const firstOn = pts.findIndex((q) => q.on);
      if (firstOn < 0) pts = [{ x: (pts[0].x + pts[1].x) / 2, y: (pts[0].y + pts[1].y) / 2, on: true }, ...pts.slice(1), pts[0]];
      else pts = [...pts.slice(firstOn), ...pts.slice(0, firstOn)];
      d += `M${P(pts[0]).join(" ")}`;
      for (let i = 1; i <= pts.length; i++) {
        const cur = pts[i % pts.length], prev = pts[i - 1];
        if (cur.on && prev.on) d += `L${P(cur).join(" ")}`;
        else if (cur.on) continue; // already drawn as a curve end
        else {
          const next = pts[(i + 1) % pts.length];
          const end = next.on ? next : { x: (cur.x + next.x) / 2, y: (cur.y + next.y) / 2 };
          d += `Q${P(cur).join(" ")} ${P(end).join(" ")}`;
          if (next.on) i++;
        }
      }
      d += "Z";
    }
    pen += font.advance(g) + track;
  }
  return { d, width: Math.round(pen - track), ascent: font.ascent, descent: font.descent, unitsPerEm: font.unitsPerEm, missing };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [, , text = "Oluso", tracking = "-0.025"] = process.argv;
  console.log(JSON.stringify(outline(text, Number(tracking))));
}

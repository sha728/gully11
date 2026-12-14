import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

// Link-preview cards (1200×630) for player and ground pages, in the night palette.
// Static WOFF copies of the site's fonts live in assets/fonts (the image renderer
// can't read the variable WOFF2 the pages use).
export const OG_SIZE = { width: 1200, height: 630 };

const INK = "#0b0e0b", PAPER = "#f2ede3", DIM = "#8f968c", SIGNAL = "#ee5a4c", RULE = "#2a302a";

let fonts: Promise<{ name: string; data: Buffer; weight: 500 | 900; style: "normal" }[]> | null = null;
function loadFonts() {
  fonts ??= Promise.all([
    readFile(join(process.cwd(), "assets/fonts/big-shoulders-latin-900-normal.woff")),
    readFile(join(process.cwd(), "assets/fonts/jetbrains-mono-latin-500-normal.woff")),
  ]).then(([display, mono]) => [
    { name: "Display", data: display, weight: 900 as const, style: "normal" as const },
    { name: "Mono", data: mono, weight: 500 as const, style: "normal" as const },
  ]);
  return fonts;
}

export type Stat = { label: string; value: string; strong?: boolean };

/** kicker over a big name, then up to four numbers ruled off like a scoreboard. */
export async function card({ kicker, title, foot, stats }: {
  kicker: string; title: string; foot: string; stats: Stat[];
}) {
  const size = title.length > 22 ? 92 : title.length > 15 ? 112 : 136;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: INK, color: PAPER, padding: "56px 64px", fontFamily: "Mono" }}>
        {/* floodlight glow, top right */}
        <div style={{ position: "absolute", top: -260, right: -180, width: 640, height: 640, borderRadius: 640, background: "radial-gradient(circle, rgba(238,90,76,0.28), rgba(238,90,76,0) 65%)" }} />
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", fontFamily: "Display", fontSize: 40, letterSpacing: 1 }}>
            WHATIF&nbsp;<span style={{ color: SIGNAL }}>XI</span>
          </div>
          <div style={{ display: "flex", fontSize: 20, color: DIM, letterSpacing: 3 }}>{foot}</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", marginTop: "auto" }}>
          <div style={{ display: "flex", fontSize: 24, color: DIM, letterSpacing: 4, textTransform: "uppercase" }}>{kicker}</div>
          <div style={{ display: "flex", fontFamily: "Display", fontSize: size, lineHeight: 0.92, marginTop: 12, textTransform: "uppercase" }}>{title}</div>
        </div>
        <div style={{ display: "flex", marginTop: 40, borderTop: `2px solid ${RULE}`, borderBottom: `2px solid ${RULE}` }}>
          {stats.slice(0, 4).map((s, i) => (
            <div key={s.label} style={{ display: "flex", flexDirection: "column", flex: 1, padding: "18px 0 18px 24px", borderLeft: i ? `2px solid ${RULE}` : "none", paddingLeft: i ? 24 : 0 }}>
              <div style={{ display: "flex", fontSize: 18, color: DIM, letterSpacing: 3, textTransform: "uppercase" }}>{s.label}</div>
              <div style={{ display: "flex", fontFamily: "Display", fontSize: 72, lineHeight: 1, marginTop: 6, color: s.strong ? SIGNAL : PAPER }}>{s.value}</div>
            </div>
          ))}
        </div>
      </div>
    ),
    { ...OG_SIZE, fonts: await loadFonts() },
  );
}

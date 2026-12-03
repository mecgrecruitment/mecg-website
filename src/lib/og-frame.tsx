// design-owner: client:MECG because this is the MECG club website under the club's own identity
// Shared frame for share images: the site's two faces, the deep ground and a real chapter photo.
// Satori reads only static TTF/OTF/WOFF, so src/app/fonts carries 800 and 500 cuts of the variable fonts.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { ReactNode } from "react";

const DEEP = "#102042";
const ORANGE = "#fe904d";
const LIGHT = "#90b7fc";

export async function ogFonts() {
  const [display, text] = await Promise.all([
    readFile(join(process.cwd(), "src/app/fonts/big-shoulders-display-800.ttf")),
    readFile(join(process.cwd(), "src/app/fonts/public-sans-500.ttf")),
  ]);
  return [
    { name: "Big Shoulders", data: display, weight: 800 as const, style: "normal" as const },
    { name: "Public Sans", data: text, weight: 500 as const, style: "normal" as const },
  ];
}

export async function ogPhoto() {
  const data = await readFile(join(process.cwd(), "public/mecg/chapter-presentation-2026.jpeg"), "base64");
  return `data:image/jpeg;base64,${data}`;
}

export function OgFrame({ kicker, lines, line, photo, titleSize = 120 }: { kicker: string; lines: readonly ReactNode[]; line: string; photo: string; titleSize?: number }) {
  return (
    <div style={{ display: "flex", width: "100%", height: "100%", background: DEEP, color: "white", fontFamily: "Public Sans" }}>
      <div style={{ display: "flex", flexDirection: "column", justifyContent: "center", width: 720, padding: "0 64px" }}>
        <div style={{ color: LIGHT, fontSize: 28 }}>{kicker}</div>
        <div style={{ display: "flex", flexDirection: "column", marginTop: 20, fontFamily: "Big Shoulders", fontSize: titleSize, lineHeight: 0.92, textTransform: "uppercase" }}>{lines.map((content, index) => <div key={index} style={{ display: "flex", flexWrap: "wrap" }}>{content}</div>)}</div>
        <div style={{ marginTop: 32, color: "rgba(255,255,255,0.82)", fontSize: 28, lineHeight: 1.35 }}>{line}</div>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element -- Satori renders plain img elements only */}
      <img src={photo} alt="" width={480} height={630} style={{ width: 480, height: 630, objectFit: "cover", objectPosition: "45% 50%" }} />
    </div>
  );
}

export const OG_ORANGE = ORANGE;

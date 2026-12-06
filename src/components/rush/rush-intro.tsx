// design-owner: client:MECG because this is the MECG club website under the club's own identity
//
// Homepage entrance (December 5, 2026). The curtain paints from CSS before hydration; JavaScript runs the
// hand-off to the hero once the word has built. rush.css owns every timing that runs before hydration; the
// hand-off below owns what runs after it.

import type { CSSProperties } from "react";

const WORDS = ["Michigan", "Engineering", "Consulting", "Group"] as const;
const i = (n: number) => ({ "--i": n }) as CSSProperties;

export function Curtain({ onFallbackEnd }: { onFallbackEnd: () => void }) {
  return (
    <div className="rush-curtain" aria-hidden="true" onAnimationEnd={event => { if (event.animationName === "rush-curtain-fallback") onFallbackEnd(); }}>
      <PortalLayers />
      <div className="rush-curtain-center">
        <p className="rush-curtain-word rush-display">
          {"MECG".split("").map((letter, n) => <span key={letter} className="rush-curtain-letter" style={i(n)}>{letter}</span>)}
          <span className="rush-curtain-letter rush-curtain-dot" style={i(4)}>.</span>
        </p>
        <p className="rush-curtain-words">{WORDS.map((w, n) => <span key={w} style={i(n)}><b>{w[0]}</b>{w.slice(1)}</span>)}</p>
      </div>
    </div>
  );
}

// Portal: an ink sheet with "MECG." cut out of it. The white word builds letter by letter in HTML over the
// sheet; when it is done the cut is lined up under it, the white drains out of each letter to show the real
// hero photo through the holes, and the camera pushes in and rushes through the stem of the E.
function PortalLayers() {
  return (
    <svg className="rush-portal" width="100%" height="100%">
      <defs>
        <mask id="rush-portal-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%">
          <rect width="100%" height="100%" fill="#fff" />
          <text className="rush-portal-text rush-portal-cut" x="50%" y="50%" textAnchor="middle" dominantBaseline="central" fill="#000">MECG.</text>
        </mask>
      </defs>
      <rect className="rush-portal-sheet" width="100%" height="100%" mask="url(#rush-portal-mask)" />
      {/* An invisible copy of the cut, so its glyphs can be measured (mask contents have no layout). */}
      <text className="rush-portal-text rush-portal-fill" x="50%" y="50%" textAnchor="middle" dominantBaseline="central">MECG.</text>
    </svg>
  );
}

type Stage = (stage: "reveal" | "landed") => void;

// Where the left stem of "E" sits, as a fraction of the letter's advance, measured from the real glyph.
// The zoom aims there because a stem is a solid run of ink the full cap height: the hole it leaves grows
// to cover the screen whatever the exact baseline is.
function stemFraction(fontFamily: string, fontWeight: string) {
  const size = 400;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext("2d", { willReadFrequently: true });
  if (!g) return 0.24;
  g.font = `${fontWeight} ${size * 0.8}px ${fontFamily}`;
  g.fillText("E", 0, size * 0.8);
  const row = g.getImageData(0, Math.round(size * 0.8 - size * 0.8 * 0.35), size, 1).data;
  let start = -1;
  let end = -1;
  for (let x = 0; x < size; x++) {
    const ink = row[x * 4 + 3] > 128;
    if (ink && start < 0) start = x;
    if (!ink && start >= 0) { end = x; break; }
  }
  const advance = g.measureText("E").width;
  return start < 0 || end < 0 || !advance ? 0.24 : (start + end) / 2 / advance;
}

/** Runs the hand-off. Resolves when the hero is fully in place. */
export async function runIntro(root: HTMLElement, setStage: Stage) {
  const cut = root.querySelector<SVGTextElement>(".rush-portal-cut");
  const fill = root.querySelector<SVGTextElement>(".rush-portal-fill");
  const word = root.querySelector<HTMLElement>(".rush-curtain-word");
  const sheet = root.querySelector<SVGRectElement>(".rush-portal-sheet");
  const stage = root.querySelector<HTMLElement>(".rush-reel-stage");
  if (!cut || !fill || !word) return;
  const letters = [...word.querySelectorAll<HTMLElement>(".rush-curtain-letter")];
  // Line the cut up exactly under the white letters: same size, then the same left edge and centre line.
  const css = getComputedStyle(word);
  for (const t of [cut, fill]) t.style.fontSize = css.fontSize;
  const want = word.getBoundingClientRect();
  const first = letters[0]?.getBoundingClientRect() ?? want;
  const last = letters.at(-1)?.getBoundingClientRect() ?? want;
  const have = fill.getBBox();
  const dx = (first.left + last.right) / 2 - (have.x + have.width / 2);
  const dy = (first.top + first.bottom) / 2 - (have.y + have.height / 2);
  for (const t of [cut, fill]) { t.setAttribute("x", String(window.innerWidth / 2 + dx)); t.setAttribute("y", String(window.innerHeight / 2 + dy)); }
  const fontSize = parseFloat(css.fontSize);
  const e = fill.getExtentOfChar(1);
  const ox = e.x + e.width * stemFraction(getComputedStyle(fill).fontFamily, getComputedStyle(fill).fontWeight);
  const oy = e.y + e.height / 2;
  const reach = (Math.hypot(window.innerWidth, window.innerHeight) * 6) / (fontSize * 0.1);
  setStage("reveal");
  // The cut opens under the white letters, then the white drains out of each one, top to bottom.
  cut.style.opacity = "1";
  root.querySelector<HTMLElement>(".rush-curtain-words")?.animate([{ opacity: 1 }, { opacity: 0, transform: "translateY(6px)" }], { duration: 320, easing: "ease-in", fill: "forwards" });
  const drains = letters.map((letter, n) => letter.animate(
    [{ clipPath: "inset(0 0 0 0)" }, { clipPath: "inset(100% 0 0 0)" }],
    { duration: 440, delay: n * 45, easing: "cubic-bezier(0.65, 0, 0.35, 1)", fill: "forwards" },
  ));
  await Promise.all(drains.map(d => d.finished.catch(() => undefined)));
  word.style.visibility = "hidden";
  // A slow push into the word, then a rush through the stem of the E, blurred as it passes.
  cut.style.transformBox = "view-box";
  cut.style.transformOrigin = `${ox}px ${oy}px`;
  const DURATION = 1100;
  const zoom = cut.animate(
    [
      { transform: "scale(1)", easing: "cubic-bezier(0.25, 0.6, 0.35, 1)" },
      { transform: "scale(1.06)", offset: 0.38, easing: "cubic-bezier(0.8, 0, 0.95, 0.35)" },
      { transform: `scale(${reach})` },
    ],
    { duration: DURATION, fill: "forwards" },
  );
  const blur = [{ filter: "blur(0px)" }, { filter: "blur(0px)", offset: 0.5 }, { filter: "blur(12px)", offset: 0.82 }, { filter: "blur(0px)" }];
  stage?.animate(blur, { duration: DURATION + 80, easing: "linear" });
  sheet?.closest("svg")?.animate(blur, { duration: DURATION + 80, easing: "linear" });
  // The sheet clears as the rush begins to accelerate, so it always finishes on the photo.
  sheet?.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 320, delay: DURATION * 0.52, easing: "cubic-bezier(0.5, 0, 0.75, 0)", fill: "forwards" });
  await zoom.finished.catch(() => undefined);
  setStage("landed");
}

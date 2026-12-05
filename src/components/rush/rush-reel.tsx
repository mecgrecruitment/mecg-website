"use client";

// design-owner: client:MECG because this is the MECG club website under the club's own identity

import Image from "next/image";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";

export type ReelFrame = { src: string; alt: string; title: string; detail: string };

declare global { interface Window { __mecgIntroPlayed?: boolean } }

// The entrance plays on a full page load only. Client-side visits to /home skip it, so the gear
// curtain never stands between a returning visitor and the page.
function shouldPlayIntro() {
  return typeof window === "undefined" || !window.__mecgIntroPlayed;
}

const WORDS = ["Michigan", "Engineering", "Consulting", "Group"] as const;
const HOLD_MS = 1450;       // the word holds, fully built, until at least this long after navigation start
const TOO_LATE_MS = 2700;   // past this the CSS-only fallback (starting at 3 s) runs the reveal instead
const EASE = "cubic-bezier(0.38, 0.005, 0.215, 1)";

export default function RushReel({ frames, children }: { frames: readonly [ReelFrame, ...ReelFrame[]]; children: ReactNode }) {
  const [current, setCurrent] = useState(0);
  const [intro] = useState(shouldPlayIntro);
  const [curtain, setCurtain] = useState(intro);
  const [stage, setStage] = useState<"reveal" | "landed" | undefined>(undefined);
  const reel = useRef<HTMLElement>(null);
  const frame = frames[current];

  useEffect(() => {
    window.__mecgIntroPlayed = true;
    if (!intro) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) { setCurtain(false); return; }
    let cancelled = false;
    const timers: number[] = [];
    (async () => {
      await document.fonts.ready;
      const wait = HOLD_MS - performance.now();
      if (wait > 0) await new Promise(resolve => timers.push(window.setTimeout(resolve, wait)));
      if (cancelled || performance.now() > TOO_LATE_MS) return;
      const root = reel.current;
      const word = root?.querySelector<HTMLElement>(".rush-curtain-word");
      const ground = root?.querySelector<HTMLElement>(".rush-curtain-ground");
      const target = root?.querySelector<HTMLElement>(".rush-reel-title .rush-hot");
      if (!root || !word || !ground || !target) return;
      // Where "MECG." sits once its line has risen: its current box minus the line's rise offset.
      const line = target.closest<HTMLElement>(".rush-line");
      const rise = line ? new DOMMatrixReadOnly(getComputedStyle(line).transform).m42 : 0;
      const from = word.getBoundingClientRect();
      const to = target.getBoundingClientRect();
      // Centres, not top edges: the curtain word is a block and "MECG." is inline, so their boxes differ in
      // height but share a centre line.
      const scale = to.width / from.width;
      const dx = to.left + to.width / 2 - (from.left + from.width / 2);
      const dy = to.top + to.height / 2 - rise - (from.top + from.height / 2);
      setStage("reveal");
      const orange = getComputedStyle(target).color;
      const flight = word.animate(
        [
          { transform: "none", color: "#fff", offset: 0 },
          { transform: `translate(${dx}px, ${dy}px) scale(${scale})`, color: orange, offset: 1 },
        ],
        { duration: 1000, easing: EASE, fill: "forwards" },
      );
      root.querySelector<HTMLElement>(".rush-curtain-words")?.animate([{ opacity: 1 }, { opacity: 0, transform: "translateY(8px)" }], { duration: 300, easing: "ease-in", fill: "forwards" });
      ground.animate([{ clipPath: "inset(0 0 0 0)" }, { clipPath: "inset(0 0 100% 0)" }], { duration: 900, delay: 120, easing: EASE, fill: "forwards" });
      await flight.finished.catch(() => undefined);
      if (cancelled) return;
      setStage("landed");
      setCurtain(false);
    })();
    return () => { cancelled = true; timers.forEach(clearTimeout); };
  }, [intro]);

  function move(direction: -1 | 1) {
    setCurrent(index => (index + direction + frames.length) % frames.length);
  }

  return (
    <section ref={reel} className="rush-reel" aria-labelledby="rush-title" data-intro={intro ? "play" : undefined} data-stage={stage}>
      <div className="rush-reel-stage">
        {frames.map((item, index) => (
          <figure key={item.src} className="rush-frame" data-on={index === current} aria-hidden={index !== current}>
            <Image src={item.src} alt={item.alt} fill sizes="100vw" preload={index === 0} loading={index === 0 ? undefined : "eager"} fetchPriority={index === 0 ? "high" : "low"} />
          </figure>
        ))}
      </div>
      <div className="rush-reel-dim" aria-hidden="true" />
      <div className="rush-reel-controls" role="group" aria-label="Club photos">
        <button type="button" className="rush-reel-previous" aria-label="Previous photo" onClick={() => move(-1)}>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m15 6-6 6 6 6" /></svg>
        </button>
        <p className="rush-caption" aria-live="polite" aria-atomic="true">
          <span key={frame.src} className="rush-caption-frame">
            <b>{frame.title}</b>
            <span>{frame.detail}</span>
            <small className="rush-caption-count">
              <span className="sr-only">Photo </span>{current + 1} <span aria-hidden="true">/</span><span className="sr-only">of</span> {frames.length}
            </small>
          </span>
        </p>
        <button type="button" className="rush-reel-next" aria-label="Next photo" onClick={() => move(1)}>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 6 6 6-6 6" /></svg>
        </button>
      </div>
      <div className="rush-reel-title">{children}</div>
      {curtain ? (
        <div className="rush-curtain" aria-hidden="true" onAnimationEnd={event => { if (event.animationName === "rush-curtain-fallback") setCurtain(false); }}>
          <div className="rush-curtain-ground" />
          <div className="rush-curtain-center">
            <p className="rush-curtain-word rush-display">
              {"MECG".split("").map((letter, i) => <span key={letter} className="rush-curtain-letter" style={{ "--i": i } as CSSProperties}>{letter}</span>)}
              <span className="rush-curtain-letter rush-curtain-dot" style={{ "--i": 4 } as CSSProperties}>.</span>
            </p>
            <p className="rush-curtain-words">
              {WORDS.map((w, i) => <span key={w} style={{ "--i": i } as CSSProperties}><b>{w[0]}</b>{w.slice(1)}</span>)}
            </p>
          </div>
        </div>
      ) : null}
    </section>
  );
}

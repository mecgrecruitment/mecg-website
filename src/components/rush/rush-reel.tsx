"use client";

// design-owner: client:MECG because this is the MECG club website under the club's own identity

import Image from "next/image";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Curtain, runIntro } from "./rush-intro";

export type ReelFrame = { src: string; alt: string; title: string; detail: string };

declare global { interface Window { __mecgIntroPlayed?: boolean } }

// The entrance plays only when this document was loaded on this page, and only once. A client-side visit
// to /home from another page, or a return to it, skips it, so the curtain never stands between a visitor
// and the page. The server always renders the curtain; that is a full load of /home by definition.
// `route` comes from usePathname: during a client-side navigation the new page renders before
// location changes, so location would still name the page being left.
function shouldPlayIntro(route: string) {
  if (typeof window === "undefined") return true;
  if (window.__mecgIntroPlayed) return false;
  const entry = performance.getEntriesByType("navigation")[0];
  return !entry || new URL(entry.name).pathname === route;
}

const HOLD_MS = 1350;       // the word holds, fully built, until at least this long after navigation start
const TOO_LATE_MS = 2200;   // the hand-off takes about 1.7 s; past this the CSS-only fallback (at 4 s) runs instead

export default function RushReel({ frames, children }: { frames: readonly [ReelFrame, ...ReelFrame[]]; children: ReactNode }) {
  const [current, setCurrent] = useState(0);
  const route = usePathname();
  const [intro] = useState(() => shouldPlayIntro(route));
  const [curtain, setCurtain] = useState(intro);
  const [stage, setStage] = useState<"reveal" | "landed" | undefined>(undefined);
  const reel = useRef<HTMLElement>(null);
  const frame = frames[current];

  useEffect(() => {
    window.__mecgIntroPlayed = true;
    if (!intro) return;
    // Reduced motion: the curtain is display: none in CSS, so there is nothing to run.
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let cancelled = false;
    let timer = 0;
    (async () => {
      await document.fonts.ready;
      if (cancelled) return;
      // Forced colours hide the curtain too; bring the headline straight in.
      if (matchMedia("(forced-colors: active)").matches) { setStage("landed"); setCurtain(false); return; }
      const wait = HOLD_MS - performance.now();
      if (wait > 0) await new Promise(resolve => { timer = window.setTimeout(resolve, wait); });
      const root = reel.current;
      if (cancelled || !root || performance.now() > TOO_LATE_MS) return;
      // From here JavaScript owns the curtain: stop the CSS fallback so it cannot fade it mid hand-off,
      // and take the curtain down however the hand-off ends.
      const fallback = root.querySelector<HTMLElement>(".rush-curtain");
      if (fallback) fallback.style.animation = "none";
      try {
        await runIntro(root, next => { if (!cancelled) setStage(next); });
      } finally {
        if (!cancelled) { setStage("landed"); setCurtain(false); }
      }
    })();
    return () => { cancelled = true; clearTimeout(timer); };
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
      {curtain ? <Curtain onFallbackEnd={() => setCurtain(false)} /> : null}
    </section>
  );
}

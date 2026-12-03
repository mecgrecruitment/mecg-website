"use client";

// design-owner: client:MECG because this is the MECG club website under the club's own identity

import Image from "next/image";
import { useEffect, useRef, useState, type ReactNode } from "react";

export type ReelFrame = { src: string; alt: string; title: string; detail: string };

// The first screen: real chapter photos fill the viewport and change as the visitor scrolls through a
// sticky stage. Every frame is in the HTML, so the page reads and screenshots correctly without JavaScript.
export default function RushReel({ frames, children }: { frames: ReelFrame[]; children: ReactNode }) {
  const section = useRef<HTMLElement>(null);
  const [current, setCurrent] = useState(0);

  useEffect(() => {
    const el = section.current;
    if (!el) return;
    let raf = 0;
    const update = () => {
      raf = 0;
      const box = el.getBoundingClientRect();
      const travel = Math.max(1, box.height - window.innerHeight);
      const progress = Math.min(0.999, Math.max(0, -box.top / travel));
      setCurrent(Math.floor(progress * frames.length));
    };
    const onScroll = () => { if (!raf) raf = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => { window.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onScroll); cancelAnimationFrame(raf); };
  }, [frames.length]);

  const jump = (index: number) => {
    const el = section.current;
    if (!el) return;
    const travel = el.offsetHeight - window.innerHeight;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: el.offsetTop + travel * ((index + 0.5) / frames.length), behavior: reduce ? "auto" : "smooth" });
  };

  const frame = frames[current];
  return (
    <section ref={section} className="rush-reel" aria-labelledby="rush-title">
      <div className="rush-stage">
        {frames.map((item, index) => (
          <figure key={item.src} className="rush-frame" data-on={index === current}>
            <Image src={item.src} alt={item.alt} fill sizes="100vw" preload={index === 0} loading={index === 0 ? undefined : "eager"} fetchPriority={index === 0 ? "high" : "low"} />
          </figure>
        ))}
        <div className="rush-reel-meta">
          <div className="rush-dots" role="group" aria-label="Chapter photos">
            {frames.map((item, index) => (
              <button key={item.src} type="button" aria-label={`${item.title}: ${item.detail}`} aria-current={index === current} onClick={() => jump(index)} />
            ))}
          </div>
          <p className="rush-caption" aria-live="polite"><b>{frame.title}</b><span>{frame.detail}</span></p>
        </div>
        <div className="rush-reel-title">{children}</div>
      </div>
    </section>
  );
}

"use client";
// design-owner: client:MECG because this is the MECG club website under the club's own identity

import { useEffect, useRef, type ReactNode } from "react";

// Join's "Why join?" opener. While the visitor scrolls through it, the stage stays
// pinned and a small rounded window of the chapter photo opens to full bleed. The
// eased scroll position is written to --why-p (0 to 1); rush.css does the drawing.
// It only arms (data-motion) with JavaScript and without Reduce Motion, so the
// fallback is a plain full photo under the heading.
export default function RushWhyOpener({ children }: { children: ReactNode }) {
  const opener = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const element = opener.current;
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!element || query.matches) return;
    element.setAttribute("data-motion", "");
    let frame = 0;
    const update = () => {
      frame = 0;
      const box = element.getBoundingClientRect();
      const travel = box.height - window.innerHeight;
      const linear = travel > 0 ? Math.min(1, Math.max(0, -box.top / travel)) : 1;
      // The reveal finishes at 85% of the pin, then holds; smoothstep eases both ends.
      const t = Math.min(1, linear / 0.85);
      element.style.setProperty("--why-p", (t * t * (3 - 2 * t)).toFixed(4));
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    const stop = () => {
      element.removeAttribute("data-motion");
      element.style.removeProperty("--why-p");
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    query.addEventListener("change", stop, { once: true });
    return () => { stop(); if (frame) cancelAnimationFrame(frame); };
  }, []);

  return <div ref={opener} className="rush-why-opener">{children}</div>;
}

"use client";

// design-owner: client:MECG because this is the MECG club website under the club's own identity

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Plays the closing train once, when it comes into view. The markup already shows the finished state,
 * so without JavaScript or with Reduce Motion the gears simply rest in mesh.
 */
export default function TurnArrival({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node || !window.matchMedia("(prefers-reduced-motion: no-preference)").matches) return;
    node.dataset.turn = "waiting";
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      node.dataset.turn = "run";
      observer.disconnect();
    }, { threshold: 0.6, rootMargin: "0px 0px -30% 0px" });
    observer.observe(node);
    return () => { observer.disconnect(); delete node.dataset.turn; };
  }, []);
  return <div ref={ref} className="turn-train">{children}</div>;
}

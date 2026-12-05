"use client";
// design-owner: client:MECG because this is the MECG club website under the club's own identity

import { useEffect, useRef, type ReactNode } from "react";

// The rush schedule's one entrance: the top rule draws across, then each row's date
// settles and its hairline draws in, in reading order. Rows that arrive together are
// staggered; rows scrolled to later start immediately. Without JavaScript or with
// Reduce Motion the list never gets data-motion, so everything is simply there.
export default function RushEventList({ children }: { children: ReactNode }) {
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const element = list.current;
    if (!element || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver(entries => {
      let batch = 0;
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const row = entry.target as HTMLElement;
        row.style.setProperty("--rush-row-delay", `${Math.min(batch, 5) * 90 + 120}ms`);
        row.setAttribute("data-arrived", "");
        element.setAttribute("data-arrived", "");
        observer.unobserve(row);
        batch += 1;
      }
    }, { threshold: 0.2, rootMargin: "0px 0px -8% 0px" });
    // Hide rows only once the observer exists, so a failure here never leaves them invisible.
    element.setAttribute("data-motion", "");
    for (const row of element.children) observer.observe(row);
    return () => observer.disconnect();
  }, []);

  return <ol ref={list} className="rush-events">{children}</ol>;
}

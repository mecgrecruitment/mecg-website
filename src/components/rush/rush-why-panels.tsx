"use client";
// design-owner: client:MECG because this is the MECG club website under the club's own identity

import { useEffect, useRef, type ReactNode } from "react";

// The "Why join?" reasons are sticky full-screen panels. While the next panel slides up,
// this writes how much of the current one it covers to --why-cover and how far each panel
// has arrived to --why-arrive (both 0 to 1), so rush.css can sink the covered panel back
// and let the arriving panel's content settle a beat after its sheet. It only arms
// (data-motion) with JavaScript and without Reduce Motion.
export default function RushWhyPanels({ children }: { children: ReactNode }) {
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const element = list.current;
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!element || query.matches) return;
    element.setAttribute("data-motion", "");
    const panels = Array.from(element.children) as HTMLElement[];
    let frame = 0;
    const update = () => {
      frame = 0;
      const height = window.innerHeight;
      panels.forEach((panel, i) => {
        const next = panels[i + 1];
        const cover = next ? Math.min(1, Math.max(0, (height - next.getBoundingClientRect().top) / height)) : 0;
        const arrive = Math.min(1, Math.max(0, 1 - panel.getBoundingClientRect().top / height));
        panel.style.setProperty("--why-cover", cover.toFixed(4));
        panel.style.setProperty("--why-arrive", arrive.toFixed(4));
      });
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    const stop = () => {
      element.removeAttribute("data-motion");
      for (const panel of panels) { panel.style.removeProperty("--why-cover"); panel.style.removeProperty("--why-arrive"); }
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    query.addEventListener("change", stop, { once: true });
    return () => { stop(); if (frame) cancelAnimationFrame(frame); };
  }, []);

  return <ol ref={list} className="rush-why-panels">{children}</ol>;
}

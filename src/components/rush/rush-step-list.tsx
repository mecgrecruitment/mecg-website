"use client";

import { useEffect, useRef, type ReactNode } from "react";

export default function RushStepList({ children }: { children: ReactNode }) {
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    if (!list.current || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const observer = new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.setAttribute("data-arrived", "");
        observer.unobserve(entry.target);
      }
    }, { threshold: 0.25 });
    for (const step of list.current.children) observer.observe(step);
    return () => observer.disconnect();
  }, []);

  return <ol ref={list}>{children}</ol>;
}

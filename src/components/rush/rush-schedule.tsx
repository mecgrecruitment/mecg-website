"use client";

import { useEffect, useRef, type ReactNode } from "react";

export default function RushSchedule({ children }: { children: ReactNode }) {
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const schedule = list.current;
    const firstRow = schedule?.firstElementChild;
    if (!schedule || !firstRow || !("IntersectionObserver" in window)
      || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      schedule.dataset.inked = "";
      observer.disconnect();
    }, { rootMargin: "-64px 0px -48px 0px" });

    observer.observe(firstRow);
    return () => observer.disconnect();
  }, []);

  return <ol ref={list} className="rush-events" role="list">{children}</ol>;
}

"use client";
// design-owner: client:MECG because this is the club's public rush site

import { useEffect, useRef, type ReactNode } from "react";

export default function RushSchedule({ children }: { children: ReactNode }) {
  const list = useRef<HTMLOListElement>(null);

  useEffect(() => {
    const schedule = list.current;
    if (!schedule || !("IntersectionObserver" in window)
      || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    const rows = schedule.querySelectorAll<HTMLElement>(":scope > li");
    // Rows start hidden only once this runs, so without JS they always show.
    schedule.dataset.reveal = "";
    const observer = new IntersectionObserver((entries) => {
      const arriving = entries.filter(entry => entry.isIntersecting);
      arriving.forEach(({ target }, index) => {
        if (!(target instanceof HTMLLIElement)) return;
        const row = target;
        if (row === rows[0]) schedule.dataset.inked = "";
        row.style.setProperty("--rush-date-delay", `${Math.min(index, 4) * 85}ms`);
        row.dataset.revealed = "";
        observer.unobserve(row);
      });
    }, { rootMargin: "-64px 0px -24px 0px", threshold: 0.15 });

    rows.forEach(row => observer.observe(row));
    return () => observer.disconnect();
  }, []);

  return <ol ref={list} className="rush-events" role="list">{children}</ol>;
}

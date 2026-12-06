"use client";
// design-owner: client:MECG because this is the club's public rush site

import { useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";

const REDUCED = "(prefers-reduced-motion: reduce)";
const subscribeMotion = (notify: () => void) => {
  const query = window.matchMedia(REDUCED);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
};
const motionAllowed = () => !window.matchMedia(REDUCED).matches;
// The server renders the plain list, which is also what no-JS and
// reduced-motion visitors keep.
const serverMotion = () => false;

// The line reaches whatever sits at this height of the window.
const READ_LINE = 0.6;

/**
 * Rush dates as a linked timeline. A line joins the date stamps, and an orange
 * fill runs down it as the page scrolls. When the fill reaches a date, that
 * row is revealed once: the stamp flips in and the details rise. The list
 * writes --rush-spine-start and --rush-spine-length (stamp centre to stamp
 * centre) and --rush-fill (0 to 1).
 */
export default function RushSchedule({ children }: { children: ReactNode }) {
  const list = useRef<HTMLOListElement>(null);
  const timeline = useSyncExternalStore(subscribeMotion, motionAllowed, serverMotion);

  useEffect(() => {
    const ol = list.current;
    if (!timeline || !ol) return;
    const rows = [...ol.querySelectorAll<HTMLElement>(":scope > li")];
    const stamps = rows.map(row => row.querySelector<HTMLElement>(".rush-event-date time") ?? row);
    let frame = 0;

    const update = () => {
      frame = 0;
      const box = ol.getBoundingClientRect();
      const centres = stamps.map(stamp => { const r = stamp.getBoundingClientRect(); return r.top + r.height / 2; });
      const start = centres[0] - box.top;
      const length = Math.max(0, centres[centres.length - 1] - centres[0]);
      ol.style.setProperty("--rush-spine-start", `${start.toFixed(1)}px`);
      ol.style.setProperty("--rush-spine-length", `${length.toFixed(1)}px`);
      const reach = window.innerHeight * READ_LINE;
      const fill = length > 0 ? Math.min(1, Math.max(0, (reach - centres[0]) / length)) : 1;
      ol.style.setProperty("--rush-fill", fill.toFixed(4));
      let current = -1;
      centres.forEach((centre, index) => {
        if (centre <= reach + 1) {
          current = index;
          rows[index].dataset.revealed = "";
        }
      });
      rows.forEach((row, index) => row.toggleAttribute("data-reached", index === current));
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };

    // A keyboard user reaching a row's link counts as reaching that date.
    const focus = (event: FocusEvent) => {
      const row = (event.target as Element | null)?.closest("li");
      if (row && rows.includes(row as HTMLElement)) (row as HTMLElement).dataset.revealed = "";
    };

    update();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    ol.addEventListener("focusin", focus);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      ol.removeEventListener("focusin", focus);
      ["--rush-spine-start", "--rush-spine-length", "--rush-fill"].forEach(name => ol.style.removeProperty(name));
      rows.forEach(row => { delete row.dataset.revealed; row.removeAttribute("data-reached"); });
    };
  }, [timeline]);

  return <ol ref={list} className="rush-events" role="list" data-timeline={timeline ? "" : undefined}>{children}</ol>;
}

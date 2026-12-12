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
    const stamps = rows.map(row => row.querySelector<HTMLElement>(".rush-event-date") ?? row);
    // A day can have several events. Its link targets the first one.
    const links = [...(ol.parentElement?.querySelectorAll<HTMLAnchorElement>(".rush-month a") ?? [])];
    const byId = new Map(links.map(link => [link.hash.slice(1), link]));
    let day: HTMLAnchorElement | undefined;
    const dates = rows.map(row => {
      day = byId.get(row.id) ?? day;
      return day;
    });
    let activeDate: HTMLAnchorElement | undefined;
    let frame = 0;

    // Cache the stationary wrappers, not the animated faces of the stamps.
    // Scrolling only changes the list's position relative to the viewport.
    let centres: number[] = [];
    let lastRow = -1;
    let lastFill = "";
    const update = () => {
      frame = 0;
      const reach = window.innerHeight * READ_LINE - ol.getBoundingClientRect().top;
      const length = centres[centres.length - 1] - centres[0];
      const fill = length > 0 ? Math.min(1, Math.max(0, (reach - centres[0]) / length)) : 1;
      const value = fill.toFixed(4);
      if (value !== lastFill) {
        lastFill = value;
        ol.style.setProperty("--rush-fill", value);
      }
      const current = centres.findLastIndex(centre => centre <= reach + 1);
      if (lastRow === current) return;
      for (let i = lastRow + 1; i <= current; i++) rows[i].dataset.revealed = "";
      rows[lastRow]?.removeAttribute("data-reached");
      rows[current]?.setAttribute("data-reached", "");
      lastRow = current;
      if (activeDate !== dates[current]) {
        activeDate?.removeAttribute("data-reached");
        activeDate = dates[current];
        activeDate?.setAttribute("data-reached", "");
      }
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };
    const measure = () => {
      const top = ol.getBoundingClientRect().top;
      centres = stamps.map(stamp => {
        const rect = stamp.getBoundingClientRect();
        return rect.top + rect.height / 2 - top;
      });
      ol.style.setProperty("--rush-spine-start", `${centres[0].toFixed(1)}px`);
      ol.style.setProperty("--rush-spine-length", `${(centres[centres.length - 1] - centres[0]).toFixed(1)}px`);
      schedule();
    };

    // A keyboard user reaching a row's link counts as reaching that date.
    const focus = (event: FocusEvent) => {
      const row = (event.target as Element | null)?.closest("li");
      if (row && rows.includes(row as HTMLElement)) (row as HTMLElement).dataset.revealed = "";
    };

    const resize = new ResizeObserver(measure);
    rows.forEach(row => resize.observe(row));
    measure();
    const visibility = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) window.addEventListener("scroll", schedule, { passive: true });
      else window.removeEventListener("scroll", schedule);
      schedule();
    }, { rootMargin: "25% 0px" });
    visibility.observe(ol);
    window.addEventListener("resize", schedule);
    ol.addEventListener("focusin", focus);
    return () => {
      visibility.disconnect();
      resize.disconnect();
      cancelAnimationFrame(frame);
      activeDate?.removeAttribute("data-reached");
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      ol.removeEventListener("focusin", focus);
      ["--rush-spine-start", "--rush-spine-length", "--rush-fill"].forEach(name => ol.style.removeProperty(name));
      rows.forEach(row => { delete row.dataset.revealed; row.removeAttribute("data-reached"); });
    };
  }, [timeline]);

  return <ol ref={list} className="rush-events" role="list" data-timeline={timeline ? "" : undefined}>{children}</ol>;
}

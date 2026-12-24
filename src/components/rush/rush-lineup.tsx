"use client";
// design-owner: client:MECG because this is the club's public rush site

import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { SoloGear } from "./gear-train";
import { LAG_MS, SCENE_QUERY, clamp, glide, mix } from "@/lib/scroll-motion";

/** The same query arms the scene in rush.css. Everyone else gets the plain lineup, one date under the next. */
const LINEUP_QUERY = SCENE_QUERY.replace("(min-height: 600px)", "(min-height: 600px) and (min-width: 901px)");
// Share of each scroll step spent holding on a date.
const REST = 0.4;

/**
 * Every rush date stands on one line. The page's own scroll moves the emphasis along it: the date in focus swells and
 * shows its place and calendar button, the rest stay readable beside it, and a logo gear rolls along behind.
 * --a is how much a date is in focus (0 to 1); --b is how much of that focus sits on the dates before it.
 */
export default function RushLineup({ count, heading, children }: { count: number; heading: ReactNode; children: ReactNode }) {
  // Each resting date takes this share of the line; the date in focus takes what is left.
  const rest = Math.min(0.26, 0.54 / Math.max(1, count - 1));
  const track = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const behind = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const [root, ol, roller] = [track.current, list.current, behind.current];
    if (!root || !ol || !roller || count < 2) return;
    const query = window.matchMedia(LINEUP_QUERY);
    const rows = [...ol.querySelectorAll<HTMLElement>(":scope > li")];
    const last = rows.length - 1;
    let frame = 0;
    let near = false;
    let then = 0;
    let at = Number.NaN;

    const travel = () => root.offsetHeight - window.innerHeight;
    const wanted = () => clamp(-root.getBoundingClientRect().top / Math.max(1, travel())) * last;
    const paint = (now: number) => {
      frame = 0;
      if (!query.matches) return;
      const elapsed = then ? Math.min(64, now - then) : 16;
      const target = wanted();
      at = Number.isNaN(at) ? target : mix(at, target, 1 - Math.exp(-elapsed / LAG_MS));
      const settled = Math.abs(target - at) < 0.001;
      if (settled) at = target;
      const position = glide(at, REST);
      rows.forEach((row, index) => {
        row.style.setProperty("--a", clamp(1 - Math.abs(position - index)).toFixed(4));
        row.style.setProperty("--b", clamp(index - position).toFixed(4));
        row.toggleAttribute("data-current", index === Math.round(position));
      });
      // The gear rolls along the line without slipping: it turns by the distance it covers over its radius.
      const covered = position * rest * ol.offsetWidth;
      roller.style.transform = `translateX(${covered.toFixed(1)}px)`;
      const gear = roller.firstElementChild as SVGElement;
      gear.style.transform = `rotate(${(covered / Math.max(1, roller.offsetWidth / 2)).toFixed(4)}rad)`;
      // Nothing runs while the page is still.
      if (near && !settled) { then = now; frame = requestAnimationFrame(paint); } else then = 0;
    };
    const wake = () => { if (near && !frame && query.matches) frame = requestAnimationFrame(paint); };
    const goTo = (index: number, behavior: ScrollBehavior) => {
      window.scrollTo({ top: window.scrollY + root.getBoundingClientRect().top + travel() * index / last, behavior });
    };
    const rowOf = (target: EventTarget | null) => rows.findIndex(row => row.contains(target as Node));
    const click = (event: MouseEvent) => {
      if (!query.matches || (event.target as Element).closest("a")) return;
      const index = rowOf(event.target);
      if (index >= 0) goTo(index, "smooth");
    };
    // Tabbing to a date's calendar link brings that date into focus.
    const focus = (event: FocusEvent) => {
      if (!query.matches) return;
      const index = rowOf(event.target);
      if (index >= 0 && index !== Math.round(wanted())) goTo(index, "instant");
    };
    const observer = new IntersectionObserver(([entry]) => { near = entry.isIntersecting; wake(); }, { rootMargin: "160px 0px" });

    observer.observe(root);
    window.addEventListener("scroll", wake, { passive: true });
    window.addEventListener("resize", wake);
    query.addEventListener("change", wake);
    ol.addEventListener("click", click);
    ol.addEventListener("focusin", focus);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener("scroll", wake);
      window.removeEventListener("resize", wake);
      query.removeEventListener("change", wake);
      ol.removeEventListener("click", click);
      ol.removeEventListener("focusin", focus);
    };
  }, [count, rest]);

  return (
    <div ref={track} className="rush-lineup" style={{ "--n": count, "--rest": rest } as CSSProperties}>
      <div className="rush-lineup-stage">
        <div ref={behind} className="rush-lineup-behind" aria-hidden="true"><SoloGear size={3} className="rush-lineup-gear" /></div>
        {heading}
        <ol ref={list} className="rush-events" role="list">{children}</ol>
      </div>
    </div>
  );
}

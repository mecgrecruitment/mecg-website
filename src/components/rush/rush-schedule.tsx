"use client";
// design-owner: client:MECG because this is the club's public rush site

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

export type RushStop = { id: string; name: string; day: string; month: string };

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

// How long each event rests in the centre, as a share of its scroll step.
// The rest of the step is one continuous handoff: the outgoing event lifts
// away while the next one is already rising into its place.
const REST = 0.22;

/** Scroll position (in events) eased so it rests on each event and glides between them. */
function glide(position: number) {
  const base = Math.floor(position);
  const t = Math.min(1, Math.max(0, (position - base - REST / 2) / (1 - REST)));
  return base + t * t * t * (t * (t * 6 - 15) + 10);
}

/**
 * Rush dates as a pinned showcase: the stage sticks to the viewport while the
 * section scrolls past, and each event takes the centre in turn. Rows get
 * --rush-stop (0 = centred, -1 = gone below, 1 = gone above) and
 * --rush-stop-fade, and the CSS moves each layer by a different amount.
 */
export default function RushSchedule({ stops, head, children }: { stops: readonly RushStop[]; head?: ReactNode; children: ReactNode }) {
  const shell = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const motion = useSyncExternalStore(subscribeMotion, motionAllowed, serverMotion);
  const showcase = motion && stops.length > 1;
  const [active, setActive] = useState(0);

  useEffect(() => {
    const root = shell.current;
    const ol = list.current;
    if (!showcase || !root || !ol) return;
    const rows = [...ol.querySelectorAll<HTMLElement>(":scope > li")];
    const last = rows.length - 1;
    let frame = 0;

    const update = () => {
      frame = 0;
      const box = root.getBoundingClientRect();
      const travel = box.height - window.innerHeight;
      const progress = travel > 0 ? Math.min(1, Math.max(0, -box.top / travel)) : 0;
      const position = glide(progress * last);
      const current = Math.round(position);
      rows.forEach((row, index) => {
        const stop = Math.max(-1.5, Math.min(1.5, position - index));
        // The next event rides right below the current one and brightens as it rises.
        const fade = Math.max(0, 1 - Math.abs(stop) * 0.9);
        row.style.setProperty("--rush-stop", stop.toFixed(4));
        row.style.setProperty("--rush-stop-fade", (fade * fade * (3 - 2 * fade)).toFixed(4));
        row.toggleAttribute("data-current", index === current);
      });
      root.style.setProperty("--rush-progress", progress.toFixed(4));
      setActive(current);
    };
    const schedule = () => { if (!frame) frame = requestAnimationFrame(update); };

    // Keyboard users tabbing to a hidden event's link bring that event forward.
    const focus = (event: FocusEvent) => {
      const row = (event.target as Element | null)?.closest("li");
      const index = row ? rows.indexOf(row as HTMLElement) : -1;
      if (index >= 0) scrollToStop(root, index, last, "instant");
    };

    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    ol.addEventListener("focusin", focus);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      ol.removeEventListener("focusin", focus);
      rows.forEach(row => {
        row.style.removeProperty("--rush-stop");
        row.style.removeProperty("--rush-stop-fade");
        row.removeAttribute("data-current");
      });
      root.style.removeProperty("--rush-progress");
    };
  }, [showcase]);

  return (
    <div
      ref={shell}
      className="rush-showcase"
      data-on={showcase ? "" : undefined}
      style={{ "--rush-stops": stops.length } as React.CSSProperties}
    >
      <div className="rush-showcase-stage">
        {head}
        <ol ref={list} className="rush-events" role="list">{children}</ol>
        {showcase ? (
          <nav className="rush-showcase-rail" aria-label="Rush dates">
            <p className="rush-showcase-count" aria-hidden="true">
              {String(active + 1).padStart(2, "0")}<span> / {String(stops.length).padStart(2, "0")}</span>
            </p>
            <span className="rush-showcase-meter" aria-hidden="true"><span /></span>
            <ol role="list">
              {stops.map((stop, index) => (
                <li key={stop.id}>
                  <button
                    type="button"
                    aria-current={index === active ? "step" : undefined}
                    onClick={() => shell.current && scrollToStop(shell.current, index, stops.length - 1, "smooth")}
                  >
                    <span className="rush-showcase-day">{stop.day}</span>
                    <span className="rush-showcase-month">{stop.month}</span>
                    <span className="sr-only">: {stop.name}</span>
                  </button>
                </li>
              ))}
            </ol>
          </nav>
        ) : null}
      </div>
    </div>
  );
}

function scrollToStop(root: HTMLElement, index: number, last: number, behavior: ScrollBehavior) {
  const travel = root.offsetHeight - window.innerHeight;
  const top = root.getBoundingClientRect().top + window.scrollY;
  window.scrollTo({ top: top + (last > 0 ? (index / last) * travel : 0), behavior });
}

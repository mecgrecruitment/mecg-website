"use client";
// design-owner: client:MECG because this is the club's public rush site

import Image from "next/image";
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type Ref } from "react";
import { GEARS_VIEWBOX, LARGE_GEAR, SMALL_GEAR } from "./mecg-gears";

// Pinning needs room and motion. Phones, short windows, Reduce Motion and
// no-JS visitors keep the plain list, which carries the same words.
const ARM = "(prefers-reduced-motion: no-preference) and (min-width: 901px) and (min-height: 560px)";
const subscribeArm = (notify: () => void) => {
  const query = window.matchMedia(ARM);
  query.addEventListener("change", notify);
  return () => query.removeEventListener("change", notify);
};
const armed = () => window.matchMedia(ARM).matches;
const serverArmed = () => false;

// The large gear follows the small one at the inverse tooth ratio.
const SMALL_TURN = 540;
const ENTER_TURN = 150;
const EXIT_TURN = 90;
const SPARK_INTERVAL = 2 * 360 / SMALL_GEAR.teeth;
// Share of the turn that follows the scroll evenly. The rest follows the traits,
// so the gears creep while a trait rests and run while the next one comes in.
const CREEP = 0.3;

// Each trait rests in the centre for this share of its scroll step, then
// glides to the next, so a slow scroll settles on one trait at a time.
const REST = 0.3;
function glide(position: number) {
  const base = Math.floor(position);
  const t = Math.min(1, Math.max(0, (position - base - REST / 2) / (1 - REST)));
  return base + t * t * t * (t * (t * 6 - 15) + 10);
}
const clamp = (n: number) => Math.min(1, Math.max(0, n));
const smooth = (from: number, to: number, n: number) => {
  const t = clamp((n - from) / (to - from));
  return t * t * (3 - 2 * t);
};

// A dial around the large gear, on the side away from the small one: one tick per
// trait, and a line that runs from the first tick to the current one.
const DIAL_RADIUS = LARGE_GEAR.tip + 7;
const DIAL_MID = Math.atan2(LARGE_GEAR.cy - SMALL_GEAR.cy, LARGE_GEAR.cx - SMALL_GEAR.cx);
const DIAL_SPAN = (150 * Math.PI) / 180;
const dialPoint = (share: number, radius: number) => {
  const angle = DIAL_MID + (0.5 - share) * DIAL_SPAN;
  return [LARGE_GEAR.cx + radius * Math.cos(angle), LARGE_GEAR.cy + radius * Math.sin(angle)] as const;
};
const DIAL_ARC = (() => {
  const [x0, y0] = dialPoint(0, DIAL_RADIUS);
  const [x1, y1] = dialPoint(1, DIAL_RADIUS);
  return `M${x0.toFixed(2)},${y0.toFixed(2)}A${DIAL_RADIUS.toFixed(2)},${DIAL_RADIUS.toFixed(2)} 0 0,0 ${x1.toFixed(2)},${y1.toFixed(2)}`;
})();

// Place the spark origin where the two pitch circles meet.
const MESH_X = LARGE_GEAR.cx - LARGE_GEAR.pitch * Math.cos(DIAL_MID);
const MESH_Y = LARGE_GEAR.cy - LARGE_GEAR.pitch * Math.sin(DIAL_MID);

function Gears({ stops, active, sparks }: { stops: number; active: number; sparks: Ref<SVGGElement> }) {
  const gear = (g: typeof SMALL_GEAR | typeof LARGE_GEAR, className: string) => (
    <g className={className} style={{ transformOrigin: `${g.cx}px ${g.cy}px` }}>
      <path d={g.body} fillRule="evenodd" />
      <path d={g.ring} fillRule="evenodd" />
    </g>
  );
  return (
    <svg className="rush-look-gears" viewBox={GEARS_VIEWBOX} aria-hidden="true" focusable="false">
      <g className="rush-look-dial">
        <path d={DIAL_ARC} />
        <path d={DIAL_ARC} pathLength={1} />
        {Array.from({ length: stops }, (_, index) => {
          const share = stops > 1 ? index / (stops - 1) : 0;
          const [x1, y1] = dialPoint(share, DIAL_RADIUS - 1.6);
          const [x2, y2] = dialPoint(share, DIAL_RADIUS + 1.6);
          return <line key={index} x1={x1} y1={y1} x2={x2} y2={y2} data-lit={index <= active ? "" : undefined} data-current={index === active ? "" : undefined} />;
        })}
      </g>
      {gear(LARGE_GEAR, "rush-look-gear-large")}
      {gear(SMALL_GEAR, "rush-look-gear-small")}
      <g transform={`translate(${MESH_X},${MESH_Y})`}>
        <g ref={sparks} className="rush-look-sparks">
          <path d="M9 5l10 6m-10 1 7 10m0-8 11 9m-30-29-5-7" />
          <path d="M14 7l7 3m-10 8 4 5" />
          <circle cx="0" cy="0" r="1.6" />
          <circle cx="28" cy="17" r="0.55" />
          <circle cx="-9" cy="-11" r="0.45" />
        </g>
      </g>
    </svg>
  );
}

const VARS = ["--look-dial", "--look-turn", "--look-turn-large", "--look-light-x", "--look-in", "--look-title-out"];

export default function LookFor({ traits }: { traits: readonly (readonly [string, string])[] }) {
  const section = useRef<HTMLElement>(null);
  const shell = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const sparkFan = useRef<SVGGElement>(null);
  const on = useSyncExternalStore(subscribeArm, armed, serverArmed) && traits.length > 1;
  const [active, setActive] = useState(0);

  useEffect(() => {
    const host = section.current;
    const root = shell.current;
    const title = heading.current;
    const ol = list.current;
    const sparks = sparkFan.current;
    if (!on || !host || !root || !title || !ol || !sparks) return;
    const rows = [...ol.querySelectorAll<HTMLElement>(":scope > li")];
    const last = rows.length - 1;
    let frame = 0;
    let near = false;
    let stick = Number.NaN;
    let sparkStep: number | undefined;
    let burst: Animation | undefined;

    const update = () => {
      frame = 0;
      const view = window.innerHeight;
      const box = root.getBoundingClientRect();
      if (Number.isNaN(stick)) stick = Number.parseFloat(getComputedStyle(title).top) || 0;
      const titleBox = title.getBoundingClientRect();

      const travel = box.height - view;
      const progress = travel > 0 ? clamp(-box.top / travel) : 0;
      const enter = clamp(1 - box.top / view); // the stage rising from the bottom edge to pinned
      const exit = clamp(1 - box.bottom / view); // and leaving through the top
      const position = glide(progress * last);
      const run = CREEP * progress + (1 - CREEP) * (position / last);
      const turn = (enter - 1) * ENTER_TURN + run * SMALL_TURN + exit * EXIT_TURN;
      const reveal = smooth(0.26, 0.91, enter);
      const nextSpark = Math.floor(turn / SPARK_INTERVAL);
      if (sparkStep !== undefined && nextSpark !== sparkStep && reveal > 0.75 && exit < 0.45) {
        burst?.cancel();
        burst = sparks.animate([
          { opacity: 0, transform: "scale(0.24)" },
          { opacity: 1, transform: "scale(0.65)", offset: 0.16 },
          { opacity: 0, transform: "scale(1.65)" },
        ], { duration: 380, easing: "ease-out" });
      }
      sparkStep = nextSpark;
      host.style.setProperty("--look-dial", (position / last).toFixed(4));
      host.style.setProperty("--look-turn", `${turn.toFixed(2)}deg`);
      host.style.setProperty("--look-turn-large", `${(-turn * SMALL_GEAR.teeth / LARGE_GEAR.teeth).toFixed(2)}deg`);
      host.style.setProperty("--look-light-x", `${(turn / SMALL_TURN * 12 - 6).toFixed(2)}%`);
      host.style.setProperty("--look-in", reveal.toFixed(4));
      host.style.setProperty("--look-title-out", clamp((stick - titleBox.top) / titleBox.height).toFixed(4));
      rows.forEach((row, index) => {
        const offset = Math.max(-2, Math.min(2, index - position));
        row.style.setProperty("--look-offset", offset.toFixed(4));
        row.style.setProperty("--look-distance", Math.abs(offset).toFixed(4));
      });
      setActive(Math.round(position));
    };
    const request = () => { if (near && !frame) frame = requestAnimationFrame(update); };
    const resize = () => { stick = Number.NaN; request(); };
    const observer = new IntersectionObserver(([entry]) => {
      near = entry.isIntersecting;
      request();
    }, { rootMargin: "120px 0px" });
    observer.observe(root);
    update();
    window.addEventListener("scroll", request, { passive: true });
    window.addEventListener("resize", resize);
    return () => {
      cancelAnimationFrame(frame);
      burst?.cancel();
      observer.disconnect();
      window.removeEventListener("scroll", request);
      window.removeEventListener("resize", resize);
      VARS.forEach(name => host.style.removeProperty(name));
      rows.forEach(row => { row.style.removeProperty("--look-offset"); row.style.removeProperty("--look-distance"); });
    };
  }, [on, traits]);

  return (
    <section ref={section} id="what-we-look-for" className="rush-look" aria-labelledby="look-title" data-on={on ? "" : undefined}>
      {/* The heading starts on the photo and, while you scroll, holds its place until the navy band under it carries it off. */}
      <div className="rush-look-open">
        <div className="rush-look-hero">
          <Image src="/mecg/rush/retreat-lake.jpg" alt="The club together on a lake beach on a fall retreat" fill sizes="100vw" />
        </div>
        <div className="rush-look-intro">
          <p>Every round of rush comes back to the same four things. None of them takes consulting experience.</p>
        </div>
        <header className="rush-look-title">
          <h2 ref={heading} id="look-title" className="rush-display">What We <span>Look For</span></h2>
        </header>
      </div>
      <div ref={shell} className="rush-look-scroll" data-on={on ? "" : undefined} style={{ "--look-stops": traits.length } as CSSProperties}>
        <div className="rush-look-stage">
          <div className="rush-look-mechanism">
            <p className="rush-look-label">How we evaluate</p>
            <Gears stops={traits.length} active={on ? active : -1} sparks={sparkFan} />
          </div>
          <ol ref={list}>
            {traits.map(([title, copy], index) => (
              <li key={title} data-current={on && index === active ? "" : undefined}>
                <h3 className="rush-display">{title}</h3>
                <p>{copy}</p>
              </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

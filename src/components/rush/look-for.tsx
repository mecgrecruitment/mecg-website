"use client";
// design-owner: client:MECG because this is the club's public rush site

import Image from "next/image";
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react";
import { LARGE_GEAR, SMALL_GEAR } from "./mecg-gears";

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

// The small gear turns this far over the whole section; the large one follows
// at the inverse tooth ratio so the two stay meshed.
const SMALL_TURN = 540;

// Each trait rests in the centre for this share of its scroll step, then
// glides to the next, so a slow scroll settles on one trait at a time.
const REST = 0.3;
function glide(position: number) {
  const base = Math.floor(position);
  const t = Math.min(1, Math.max(0, (position - base - REST / 2) / (1 - REST)));
  return base + t * t * t * (t * (t * 6 - 15) + 10);
}

function Gears() {
  const gear = (g: typeof SMALL_GEAR | typeof LARGE_GEAR, className: string) => (
    <g className={className} style={{ transformOrigin: `${g.cx}px ${g.cy}px` }}>
      <path d={g.body} />
      <path d={g.ring} />
    </g>
  );
  return (
    <svg className="rush-look-gears" viewBox="-2 -2 96 102" aria-hidden="true" focusable="false">
      {gear(LARGE_GEAR, "rush-look-gear-large")}
      {gear(SMALL_GEAR, "rush-look-gear-small")}
    </svg>
  );
}

const INTRO = "Every round of rush comes back to the same four things. None of them takes consulting experience.";

// Flies copies of the heading and intro from their places on the photo to the top of
// the trait stage, above its divider, arriving as the stage pins. The copies live in
// the sticky stage, so after they land the browser holds them still with no script.
function flyHeader(from: { title: HTMLElement; intro: HTMLElement }, to: { title: HTMLElement; intro: HTMLElement }, shell: HTMLElement, list: HTMLElement) {
  const section = shell.parentElement!;
  const stage = to.title.parentElement!;
  const stageLeft = stage.getBoundingClientRect().left;
  const sectionTop = section.getBoundingClientRect().top;
  const runway = shell.getBoundingClientRect().top - sectionTop;
  const scrolled = -sectionTop;
  const t = Math.min(1, Math.max(0, scrolled / runway));
  const eased = t * t * (3 - 2 * t);

  const title = from.title.getBoundingClientRect();
  const intro = from.intro.getBoundingClientRect();
  // The list starts at the divider.
  const divider = list.offsetTop;
  const header = parseFloat(getComputedStyle(stage).getPropertyValue("--site-header-height"));
  const gap = Math.max(24, window.innerHeight * 0.07);
  const scale = Math.min(1, (divider - header - gap - 16) / title.height);
  const bottom = divider - gap;

  const place = (flyer: HTMLElement, box: DOMRect, left: number, top: number, endScale: number) => {
    const fromTop = box.top - sectionTop;
    // Before the stage pins it is still moving up the screen, so cancel that out.
    const y = scrolled >= runway ? 0
      : scrolled <= 0 ? fromTop - runway - top
      : fromTop + (top - fromTop) * eased - (runway - scrolled) - top;
    const x = (box.left - stageLeft - left) * (1 - eased);
    flyer.style.width = `${box.width}px`;
    flyer.style.left = `${left}px`;
    flyer.style.top = `${top}px`;
    flyer.style.transform = `translate(${x}px, ${y}px) scale(${1 + (endScale - 1) * eased})`;
  };
  place(to.title, title, list.getBoundingClientRect().left - stageLeft, bottom - title.height * scale, scale);
  // The intro's foot lines up with the heading's.
  place(to.intro, intro, intro.left - stageLeft, bottom - intro.height, 1);
}

export default function LookFor({ traits }: { traits: readonly (readonly [string, string])[] }) {
  const shell = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLOListElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const intro = useRef<HTMLParagraphElement>(null);
  const flyingTitle = useRef<HTMLParagraphElement>(null);
  const flyingIntro = useRef<HTMLParagraphElement>(null);
  const on = useSyncExternalStore(subscribeArm, armed, serverArmed) && traits.length > 1;
  const [active, setActive] = useState(0);

  useEffect(() => {
    const root = shell.current;
    const ol = list.current;
    if (!on || !root || !ol) return;
    const rows = [...ol.querySelectorAll<HTMLElement>(":scope > li")];
    const last = rows.length - 1;
    let frame = 0;

    const update = () => {
      frame = 0;
      const box = root.getBoundingClientRect();
      const travel = box.height - window.innerHeight;
      const progress = travel > 0 ? Math.min(1, Math.max(0, -box.top / travel)) : 0;
      const position = glide(progress * last);
      root.style.setProperty("--look-position", position.toFixed(4));
      root.style.setProperty("--look-turn", `${(progress * SMALL_TURN).toFixed(2)}deg`);
      root.style.setProperty("--look-turn-large", `${(-progress * SMALL_TURN * SMALL_GEAR.teeth / LARGE_GEAR.teeth).toFixed(2)}deg`);
      rows.forEach((row, index) => {
        const offset = Math.max(-2, Math.min(2, index - position));
        row.style.setProperty("--look-offset", offset.toFixed(4));
        row.style.setProperty("--look-distance", Math.abs(offset).toFixed(4));
      });
      setActive(Math.round(position));
      if (title.current && intro.current && flyingTitle.current && flyingIntro.current) {
        flyHeader({ title: title.current, intro: intro.current }, { title: flyingTitle.current, intro: flyingIntro.current }, root, ol);
      }
    };
    const request = () => { if (!frame) frame = requestAnimationFrame(update); };
    update();
    window.addEventListener("scroll", request, { passive: true });
    window.addEventListener("resize", request);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", request);
      window.removeEventListener("resize", request);
      root.style.removeProperty("--look-position");
      root.style.removeProperty("--look-turn");
      root.style.removeProperty("--look-turn-large");
      rows.forEach(row => { row.style.removeProperty("--look-offset"); row.style.removeProperty("--look-distance"); });
    };
  }, [on]);

  return (
    <section id="what-we-look-for" className="rush-look" aria-labelledby="look-title" data-on={on ? "" : undefined}>
      <header className="rush-look-hero">
        <Image src="/mecg/rush/retreat-lake.jpg" alt="The club together on a lake beach on a fall retreat" fill sizes="100vw" />
        <p ref={intro}>{INTRO}</p>
        <h2 ref={title} id="look-title" className="rush-display">What We <span>Look For</span></h2>
      </header>
      <div ref={shell} className="rush-look-scroll" data-on={on ? "" : undefined} style={{ "--look-stops": traits.length } as CSSProperties}>
        <div className="rush-look-stage">
          <p className="rush-look-label">How we evaluate</p>
          <Gears />
          {on && <>
            <p ref={flyingTitle} className="rush-display rush-look-flyer" aria-hidden="true">What We <span>Look For</span></p>
            <p ref={flyingIntro} className="rush-look-flyer-intro" aria-hidden="true">{INTRO}</p>
          </>}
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

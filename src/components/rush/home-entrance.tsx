"use client";

import { useEffect, useLayoutEffect, useRef } from "react";
import { PeriodGear } from "./gear-train";

const FLIGHT_MS = 680;
const LATEST_HANDOFF_MS = 930;
const FLIGHT_EASE = "cubic-bezier(0.38, 0.005, 0.215, 1)";
let hasVisitedHome = false;

function isDirectHomeEntry() {
  const [navigation] = performance.getEntriesByType("navigation");
  return navigation instanceof PerformanceNavigationTiming
    && navigation.type !== "back_forward"
    && new URL(navigation.name).pathname === location.pathname
    && !location.hash
    && window.scrollY === 0;
}

export default function HomeEntrance() {
  const overlay = useRef<HTMLDivElement>(null);
  const mark = useRef<HTMLSpanElement>(null);
  const subtitle = useRef<HTMLParagraphElement>(null);
  const firstVisit = useRef<boolean | null>(null);

  useLayoutEffect(() => {
    const layer = overlay.current;
    if (!layer) return;
    firstVisit.current ??= !hasVisitedHome;
    hasVisitedHome = true;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (!firstVisit.current || !isDirectHomeEntry() || reducedMotion || document.hidden) layer.hidden = true;
  }, []);

  useEffect(() => {
    const layer = overlay.current;
    const word = mark.current;
    const name = subtitle.current;
    const reel = layer?.parentElement;
    const target = reel?.querySelector<HTMLElement>(".rush-reel-title .rush-hot");
    const photo = reel?.querySelector<HTMLElement>(".rush-reel-stage");
    const image = photo?.querySelector("img");
    const navy = layer?.querySelector<HTMLElement>(".rush-home-intro-ground");
    if (!layer || layer.hidden || !word || !name || !target || !photo || !image || !navy) return;
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");

    const controller = new AbortController();
    const animations: Animation[] = [];
    let fallback: Animation | undefined;
    let timeout: number | undefined;
    const finish = () => {
      controller.abort();
      window.clearTimeout(timeout);
      // Drop the overlay and return the real headline before cancelling filled animations.
      layer.hidden = true;
      delete layer.dataset.flight;
      animations.forEach(animation => animation.cancel());
    };

    const { signal } = controller;
    for (const event of ["pointerdown", "focusin", "keydown", "scroll", "resize", "pagehide"]) {
      window.addEventListener(event, finish, { signal, passive: true, capture: true });
    }
    preference.addEventListener("change", finish, { signal });
    layer.addEventListener("animationend", event => {
      if (event.animationName === "rush-home-intro-fallback") finish();
    }, { signal });

    const handoff = async () => {
      const deadline = layer.getAnimations().find(animation => animation instanceof CSSAnimation
        && animation.animationName === "rush-home-intro-fallback");
      if (!deadline) {
        finish();
        return;
      }
      fallback = deadline;

      const [photoReady] = await Promise.all([
        image.decode().then(() => true, () => false),
        document.fonts.ready,
        ...word.getAnimations().map(animation => animation.finished.catch(() => undefined)),
      ]);
      if (signal.aborted) return;
      const elapsed = deadline.currentTime;
      if (!photoReady || typeof elapsed !== "number" || elapsed > LATEST_HANDOFF_MS || window.scrollY !== 0) {
        finish();
        return;
      }

      // Both words use the same face and leading. Read their final boxes once, then animate on the compositor.
      const from = word.getBoundingClientRect();
      const to = target.getBoundingClientRect();
      if (!from.width || !to.width || !from.height || !to.height) {
        finish();
        return;
      }
      const x = to.left + to.width / 2 - (from.left + from.width / 2);
      const y = to.top + to.height / 2 - (from.top + from.height / 2);
      const scaleX = to.width / from.width;
      const scaleY = to.height / from.height;
      const orange = getComputedStyle(target).color;
      deadline.pause();
      layer.dataset.flight = "";
      timeout = window.setTimeout(finish, FLIGHT_MS + 120);
      const flight = word.animate([
        { transform: "translate(0, 0) scale(1)" },
        { transform: `translate(${x * 0.62}px, ${y * 0.3}px) scale(${0.6 + 0.4 * scaleX}, ${0.6 + 0.4 * scaleY})`, offset: 0.48 },
        { transform: `translate(${x}px, ${y}px) scale(${scaleX}, ${scaleY})` },
      ], { duration: FLIGHT_MS, easing: FLIGHT_EASE, fill: "forwards" });
      animations.push(
        flight,
        word.animate({ color: orange }, { delay: 150, duration: 190, fill: "forwards" }),
        navy.animate({ opacity: [1, 0] }, { delay: 60, duration: 475, easing: "ease-in-out", fill: "forwards" }),
        name.animate({ opacity: [1, 0] }, { duration: 180, fill: "forwards" }),
        photo.animate({ transform: ["scale(1.065)", "scale(1)"] }, { duration: FLIGHT_MS, easing: FLIGHT_EASE }),
      );
      await flight.finished.catch(() => undefined);
      if (!signal.aborted) finish();
    };

    void handoff().catch(finish);
    return () => {
      controller.abort();
      window.clearTimeout(timeout);
      animations.forEach(animation => animation.cancel());
      if (layer.hasAttribute("data-flight")) {
        delete layer.dataset.flight;
        fallback?.play();
      }
    };
  }, []);

  return (
    <div ref={overlay} className="rush-home-intro" aria-hidden="true">
      <div className="rush-home-intro-ground" />
      <div className="rush-home-intro-lockup">
        <span ref={mark} className="rush-home-intro-mark rush-display">MECG<PeriodGear /></span>
        <p ref={subtitle} className="rush-home-intro-name">Michigan Engineering Consulting Group</p>
      </div>
    </div>
  );
}

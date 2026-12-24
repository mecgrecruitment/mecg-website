"use client";

// design-owner: client:MECG because this is the MECG club website under the club's own identity

import { useEffect, useRef, type ReactNode } from "react";

// A tall section whose sticky stage plays forward with the page's own scroll.
// It writes the scroll progress (0 to 1) to --p and the current phase to data-phase.
// Without JavaScript, with Reduce Motion, or on a narrow or short window it never arms:
// the content stays in normal flow and every number shows its final value.
const ARM_QUERY = "(prefers-reduced-motion: no-preference) and (min-width: 901px) and (min-height: 640px)";
const MOTION_QUERY = "(prefers-reduced-motion: no-preference)";

type Props = {
  className: string;
  labelledBy: string;
  /** Progress values where each phase after the first begins. */
  phases?: readonly number[];
  children: ReactNode;
};

function clamp01(value: number) { return Math.min(1, Math.max(0, value)); }
function easeOut(value: number) { return 1 - (1 - value) ** 3; }

const CLIMB_MS = 900;

// Read each counter once, outside the scroll and animation loops.
function counterFor(node: HTMLElement) {
  const { countBeats, countFrom, countTo, countStart, countEnd, countSuffix } = node.dataset;
  // One published figure per phase. The climb between them runs on its own, so a visitor who stops scrolling never rests on a number in between.
  const beats = countBeats?.split(",");
  let shown = "";
  let climb = 0;
  const from = Number(countFrom ?? 0);
  const to = Number(countTo);
  const start = Number(countStart ?? 0);
  const span = Math.max(0.0001, Number(countEnd ?? 1) - start);
  const write = (text: string) => {
    if (node.textContent !== text) node.textContent = text;
  };
  const animate = (k: number) => write(`${Math.round(from + (to - from) * easeOut(k))}${countSuffix ?? ""}`);
  return {
    animate,
    scroll(p: number, phase: number) {
      if (!beats) { animate(clamp01((p - start) / span)); return; }
      const target = beats[phase];
      if (target === shown) return;
      const first = shown === "";
      shown = target;
      cancelAnimationFrame(climb);
      if (first) { write(target); return; }
      const base = Number.parseInt(node.textContent ?? "", 10) || 0;
      const goal = Number.parseInt(target, 10);
      let began: number | undefined;
      const step = (now: number) => {
        began ??= now;
        const k = clamp01((now - began) / CLIMB_MS);
        write(k === 1 ? target : `${Math.round(base + (goal - base) * easeOut(k))}`);
        if (k < 1) climb = requestAnimationFrame(step);
      };
      climb = requestAnimationFrame(step);
    },
    stop() { cancelAnimationFrame(climb); shown = ""; },
  };
}

export default function ScrollStage({ className, labelledBy, phases: phaseList = [], children }: Props) {
  const ref = useRef<HTMLElement>(null);
  const phaseKey = phaseList.join(",");

  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const phases = phaseKey ? phaseKey.split(",").map(Number) : [];
    const counters = new Map([...root.querySelectorAll<HTMLElement>("[data-count-to]")].map(node => [node, counterFor(node)]));
    const arrivals = new Map<HTMLElement, number>();
    let lastProgress = "";
    const arm = window.matchMedia(ARM_QUERY);
    const motion = window.matchMedia(MOTION_QUERY);
    let frame = 0;
    let near = false;
    let seenObserver: IntersectionObserver | undefined;

    const update = () => {
      frame = 0;
      const rect = root.getBoundingClientRect();
      const travel = rect.height - window.innerHeight;
      const p = travel > 0 ? clamp01(-rect.top / travel) : 0;
      const progress = p.toFixed(4);
      if (progress === lastProgress) return;
      lastProgress = progress;
      root.style.setProperty("--p", progress);
      let phase = 0;
      phases.forEach((start, index) => { if (p >= start) phase = index + 1; });
      if (root.dataset.phase !== String(phase)) root.dataset.phase = String(phase);
      counters.forEach(counter => counter.scroll(p, phase));
    };
    const request = () => { if (near && !frame) frame = requestAnimationFrame(update); };
    // One last update when the stage leaves, so a fast jump past it still settles at its first or last frame.
    const nearObserver = new IntersectionObserver(([entry]) => { if (!arm.matches) return; near = entry.isIntersecting; if (!frame) frame = requestAnimationFrame(update); }, { rootMargin: "50% 0px" });

    // On phones and short windows the stage is not pinned. Prints and counters play once as they arrive.
    const playOnArrival = () => {
      const tick = (now: number) => {
        frame = 0;
        arrivals.forEach((started, node) => {
          const k = clamp01((now - started) / 900);
          counters.get(node)?.animate(k);
          if (k === 1) arrivals.delete(node);
        });
        if (arrivals.size) frame = requestAnimationFrame(tick);
      };
      seenObserver = new IntersectionObserver((entries, observer) => {
        if (observer !== seenObserver) return;
        const now = performance.now();
        entries.forEach(entry => {
          if (!entry.isIntersecting) return;
          const node = entry.target as HTMLElement;
          node.dataset.seen = "";
          observer.unobserve(node);
          if (counters.has(node)) arrivals.set(node, now);
        });
        if (arrivals.size && !frame) frame = requestAnimationFrame(tick);
      }, { threshold: 0.35 });
      root.querySelectorAll<HTMLElement>("[data-arrive], [data-count-to]").forEach(node => seenObserver?.observe(node));
    };

    const setMode = () => {
      cancelAnimationFrame(frame);
      frame = 0;
      counters.forEach(counter => counter.stop());
      arrivals.clear();
      seenObserver?.disconnect();
      seenObserver = undefined;
      nearObserver.disconnect();
      window.removeEventListener("scroll", request);
      window.removeEventListener("resize", request);
      delete root.dataset.armed;
      delete root.dataset.arrive;
      lastProgress = "";
      root.style.removeProperty("--p");
      root.querySelectorAll<HTMLElement>("[data-seen]").forEach(node => { delete node.dataset.seen; });
      if (arm.matches) {
        root.dataset.armed = "";
        nearObserver.observe(root);
        window.addEventListener("scroll", request, { passive: true });
        window.addEventListener("resize", request);
        near = true;
        update();
      } else {
        root.dataset.phase = String(phases.length);
        counters.forEach(counter => counter.animate(motion.matches ? 0 : 1));
        if (motion.matches) {
          root.dataset.arrive = "";
          playOnArrival();
        }
      }
    };

    setMode();
    arm.addEventListener("change", setMode);
    motion.addEventListener("change", setMode);
    return () => {
      cancelAnimationFrame(frame);
      counters.forEach(counter => counter.stop());
      arrivals.clear();
      seenObserver?.disconnect();
      seenObserver = undefined;
      nearObserver.disconnect();
      window.removeEventListener("scroll", request);
      window.removeEventListener("resize", request);
      arm.removeEventListener("change", setMode);
      motion.removeEventListener("change", setMode);
    };
  }, [phaseKey]);

  return (
    <section ref={ref} className={className} aria-labelledby={labelledBy} data-phase={phaseList.length}>
      {children}
    </section>
  );
}

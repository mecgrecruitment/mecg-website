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

type CountStep = [progress: number, value: number, suffix: string];

/** Walks a counter's keyframes: it moves between them with the scroll and rests exactly on each listed number. */
function stepText(steps: CountStep[], p: number) {
  let index = 0;
  while (index < steps.length - 1 && p >= steps[index + 1][0]) index += 1;
  const [from, fromValue, fromSuffix] = steps[index];
  const next = steps[index + 1];
  if (!next || next[1] === fromValue) return `${fromValue}${fromSuffix}`;
  const k = clamp01((p - from) / Math.max(0.0001, next[0] - from));
  const value = Math.round(fromValue + (next[1] - fromValue) * k);
  return k >= 1 ? `${next[1]}${next[2]}` : `${value}`;
}

// Parse each set of keyframes once, outside the scroll and animation loops.
function counterFor(node: HTMLElement) {
  const { countSteps, countFrom, countTo, countStart, countEnd, countSuffix } = node.dataset;
  const steps = countSteps ? JSON.parse(countSteps) as CountStep[] : undefined;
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
    scroll(p: number) {
      if (steps) write(stepText(steps, p));
      else animate(clamp01((p - start) / span));
    },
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

    // Where the year ends, measured from the prints' top-left corner, so prints can stay clear of it.
    const measure = () => {
      const year = root.querySelector<HTMLElement>(".story-odometer");
      const prints = root.querySelector<HTMLElement>(".story-prints");
      if (!year || !prints) return;
      const y = year.getBoundingClientRect();
      const box = prints.getBoundingClientRect();
      const reel = year.querySelector<HTMLElement>(".story-odometer-window")?.getBoundingClientRect();
      root.style.setProperty("--keep-x", `${Math.max(0, Math.ceil((reel?.right ?? y.right) - box.left))}px`);
      root.style.setProperty("--keep-y", `${Math.max(0, Math.ceil(y.bottom - box.top))}px`);
    };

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
      counters.forEach(counter => counter.scroll(p));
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
      arrivals.clear();
      seenObserver?.disconnect();
      seenObserver = undefined;
      nearObserver.disconnect();
      window.removeEventListener("scroll", request);
      window.removeEventListener("resize", request);
      window.removeEventListener("resize", measure);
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
        window.addEventListener("resize", measure);
        near = true;
        document.fonts?.ready.then(measure);
        measure();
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
      arrivals.clear();
      seenObserver?.disconnect();
      seenObserver = undefined;
      nearObserver.disconnect();
      window.removeEventListener("scroll", request);
      window.removeEventListener("resize", request);
      window.removeEventListener("resize", measure);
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

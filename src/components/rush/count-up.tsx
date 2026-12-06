"use client";

// design-owner: client:MECG because this is the MECG club website under the club's own identity

import { useEffect, useRef, useState } from "react";

// A figure like "80+" that counts up from zero the first time it scrolls into view. The server renders the
// final value, so without JavaScript, with reduced motion, or when it is already on screen at load, the
// reader just sees the number. The final value stays the element's only text: while it counts it is painted
// transparent (still read by screen readers, still holding the width) under an aria-hidden ticking copy,
// which is removed once the count lands.
export default function CountUp({ value, duration = 1400 }: { value: string; duration?: number }) {
  const match = /^(\D*)(\d+)(.*)$/.exec(value);
  const target = match ? Number(match[2]) : 0;
  const [shown, setShown] = useState<number | null>(null);
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || !match || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const box = el.getBoundingClientRect();
    if (box.top < innerHeight && box.bottom > 0) return;
    let frame = 0;
    // Waiting at zero is a render, not a side effect: the observer starts the count when it is seen.
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry?.isIntersecting) return;
      observer.disconnect();
      const start = performance.now();
      const tick = (now: number) => {
        const t = Math.min(1, (now - start) / duration);
        // Fast at first, then a long settle onto the final figure.
        if (t < 1) { setShown(Math.round(target * (1 - Math.pow(1 - t, 4)))); frame = requestAnimationFrame(tick); }
        else setShown(null);
      };
      frame = requestAnimationFrame(tick);
    }, { threshold: 0.6 });
    observer.observe(el);
    const zero = requestAnimationFrame(() => setShown(0));
    return () => { observer.disconnect(); cancelAnimationFrame(frame); cancelAnimationFrame(zero); };
    // `match` is derived from `value`; the effect only needs to rerun when the figure changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, target, duration]);

  if (!match) return <>{value}</>;
  return (
    <span ref={ref} className="rush-count">
      <span className="rush-count-hold" style={shown !== null ? { color: "transparent" } : undefined}>{value}</span>
      {shown !== null ? <span className="rush-count-tick" aria-hidden="true">{match[1]}{shown}{match[3]}</span> : null}
    </span>
  );
}

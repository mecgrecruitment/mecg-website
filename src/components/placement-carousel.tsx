"use client";
// design-owner: client:MECG because this is the MECG club website under the club's own identity

import { Children, cloneElement, isValidElement, useEffect, useId, useRef, useState, type ReactElement, type ReactNode } from "react";
import styles from "./placement-carousel.module.css";

const SPEED = 36; // px per second
const RESUME_AFTER = 4000; // ms of no interaction before drifting again

// The logos drift left on a seamless loop (the list is rendered twice, the copy hidden from
// assistive tech). Hover, keyboard focus, touch, an arrow press or the pause button stop it;
// reduced motion never starts it.
export default function PlacementCarousel({ children }: { children: ReactNode }) {
  const trackId = useId();
  const trackRef = useRef<HTMLUListElement>(null);
  const [playing, setPlaying] = useState(true);
  const [reducedMotion, setReducedMotion] = useState(false);
  const held = useRef(false); // hover, focus or touch in progress
  const idleUntil = useRef(0);

  useEffect(() => {
    const query = window.matchMedia("(prefers-reduced-motion: reduce)");
    const update = () => setReducedMotion(query.matches);
    update();
    query.addEventListener("change", update);
    return () => query.removeEventListener("change", update);
  }, []);

  const drifting = playing && !reducedMotion;

  useEffect(() => {
    const track = trackRef.current;
    if (!track || !drifting) return;

    let visible = true;
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; });
    observer.observe(track);

    let position = track.scrollLeft;
    let written = Math.round(position);
    let last = performance.now();
    let frame = 0;

    const onScroll = () => {
      // Anything we did not write ourselves is the visitor scrolling; follow it.
      if (Math.abs(track.scrollLeft - written) > 2) position = track.scrollLeft;
    };
    track.addEventListener("scroll", onScroll, { passive: true });

    const tick = (now: number) => {
      const dt = Math.min(now - last, 64);
      last = now;
      if (visible && !held.current && !document.hidden && now >= idleUntil.current) {
        const half = track.scrollWidth / 2;
        position += (SPEED * dt) / 1000;
        if (position >= half) position -= half;
        written = Math.round(position);
        track.scrollLeft = position;
      } else {
        position = track.scrollLeft;
        written = Math.round(position);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      track.removeEventListener("scroll", onScroll);
    };
  }, [drifting]);

  function move(direction: -1 | 1) {
    const track = trackRef.current;
    if (!track) return;
    const half = track.scrollWidth / 2;
    // Stay inside the loop: wrap before stepping past either end of the first copy.
    if (direction === -1 && track.scrollLeft < track.clientWidth) track.scrollLeft += half;
    if (direction === 1 && track.scrollLeft + track.clientWidth > half) track.scrollLeft -= half;
    idleUntil.current = performance.now() + RESUME_AFTER;
    track.scrollBy({ left: direction * track.clientWidth, behavior: reducedMotion ? "auto" : "smooth" });
  }

  const hold = () => { held.current = true; };
  const release = () => { held.current = false; idleUntil.current = performance.now() + 800; };

  const copies = Children.map(children, child =>
    isValidElement(child)
      ? cloneElement(child as ReactElement<{ "aria-hidden"?: boolean }>, { key: `copy-${child.key}`, "aria-hidden": true })
      : child,
  );

  return (
    <div className={styles.inner}>
      <div className={styles.header}>
        <h2 id="placements-title" className="rush-display">Where members go next</h2>
        <p>Employers and other organizations in the MECG network.</p>
        <div className={styles.controls}>
          <button type="button" aria-label="Previous employers" aria-controls={trackId} onClick={() => move(-1)}>
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M19 12H5m6 6-6-6 6-6" />
            </svg>
          </button>
          {reducedMotion ? null : (
            <button type="button" aria-label={playing ? "Pause scrolling logos" : "Play scrolling logos"} aria-controls={trackId} onClick={() => setPlaying(value => !value)}>
              {playing ? (
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>
              ) : (
                <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10-6.5a1 1 0 0 0 0-1.72l-10-6.5A1 1 0 0 0 8 5.5Z" /></svg>
              )}
            </button>
          )}
          <button type="button" aria-label="Next employers" aria-controls={trackId} onClick={() => move(1)}>
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M5 12h14m-6-6 6 6-6 6" />
            </svg>
          </button>
        </div>
      </div>
      <ul
        id={trackId}
        ref={trackRef}
        className={styles.track}
        data-drifting={drifting || undefined}
        role="list"
        aria-label="Employers"
        tabIndex={0}
        onPointerEnter={hold}
        onPointerLeave={release}
        onPointerDown={hold}
        onPointerUp={release}
        onPointerCancel={release}
        onFocus={hold}
        onBlur={release}
      >
        {children}
        {copies}
      </ul>
    </div>
  );
}

"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import styles from "./placement-carousel.module.css";

const ROWS = 2;

export default function PlacementCarousel({ children }: { children: ReactNode }) {
  const trackId = useId();
  const trackRef = useRef<HTMLUListElement>(null);
  const [range, setRange] = useState<{ first: number; last: number; total: number } | null>(null);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;

    const updateRange = () => {
      const tileWidth = track.firstElementChild?.getBoundingClientRect().width;
      if (!tileWidth) return;
      const total = track.children.length;
      const first = Math.max(0, Math.round(track.scrollLeft / tileWidth)) * ROWS + 1;
      const visible = Math.round(track.clientWidth / tileWidth) * ROWS;
      const last = Math.min(total, first + visible - 1);
      setRange(current => current?.first === first && current.last === last && current.total === total
        ? current : { first, last, total });
    };

    const observer = new ResizeObserver(updateRange);
    observer.observe(track);
    track.addEventListener("scroll", updateRange, { passive: true });
    updateRange();
    return () => {
      observer.disconnect();
      track.removeEventListener("scroll", updateRange);
    };
  }, []);

  const atStart = !range || range.first === 1;
  const atEnd = !range || range.last === range.total;

  function move(direction: -1 | 1) {
    const track = trackRef.current;
    if (!track || (direction === -1 ? atStart : atEnd)) return;
    track.scrollBy({ left: direction * track.clientWidth });
  }

  return (
    <>
      <div className={styles.header}>
        <h2 id="placements-title" className="rush-display">Where members go next</h2>
        <p>Employers and other organizations in the MECG network.</p>
      </div>
      <ul id={trackId} ref={trackRef} className={styles.track} role="list" aria-label="Employers" tabIndex={0}>
        {children}
      </ul>
      <div className={styles.toolbar}>
        <p>{range ? `${range.first}–${range.last} of ${range.total} organizations` : null}</p>
        <div className={styles.controls}>
          <button type="button" aria-label="Previous employers" aria-controls={trackId} aria-disabled={atStart} onClick={() => move(-1)}>
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M19 12H5m6 6-6-6 6-6" />
            </svg>
          </button>
          <button type="button" aria-label="Next employers" aria-controls={trackId} aria-disabled={atEnd} onClick={() => move(1)}>
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M5 12h14m-6-6 6 6-6 6" />
            </svg>
          </button>
        </div>
      </div>
    </>
  );
}

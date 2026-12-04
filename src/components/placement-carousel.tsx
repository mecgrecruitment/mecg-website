"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";

export default function PlacementCarousel({ children }: { children: ReactNode }) {
  const trackId = useId();
  const trackRef = useRef<HTMLUListElement>(null);
  const [atStart, setAtStart] = useState(true);
  const [atEnd, setAtEnd] = useState(false);

  useEffect(() => {
    const track = trackRef.current;
    if (!track) return;

    const updateEdges = () => {
      setAtStart(track.scrollLeft <= 1);
      setAtEnd(track.scrollWidth - track.clientWidth - track.scrollLeft <= 1);
    };

    const observer = new ResizeObserver(updateEdges);
    observer.observe(track);
    track.addEventListener("scroll", updateEdges, { passive: true });
    updateEdges();
    return () => {
      observer.disconnect();
      track.removeEventListener("scroll", updateEdges);
    };
  }, []);

  function move(direction: -1 | 1) {
    const track = trackRef.current;
    if (!track || (direction === -1 ? atStart : atEnd)) return;

    const first = track.children[0];
    const nextColumn = track.children[2];
    if (!(first instanceof HTMLElement) || !(nextColumn instanceof HTMLElement)) return;

    const stride = nextColumn.offsetLeft - first.offsetLeft;
    const visibleColumns = Math.floor(track.clientWidth / stride);
    track.scrollBy({ left: direction * Math.max(1, visibleColumns) * stride });
  }

  return (
    <>
      <div className="rush-employers-header">
        <div>
          <h2 id="placements-title" className="rush-display">Where members go next</h2>
          <p>Employers and other organizations in the MECG network.</p>
        </div>
        <div className="rush-employers-controls">
          <button type="button" aria-label="Previous organizations" aria-controls={trackId} aria-disabled={atStart} onClick={() => move(-1)}>
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M19 12H5m6 6-6-6 6-6" />
            </svg>
          </button>
          <button type="button" aria-label="Next organizations" aria-controls={trackId} aria-disabled={atEnd} onClick={() => move(1)}>
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M5 12h14m-6-6 6 6-6 6" />
            </svg>
          </button>
        </div>
      </div>
      <ul id={trackId} ref={trackRef} className="rush-employers-track" role="list" aria-label="MECG network organizations" tabIndex={0}>
        {children}
      </ul>
    </>
  );
}

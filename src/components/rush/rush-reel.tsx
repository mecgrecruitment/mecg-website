"use client";

// design-owner: client:MECG because this is the MECG club website under the club's own identity

import Image from "next/image";
import { useState, type ReactNode } from "react";

export type ReelFrame = { src: string; alt: string; title: string; detail: string };

export default function RushReel({ frames, children }: { frames: readonly [ReelFrame, ...ReelFrame[]]; children: ReactNode }) {
  const [current, setCurrent] = useState(0);
  const frame = frames[current];

  function move(direction: -1 | 1) {
    setCurrent(index => (index + direction + frames.length) % frames.length);
  }

  return (
    <section className="rush-reel" aria-labelledby="rush-title">
      {frames.map((item, index) => (
        <figure key={item.src} className="rush-frame" data-on={index === current} aria-hidden={index !== current}>
          <Image src={item.src} alt={item.alt} fill sizes="100vw" preload={index === 0} loading={index === 0 ? undefined : "eager"} fetchPriority={index === 0 ? "high" : "low"} />
        </figure>
      ))}
      <div className="rush-reel-controls" role="group" aria-label="Club photos">
        <button type="button" aria-label="Previous photo" onClick={() => move(-1)}>
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M19 12H5m6-6-6 6 6 6" /></svg>
        </button>
        <button type="button" aria-label="Next photo" onClick={() => move(1)}>
          <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 12h14m-6-6 6 6-6 6" /></svg>
        </button>
      </div>
      <p className="rush-caption" aria-live="polite" aria-atomic="true"><b>{frame.title}</b><span>{frame.detail}</span></p>
      <div className="rush-reel-title">{children}</div>
    </section>
  );
}

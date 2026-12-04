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
        <button type="button" className="rush-reel-previous" aria-label="Previous photo" onClick={() => move(-1)}>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m15 6-6 6 6 6" /></svg>
        </button>
        <p className="rush-caption" aria-live="polite" aria-atomic="true">
          <span key={frame.src} className="rush-caption-frame">
            <b>{frame.title}</b>
            <span>{frame.detail}</span>
            <small className="rush-caption-count">
              <span className="sr-only">Photo </span>{current + 1} <span aria-hidden="true">/</span><span className="sr-only">of</span> {frames.length}
            </small>
          </span>
        </p>
        <button type="button" className="rush-reel-next" aria-label="Next photo" onClick={() => move(1)}>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 6 6 6-6 6" /></svg>
        </button>
      </div>
      <div className="rush-reel-title">{children}</div>
    </section>
  );
}

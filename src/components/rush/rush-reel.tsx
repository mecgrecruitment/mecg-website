"use client";

// design-owner: client:MECG because this is the MECG club website under the club's own identity

import Image from "next/image";
import { useState, type ReactNode } from "react";

export type ReelFrame = { src: string; alt: string; title: string; detail: string };
type ReelPosition = { index: number; direction: -1 | 0 | 1 };

export default function RushReel({ frames, children }: { frames: readonly [ReelFrame, ...ReelFrame[]]; children: ReactNode }) {
  const [{ current, requested, ready, failed }, setPhotos] = useState<{
    current: ReelPosition;
    requested: ReelPosition;
    ready: ReadonlySet<number>;
    failed: ReadonlySet<number>;
  }>({
    current: { index: 0, direction: 0 },
    requested: { index: 0, direction: 0 },
    ready: new Set<number>(),
    failed: new Set<number>(),
  });
  const frame = frames[current.index];

  function move(direction: -1 | 1) {
    setPhotos(state => {
      let index = state.requested.index;
      do {
        index = (index + direction + frames.length) % frames.length;
        if (index === state.requested.index) return state;
      } while (state.failed.has(index));
      const next = { index, direction };
      return {
        ...state,
        requested: next,
        current: state.ready.has(index) && state.current.index !== index ? next : state.current,
      };
    });
  }

  function finish(index: number, success: boolean) {
    setPhotos(state => {
      const isRequested = state.requested.index === index;
      if (!success) {
        return {
          ...state,
          failed: new Set(state.failed).add(index),
          requested: isRequested ? state.current : state.requested,
        };
      }
      return {
        ...state,
        ready: new Set(state.ready).add(index),
        current: isRequested && state.current.index !== index ? state.requested : state.current,
      };
    });
  }

  const direction = current.direction === 0 ? undefined : current.direction === 1 ? "next" : "previous";

  return (
    <section className="rush-reel" aria-labelledby="rush-title">
      <div className="rush-reel-stage">
        {frames.map((item, index) => (
          <figure key={item.src} className="rush-frame" data-on={index === current.index} data-enter={index === current.index ? direction : undefined} aria-hidden={index !== current.index}>
            {(index === 0 || requested.index === index || ready.has(index) || ready.has(0) || failed.has(0)) && (
              <Image
                src={item.src}
                alt={item.alt}
                fill
                sizes="100vw"
                preload={index === 0}
                loading={index === 0 ? undefined : "eager"}
                fetchPriority={index === 0 ? undefined : requested.index === index ? "high" : "low"}
                onLoad={() => finish(index, true)}
                onError={() => finish(index, false)}
              />
            )}
          </figure>
        ))}
      </div>
      <div className="rush-reel-dim" aria-hidden="true" />
      <div className="rush-reel-controls" role="group" aria-label="Club photos">
        <button type="button" className="rush-reel-previous" aria-label="Previous photo" onClick={() => move(-1)}>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m15 6-6 6 6 6" /></svg>
        </button>
        <p className="rush-caption" aria-live="polite" aria-atomic="true">
          <span key={frame.src} className="rush-caption-frame" data-enter={direction}>
            <b>{frame.title}</b>
            <span>{frame.detail}</span>
            <small className="rush-caption-count">
              <span className="sr-only">Photo </span>{current.index + 1} <span aria-hidden="true">/</span><span className="sr-only">of</span> {frames.length}
            </small>
          </span>
        </p>
        <span className="rush-reel-progress" aria-hidden="true">
          {frames.map((item, index) => <span key={item.src} data-current={index === current.index} />)}
        </span>
        <button type="button" className="rush-reel-next" aria-label="Next photo" onClick={() => move(1)}>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m9 6 6 6-6 6" /></svg>
        </button>
      </div>
      <div className="rush-reel-title">{children}</div>
    </section>
  );
}

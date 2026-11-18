"use client";

import Image from "next/image";
import { useId, useState } from "react";

type ConveyorItem = {
  readonly name: string;
  readonly logo: string;
  readonly caption: string;
};

export default function LogoConveyor({ items, label }: {
  readonly items: readonly ConveyorItem[];
  readonly label: string;
}) {
  const [paused, setPaused] = useState(false);
  const trackId = useId();
  if (items.length === 0) return null;

  return (
    <div data-mecg-surface="working" className="logo-conveyor" role="region" aria-label={label} data-paused={paused}>
      <div className="conveyor-toolbar">
        <p><span className="conveyor-status" aria-hidden="true" />{label}</p>
        <button type="button" aria-controls={trackId} onClick={() => setPaused(value => !value)}>
          <svg aria-hidden="true" width="16" height="16" viewBox="0 0 16 16" fill="currentColor">
            {paused ? <path d="M5 3 13 8 5 13Z" /> : <path d="M4 3h3v10H4zM9 3h3v10H9z" />}
          </svg>
          {paused ? "Resume logos" : "Pause logos"}
        </button>
      </div>
      <div className="conveyor-window">
        <div id={trackId} className="conveyor-track">
          {[false, true].map(duplicate => (
            <ul key={String(duplicate)} className="conveyor-run" aria-hidden={duplicate || undefined}>
              {items.map(item => (
                <li key={item.name} className="conveyor-panel">
                  <div className="conveyor-logo"><Image src={item.logo} alt="" fill loading="eager" sizes="140px" className="object-contain" /></div>
                  <p>{item.name}<span>{item.caption}</span></p>
                </li>
              ))}
            </ul>
          ))}
        </div>
      </div>
      <div className="conveyor-rollers" aria-hidden="true"><span /><span /></div>
    </div>
  );
}

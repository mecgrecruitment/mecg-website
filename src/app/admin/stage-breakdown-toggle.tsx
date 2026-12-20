"use client";

import { useState } from "react";

export default function CycleOverviewToggle() {
  const [expanded, setExpanded] = useState(false);
  return (
    <button type="button" className="recruitment-stage-toggle button-secondary" aria-expanded={expanded}
      aria-controls="recruitment-distribution" onClick={() => setExpanded(!expanded)}>
      Cycle overview
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75" aria-hidden="true">
        <path d="m4 6 4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </button>
  );
}

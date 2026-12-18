"use client";
// design-owner: client:mecg because the internal workspace follows docs/DESIGN.md tokens and admin patterns

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { isChromeFreeWorkspacePath } from "@/lib/workspace-navigation";

// Draws the workspace chrome around a page once, for the whole area. Pages that
// are meant to stand alone (the check-in screen, the Hash room, the blind
// read view, calibration, sign-in) are named in isChromeFreeWorkspacePath and
// render bare.
export default function WorkspaceFrame({ sidebar, children }: { sidebar: ReactNode; children: ReactNode }) {
  if (isChromeFreeWorkspacePath(usePathname())) return <>{children}</>;
  // The skip link is the first stop on every workspace page, before the 25-link rail.
  // Its target sits right before the page's own <main>, so Tab continues into the page.
  return <div className="workspace-shell">
    <a href="#workspace-main" className="workspace-skip-link">Skip to main content</a>
    {sidebar}
    <span id="workspace-main" tabIndex={-1} className="sr-only">Main content</span>
    {children}
  </div>;
}

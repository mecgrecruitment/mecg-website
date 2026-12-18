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
  return <div className="workspace-shell">
    {sidebar}
    <span id="workspace-content" tabIndex={-1} className="sr-only">Workspace content</span>
    {children}
  </div>;
}

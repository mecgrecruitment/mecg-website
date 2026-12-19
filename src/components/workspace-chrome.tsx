// design-owner: client:mecg because the internal workspace follows docs/DESIGN.md tokens and admin patterns

import { Suspense, type ReactNode } from "react";
import WorkspaceFrame from "./workspace-frame";
import WorkspaceNav from "./workspace-nav";

// Placeholder rail while the cohort and task context load. It is the same width
// as the sidebar so the page does not shift when the links arrive.
function SidebarPlaceholder() {
  return <aside className="workspace-sidebar" aria-label="Workspace navigation" aria-busy="true">
    <div className="workspace-sidebar-brand"><span className="skeleton-block" style={{ width: 128, height: 38 }} /></div>
    <div className="workspace-sidebar-body workspace-sidebar-placeholder" aria-hidden="true">
      {[0, 1, 2, 3, 4, 5].map((row) => <span key={row} className="skeleton-block" />)}
    </div>
  </aside>;
}

// Both layouts use this, so navigation is built once per area, not per page.
export default function WorkspaceChrome({ children }: { children: ReactNode }) {
  return <WorkspaceFrame sidebar={<Suspense fallback={<SidebarPlaceholder />}><WorkspaceNav /></Suspense>}>{children}</WorkspaceFrame>;
}

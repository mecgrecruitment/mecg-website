import "server-only";
import { leadsAnyProject } from "@/lib/engagement/lead-nav";
import { loadWorkspaceContext } from "@/lib/workspace-context";

// WorkspaceNav renders after its page's own reads finish. Starting its reads as
// soon as the cohort is authorized lets the two overlap. A failure is ignored
// here because WorkspaceNav awaits the same cached promise and handles it.
export function preloadWorkspaceNav(cycleId: string) {
  void loadWorkspaceContext(cycleId).catch(() => {});
  void leadsAnyProject().catch(() => {});
}

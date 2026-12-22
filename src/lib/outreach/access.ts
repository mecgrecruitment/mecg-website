import type { CurrentUser } from "../auth";

export function canAccessOutreach(user: CurrentUser | null | undefined): boolean {
  return Boolean(
    user?.active &&
      user.memberships.some((m) => m.active && (m.role === "BOARD" || m.role === "OWNER")),
  );
}

// Used by WorkspaceNav to decide whether to show the Outreach link.
// Fast, synchronous-equivalent check against the already-loaded member session.
export async function outreachRole(user: CurrentUser) {
  return canAccessOutreach(user) ? { id: user.id, name: user.name, role: "admin" as const } : null;
}

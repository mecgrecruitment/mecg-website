import type { CurrentUser } from "../auth";

export function canAccessOutreach(user: CurrentUser | null | undefined): boolean {
  return Boolean(
    user?.active &&
      user.memberships.some((m) => m.active && (m.role === "BOARD" || m.role === "OWNER")),
  );
}

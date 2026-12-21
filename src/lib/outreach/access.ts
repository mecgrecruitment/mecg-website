import type { CurrentUser } from "../auth";

// Navigation is only a hint. All data requests independently check the signed
// Clerk session, a matching Google identity and the current private allowlist.
export async function outreachRole(user: CurrentUser) {
  if (
    process.env.MECG_OUTREACH_ENABLED !== "true" ||
    !user.active ||
    !user.memberships.some((m) => m.active) ||
    !/^[^\s@]+@umich\.edu$/i.test(user.email)
  )
    return null;
  try {
    const { allowlisted } = await import("./session");
    return await allowlisted(user);
  } catch {
    return null;
  }
}

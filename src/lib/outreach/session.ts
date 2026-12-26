import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { auth, currentUser } from "@clerk/nextjs/server";
import { currentUser as websiteUser, type CurrentUser } from "@/lib/auth";
import { selectWorkspaceMembership } from "@/lib/workspace-cycle";
import { check } from "./contract.ts";
import { withActor, fingerprint, equal, type Runtime } from "./database.ts";
import { secret, runtimeFor } from "./runtime.ts";
import { canAccessOutreach } from "./access.ts";

let instance: Runtime | undefined;
export function webRuntime() {
  return (instance ??= runtimeFor("WEB"));
}
export const allowlisted = cache(async (user: CurrentUser) =>
  withActor(webRuntime(), user, false, async (ctx) => ctx.actor),
);
export const authCookie = "__Host-mecg-outreach";
export const flowCookie = "__Host-mecg-outreach-flow";
export const cookieOptions = { httpOnly: true, path: "/", secure: true, sameSite: "lax" as const };
export function outreachOrigin() {
  const u = new URL(secret("ORIGIN"));
  check(u.protocol === "https:" && u.href === u.origin + "/", "Invalid private origin.", 503);
  return u.origin;
}
export function seal(data: Record<string, string>, ttl: number) {
  const encoded = Buffer.from(JSON.stringify({ data, exp: Date.now() + ttl * 1000 })).toString("base64url");
  return (
    encoded + "." + fingerprint(secret("SESSION_KEY", 32), "cookie", Buffer.from(encoded).toString("hex"))
  );
}
export function unseal(value?: string): Record<string, string> | null {
  if (!value || value.length > 4000) return null;
  const [encoded, sig, extra] = value.split(".");
  if (
    !encoded ||
    !sig ||
    extra !== undefined ||
    !equal(sig, fingerprint(secret("SESSION_KEY", 32), "cookie", Buffer.from(encoded).toString("hex")))
  )
    return null;
  try {
    const decoded = JSON.parse(Buffer.from(encoded, "base64url").toString("utf8"));
    return decoded.exp > Date.now() ? decoded.data : null;
  } catch {
    return null;
  }
}
function googleAuthConfigured() {
  try {
    return Boolean(secret("GOOGLE_CLIENT_ID"));
  } catch {
    return false;
  }
}
export async function teamSession(requireGoogle = true) {
  // Request handlers need an actual authentication error instead of a
  // page redirect. selectWorkspaceMembership enforces workspace access.
  check(process.env.MECG_OUTREACH_ENABLED === "true", "Outreach is unavailable.", 404);
  const user = await websiteUser();
  check(user, "Sign in to the member workspace.", 401);
  check(canAccessOutreach(user), "Access to this board workspace is restricted.", 403);
  const actor = { id: user.id, name: user.name, role: "admin" as const };
  const [membership, clerk, profile, jar] = await Promise.all([
    selectWorkspaceMembership(user),
    auth(),
    currentUser(),
    cookies(),
  ]);
  const primary = profile?.primaryEmailAddress;
  check(
    membership &&
      clerk.sessionId &&
      clerk.userId === profile?.id &&
      primary?.verification?.status === "verified" &&
      primary.emailAddress.toLowerCase() === user.email.toLowerCase() &&
      user.email.toLowerCase().endsWith("@umich.edu"),
    "A verified university account is required.",
    403,
  );
  const binding = fingerprint(
    secret("SESSION_KEY", 32),
    "identity",
    [user.id, user.email, clerk.sessionId].join("|"),
  );
  const ticket = unseal(jar.get(authCookie)?.value);
  const needsGoogle = googleAuthConfigured();
  const verified = !needsGoogle || (ticket?.kind === "google" && ticket.binding === binding);
  check(!requireGoogle || verified, "Verify this session with Google.", 403);
  return { user, membership, actor, binding, verified, env: webRuntime() };
}

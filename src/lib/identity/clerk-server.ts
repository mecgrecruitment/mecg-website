import "server-only";

import { cache } from "react";
import { auth, currentUser as clerkCurrentUser } from "@clerk/nextjs/server";
import { hasClerkConfiguration, requireClerkIssuer } from "@/lib/env";
import { withClerkTimeout } from "@/lib/clerk-retry";
import { migratedUserId } from "@/lib/identity/clerk-migration";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

export type ResolvedIdentity = {
  appUserId: string;
  issuer: string;
  subject: string;
};

function displayName(user: NonNullable<Awaited<ReturnType<typeof clerkCurrentUser>>>, email: string) {
  const fullName = [user.firstName, user.lastName].filter(Boolean).join(" ").trim();
  return fullName || user.username || email.split("@", 1)[0] || "MECG user";
}

// The signed-in Clerk session with its issuer and subject checked, before any
// database read. Every identity path goes through this check first.
export const verifiedSession = cache(async (): Promise<Omit<ResolvedIdentity, "appUserId"> | null> => {
  if (!hasClerkConfiguration()) return null;
  const session = await auth();
  if (!session.userId) return null;

  const issuer = typeof session.sessionClaims?.iss === "string"
    ? session.sessionClaims.iss.replace(/\/+$/, "")
    : "";
  const expectedIssuer = requireClerkIssuer();
  if (issuer !== expectedIssuer || session.sessionClaims?.sub !== session.userId) {
    throw new Error("Clerk session issuer or subject did not match the configured identity provider");
  }
  return { issuer, subject: session.userId };
});

export const resolveCurrentIdentity = cache(async (): Promise<ResolvedIdentity | null> => {
  const session = await verifiedSession();
  if (!session) return null;
  const { issuer, subject } = session;

  // Never read this back through rush.profiles. That table's select policies
  // also expose every active colleague in a shared cycle, so an unfiltered
  // maybeSingle() throws PGRST116 for any Board member or member and takes
  // /admin down with it. actor_id() resolves the caller's own row from
  // auth_identities and returns null when there is no mapping yet.
  const supabase = await createClient();
  const { data: mappedUserId, error: mappingError } = await supabase.rpc("actor_id");
  if (mappingError) throw mappingError;
  if (mappedUserId) return { appUserId: mappedUserId, issuer, subject };

  // Webhooks reconcile identity metadata, but the first authenticated request
  // is the synchronous correctness path so a delayed webhook cannot strand a
  // new user between Clerk and the Rush database.
  const clerkUser = await withClerkTimeout(() => clerkCurrentUser());
  if (!clerkUser || clerkUser.id !== subject) throw new Error("Clerk user could not be loaded");
  // Verification is load-bearing, not decorative: rush.membership_allowlist
  // grants a role on the strength of this address alone, so an unverified one
  // would let anyone claim someone else's Board membership by typing it in.
  const primary = clerkUser.emailAddresses.find((email) => email.id === clerkUser.primaryEmailAddressId);
  const primaryEmail = primary?.verification?.status === "verified" ? primary.emailAddress : undefined;
  // Tagged so callers can tell this apart from an actual Clerk outage: the
  // person has to verify their address, reloading forever will not fix it.
  if (!primaryEmail) throw Object.assign(new Error("A verified primary email is required"), { code: "EMAIL_UNVERIFIED" });

  // Migrated users carry their application UUID in Clerk externalId. Never
  // infer legacy ownership from an email address: addresses can be reused or
  // duplicated, while externalId is assigned by the controlled migration and
  // is unique within the Clerk instance.
  const admin = createAdminClient();
  const { data: appUserId, error: provisionError } = await admin.rpc("ensure_external_identity", {
    identity_issuer: issuer,
    identity_subject: subject,
    identity_email: primaryEmail,
    identity_display_name: displayName(clerkUser, primaryEmail),
    existing_app_user_id: migratedUserId(clerkUser.externalId),
  });
  if (provisionError) throw provisionError;
  return { appUserId, issuer, subject };
});

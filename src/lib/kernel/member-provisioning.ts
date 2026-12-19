import type { CommandArguments, CommandContext, CommandFailure, CommandRpcResult } from "@/lib/kernel/command";
import { operationalLog } from "@/lib/operational-log";
import { creationOutcomeIsUncertain, recordProvisioningFailure } from "@/lib/provisioning-incident";
import { withClerkTimeout } from "@/lib/clerk-retry";

// The two membership commands that reach outside Postgres: a person's sign-in account
// lives in Clerk, so before the database grants access (`cmd_membership_grant`) the
// server finds or creates that account and links it to a profile. That part runs as
// `prepare`; what it leaves half done is recorded by `settle`.
//
// The partial-state rules are unchanged from the old router: never delete an account or
// profile to "undo" a later failure (it may carry legitimate access), record an
// incident with an opaque reference, and never put an email, id or provider message in a
// response or a log.
//
// Retry note: creating a Clerk account is not idempotent. If a response is lost after
// the account was created, sending the same Idempotency-Key again reaches Clerk, which
// refuses the duplicate email (409, "use Add existing account"); the database command
// itself is replay-safe.

type Admin = ReturnType<typeof import("@/lib/supabase/admin").createAdminClient>;
type Provisioned = { admin: Admin; cycleId: string; email: string; clerkUserId: string; appUserId: string };
type PrepareResult = { ok: true; args: CommandArguments<"cmd_membership_grant">; state: Provisioned } | ({ ok: false } & CommandFailure);

const IDENTITY_REFUSALS = new Set(["22023", "23505", "42501"]);
const transportFault = { code: "", message: "transport unavailable" };

async function mayManageMemberships(context: CommandContext, cycleId: string) {
  const answer = await Promise.resolve(context.client.rpc("authz_has", { p_capability: "MANAGE_MEMBERSHIPS", p_cycle: cycleId }))
    .then((result) => result, () => ({ data: null, error: transportFault }));
  return answer.error ? null : answer.data === true;
}

async function refuseUnlessOwner(context: CommandContext, cycleId: string): Promise<({ ok: false } & CommandFailure) | null> {
  const allowed = await mayManageMemberships(context, cycleId);
  if (allowed === null) return { ok: false, status: 500, body: { error: "Could not verify access" } };
  return allowed ? null : { ok: false, status: 403, body: { error: "Forbidden" } };
}

export async function provisionNewAccount(
  input: { cycleId: string; email: string; name: string; password: string; role: string },
  context: CommandContext,
): Promise<PrepareResult> {
  const refused = await refuseUnlessOwner(context, input.cycleId);
  if (refused) return refused;
  const { createAdminClient } = await import("@/lib/supabase/admin");
  const { createClerkClient } = await import("@clerk/backend");
  const { requireClerkIssuer, requireEnv } = await import("@/lib/env");
  const admin = createAdminClient();
  const clerkIssuer = requireClerkIssuer();
  const clerk = createClerkClient({ secretKey: requireEnv("CLERK_SECRET_KEY") });
  const incident = (failure: Parameters<typeof recordProvisioningFailure>[1]) => recordProvisioningFailure(admin, failure);
  const base = { cycleId: input.cycleId, requestedBy: context.userId, email: input.email };
  const [firstName, ...lastName] = input.name.split(/\s+/);

  let created: Awaited<ReturnType<typeof clerk.users.createUser>>;
  try {
    created = await withClerkTimeout(() => clerk.users.createUser({
      emailAddress: [input.email], password: input.password, firstName, lastName: lastName.join(" ") || undefined,
    }));
  } catch (createError) {
    if (creationOutcomeIsUncertain(createError)) {
      return { ok: false, status: 500, body: await incident({ ...base, clerkUserId: null, appUserId: null, phase: "CREATE_ACCOUNT", clerkCleanupFailed: false, profileCleanupFailed: false }) };
    }
    operationalLog("warn", { event: "provisioning.create_rejected", code: "CLIENT_REJECTION" });
    return { ok: false, status: 409, body: { error: "The account could not be created. Check the details or use Add existing account if it already exists." } };
  }

  const identity = await Promise.resolve(admin.rpc("ensure_external_identity", {
    identity_issuer: clerkIssuer, identity_subject: created.id,
    identity_email: input.email, identity_display_name: input.name,
  })).then((result) => result, () => ({ data: null, error: { code: "", message: "transport unavailable" } }));
  const appUserId = identity.data;
  // An unknown acknowledgement can follow a committed identity write. Preserve the
  // account for reconciliation; never guess that an unacknowledged write failed.
  if (identity.error && !IDENTITY_REFUSALS.has(identity.error.code ?? "")) {
    return { ok: false, status: 500, body: await incident({ ...base, clerkUserId: created.id, appUserId, phase: "IDENTITY_LINK", clerkCleanupFailed: false, profileCleanupFailed: false }) };
  }
  if (identity.error) {
    const rollbackError = await withClerkTimeout(() => clerk.users.deleteUser(created.id)).then(() => null, (deleteError: unknown) => deleteError);
    if (rollbackError) {
      return { ok: false, status: 500, body: await incident({ ...base, clerkUserId: created.id, appUserId: null, phase: "IDENTITY_LINK", clerkCleanupFailed: true, profileCleanupFailed: false }) };
    }
    return { ok: false, status: 500, body: { error: "Could not provision user" } };
  }
  if (!appUserId) {
    return { ok: false, status: 500, body: await incident({ ...base, clerkUserId: created.id, appUserId: null, phase: "IDENTITY_LINK", clerkCleanupFailed: false, profileCleanupFailed: false }) };
  }
  return { ok: true, args: { p_cycle_id: input.cycleId, p_user_id: appUserId, p_role: input.role }, state: { admin, cycleId: input.cycleId, email: input.email, clerkUserId: created.id, appUserId } };
}

export async function provisionExistingAccount(
  input: { cycleId: string; email: string; role: string },
  context: CommandContext,
): Promise<PrepareResult> {
  const refused = await refuseUnlessOwner(context, input.cycleId);
  if (refused) return refused;
  const { createAdminClient } = await import("@/lib/supabase/admin");
  const { createClerkClient } = await import("@clerk/backend");
  const { requireClerkIssuer, requireEnv } = await import("@/lib/env");
  const admin = createAdminClient();
  const clerk = createClerkClient({ secretKey: requireEnv("CLERK_SECRET_KEY") });
  const email = input.email;

  let existingUser: Awaited<ReturnType<typeof clerk.users.getUserList>>["data"][number] | undefined;
  try {
    existingUser = (await withClerkTimeout(() => clerk.users.getUserList({ emailAddress: [email], limit: 2 }))).data
      .find((candidate) => candidate.emailAddresses.some((address) => address.emailAddress.toLowerCase() === email));
  } catch {
    operationalLog("error", { event: "provisioning.lookup_failed", code: "PROVIDER_UNAVAILABLE" });
    return { ok: false, status: 500, body: { error: "Could not look up the account" } };
  }
  if (!existingUser) return { ok: false, status: 404, body: { error: "No authentication account uses that email" } };

  const existingName = [existingUser.firstName, existingUser.lastName].filter(Boolean).join(" ") || existingUser.username || email.split("@")[0];
  const externalId = typeof existingUser.externalId === "string" && /^[0-9a-f-]{36}$/i.test(existingUser.externalId)
    ? existingUser.externalId
    : undefined;
  const identity = await Promise.resolve(admin.rpc("ensure_external_identity", {
    identity_issuer: requireClerkIssuer(), identity_subject: existingUser.id,
    identity_email: email, identity_display_name: existingName,
    existing_app_user_id: externalId,
  })).then((result) => result, () => ({ data: null, error: { code: "", message: "transport unavailable" } }));
  const appUserId = identity.data;
  if (identity.error || !appUserId) {
    return {
      ok: false,
      status: 500,
      body: await recordProvisioningFailure(admin, { cycleId: input.cycleId, requestedBy: context.userId, email, clerkUserId: existingUser.id, appUserId: appUserId || null, phase: "IDENTITY_LINK", clerkCleanupFailed: false, profileCleanupFailed: false }),
    };
  }
  return { ok: true, args: { p_cycle_id: input.cycleId, p_user_id: appUserId, p_role: input.role }, state: { admin, cycleId: input.cycleId, email, clerkUserId: existingUser.id, appUserId } };
}

// The grant is the last step. A refusal or an unconfirmed result after the account exists
// does not establish ownership of every profile side effect, so the partial state is
// kept and routed to its owner instead of being compensated.
export async function settleProvisioning(
  _input: unknown,
  context: CommandContext,
  outcome: CommandRpcResult,
  provisioned: Provisioned,
): Promise<CommandFailure | null> {
  const result = outcome.data && typeof outcome.data === "object" ? (outcome.data as Record<string, unknown>) : null;
  if (!outcome.error && typeof result?.id === "string" && result.id.trim()) return null;
  return {
    status: 500,
    body: await recordProvisioningFailure(provisioned.admin, {
      cycleId: provisioned.cycleId, requestedBy: context.userId, email: provisioned.email,
      clerkUserId: provisioned.clerkUserId, appUserId: provisioned.appUserId,
      phase: "MEMBERSHIP_GRANT", clerkCleanupFailed: false, profileCleanupFailed: false,
    }),
  };
}

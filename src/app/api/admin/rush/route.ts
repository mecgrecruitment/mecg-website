import { NextRequest, NextResponse } from "next/server";
import { mapRpcError, mapRpcErrorVerbose, readJsonBody } from "@/lib/api-route";
import { currentUser } from "@/lib/auth";
import { hasPermission, type Permission } from "@/lib/authorization";
import { isCycleRevision, isSettingsReceipt } from "@/lib/cycle-settings";
import { parseOffsetDateTime } from "@/lib/date-time";
import { refreshPublicPages } from "@/lib/refresh-public-pages";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Database, Json } from "@/lib/supabase/database.types";
import { parseRoundCloseSummary } from "@/lib/round-close-summary";
import { canTransitionRound, canTransitionApplication, isPipelineStatus, PIPELINE_STATUSES } from "@/lib/workflow";
import { HASH_STAGES, readRoomTally, type HashStage } from "@/lib/hash-tally";
import { createClerkClient } from "@clerk/backend";
import { CLERK_PASSWORD_MAX_LENGTH, CLERK_PASSWORD_MIN_LENGTH, hasValidClerkPasswordLength } from "@/lib/clerk-password";
import { withClerkTimeout } from "@/lib/clerk-retry";
import { creationOutcomeIsUncertain, recordProvisioningFailure } from "@/lib/provisioning-incident";
import { operationalLog } from "@/lib/operational-log";
import { requireClerkIssuer, requireEnv } from "@/lib/env";

type CycleStatus = Database["rush"]["Enums"]["cycle_status"];
type RoundStatus = Database["rush"]["Enums"]["round_status"];
type ApplicationStatus = Database["rush"]["Enums"]["application_status"];
type MemberRole = Database["rush"]["Enums"]["member_role"];

const CYCLE_STATUSES = new Set<CycleStatus>(["DRAFT", "OPEN", "IN_PROCESS", "DECISION_LOCK", "CLOSED", "ARCHIVED"]);
const ROUND_STATUSES = new Set<RoundStatus>(["DRAFT", "PUBLISHED", "ACTIVE", "FROZEN", "FINALIZED", "ARCHIVED"]);
const APPLICATION_STATUSES = new Set<ApplicationStatus>(PIPELINE_STATUSES);
const MEMBER_ROLES = ["MEMBER", "BOARD", "PANEL", "OWNER", "RECRUITMENT_COMMITTEE"] satisfies readonly MemberRole[];
const COMMITTEE_DENIED_STATUSES = new Set(["OFFERED", "WAITLISTED", "REJECTED", "WITHDRAWN"]);
const ACTION_PERMISSIONS: Record<string, Permission> = {
  ADD_USER: "MANAGE_MEMBERSHIPS",
  ADD_EXISTING_USER: "MANAGE_MEMBERSHIPS",
  SET_MEMBER_ROLE: "MANAGE_MEMBERSHIPS",
  DEACTIVATE_MEMBERSHIP: "MANAGE_MEMBERSHIPS",
  RESTORE_MEMBERSHIP: "MANAGE_MEMBERSHIPS",
  ADD_APPLICANT: "RECRUITMENT_OPERATIONS",
  ASSIGN: "RECRUITMENT_OPERATIONS",
  UNASSIGN: "RECRUITMENT_OPERATIONS",
  REASSIGN: "RECRUITMENT_OPERATIONS",
  SET_APPLICATION_STATUS: "RECRUITMENT_OPERATIONS",
  ADVANCE_SPEED_DATING: "MANAGE_CYCLE",
  CREATE_SLOT: "RECRUITMENT_OPERATIONS",
  SET_EVENT_GRADING: "RECRUITMENT_OPERATIONS",
  CREATE_GROUP: "RECRUITMENT_OPERATIONS",
  FORM_GROUPS: "RECRUITMENT_OPERATIONS",
  ASSIGN_GROUP: "RECRUITMENT_OPERATIONS",
  UNASSIGN_GROUP: "RECRUITMENT_OPERATIONS",
  DELETE_GROUP: "RECRUITMENT_OPERATIONS",
  SET_ROUND_STATUS: "MANAGE_CYCLE",
  SET_CYCLE_STATUS: "MANAGE_CYCLE",
  SET_HASH_STAGE: "MANAGE_CYCLE",
  OPEN_HASH_BALLOT: "MANAGE_CYCLE",
  SEAL_HASH_BALLOT: "MANAGE_CYCLE",
  REVEAL_HASH_BALLOT: "MANAGE_CYCLE",
  APPLY_STAGE_HASH: "MANAGE_CYCLE",
  SET_HASH_PRESENTING: "MANAGE_CYCLE",
  SET_CYCLE_WINDOW: "MANAGE_CYCLE",
  SET_APPLICATION_QUESTIONS: "MANAGE_CYCLE",
  SET_RUBRIC_CRITERIA: "MANAGE_CYCLE",
  // MANAGE_MEMBERSHIPS is the app-side proxy for OWNER; the RPC re-checks it.
  CLONE_CYCLE: "MANAGE_MEMBERSHIPS",
};

function isMemberRole(value: unknown): value is MemberRole {
  return typeof value === "string" && MEMBER_ROLES.some((role) => role === value);
}

export async function POST(req: NextRequest) {
  const user = await currentUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsedBody = await readJsonBody(req, 64 * 1024);
  if (parsedBody.error === "too_large") return NextResponse.json({ error: "Payload is too large" }, { status: 413 });
  if (parsedBody.error || !parsedBody.data || typeof parsedBody.data !== "object" || Array.isArray(parsedBody.data)) {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }
  const body = parsedBody.data as Record<string, unknown>;
  const cycleId = typeof body.cycleId === "string" ? body.cycleId : "";
  const action = typeof body.action === "string" ? body.action : "";
  const status = typeof body.status === "string" ? body.status : "";
  const permission = ACTION_PERMISSIONS[action];
  if (!permission) return NextResponse.json({ error: "Unknown action" }, { status: 400 });
  const managesBallot = action === "OPEN_HASH_BALLOT" || action === "SEAL_HASH_BALLOT" || action === "REVEAL_HASH_BALLOT";
  const canManageFinal = managesBallot && body.stage === "FINAL" && hasPermission(user.memberships, cycleId, "DECIDE");
  if (!cycleId || (!canManageFinal && !hasPermission(user.memberships, cycleId, permission))) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (action === "SET_CYCLE_STATUS" && !CYCLE_STATUSES.has(status as CycleStatus)) return NextResponse.json({ error: "Invalid cycle status" }, { status: 400 });
  if (action === "SET_ROUND_STATUS" && !ROUND_STATUSES.has(status as RoundStatus)) return NextResponse.json({ error: "Invalid round status" }, { status: 400 });
  if (action === "SET_APPLICATION_STATUS" && !APPLICATION_STATUSES.has(status as ApplicationStatus)) return NextResponse.json({ error: "Invalid application status" }, { status: 400 });
  const memberRole = isMemberRole(body.role) ? body.role : null;
  if (action === "SET_MEMBER_ROLE" && (!memberRole || typeof body.userId !== "string" || !body.userId)) return NextResponse.json({ error: "Invalid member role" }, { status: 400 });
  const committeeOnly = hasPermission(user.memberships, cycleId, "RECRUITMENT_OPERATIONS") && !hasPermission(user.memberships, cycleId, "MANAGE_CYCLE");
  if (action === "SET_APPLICATION_STATUS" && committeeOnly && COMMITTEE_DENIED_STATUSES.has(status)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const supabase = await createClient();
  let data: unknown;
  let error: { code?: string; message: string } | null = null;

  if (action === "ADD_USER") {
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    const name = typeof body.name === "string" ? body.name.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";
    const role = typeof body.role === "string" && ["MEMBER", "BOARD", "PANEL", "RECRUITMENT_COMMITTEE"].includes(body.role) ? body.role as "MEMBER" | "BOARD" | "PANEL" | "RECRUITMENT_COMMITTEE" : "MEMBER";
    if (!email || !name || !hasValidClerkPasswordLength(password)) return NextResponse.json({ error: `Valid name, email, and a password between ${CLERK_PASSWORD_MIN_LENGTH} and ${CLERK_PASSWORD_MAX_LENGTH} characters are required` }, { status: 400 });
    const admin = createAdminClient();
    const clerkIssuer = requireClerkIssuer();
    const clerk = createClerkClient({ secretKey: requireEnv("CLERK_SECRET_KEY") });
    const [firstName, ...lastName] = name.split(/\s+/);
    let created: Awaited<ReturnType<typeof clerk.users.createUser>>;
    try {
      created = await withClerkTimeout(() => clerk.users.createUser({
        emailAddress: [email], password, firstName, lastName: lastName.join(" ") || undefined,
      }));
    } catch (createError) {
      if (creationOutcomeIsUncertain(createError)) {
        const incident = await recordProvisioningFailure(admin, { cycleId, requestedBy: user.id, email, clerkUserId: null, appUserId: null, phase: "CREATE_ACCOUNT", clerkCleanupFailed: false, profileCleanupFailed: false });
        return NextResponse.json(incident, { status: 500 });
      }
      operationalLog("warn", { event: "provisioning.create_rejected", code: "CLIENT_REJECTION" });
      return NextResponse.json({ error: "The account could not be created. Check the details or use Add existing account if it already exists." }, { status: 409 });
    }
    const identity = await admin.rpc("ensure_external_identity", {
      identity_issuer: clerkIssuer, identity_subject: created.id,
      identity_email: email, identity_display_name: name,
    }).then((result) => result, () => ({ data: null, error: { code: "", message: "transport unavailable" } }));
    const appUserId = identity.data;
    const identityError = identity.error;
    // An unknown acknowledgement can follow a committed identity write. Preserve
    // the account for reconciliation; never guess that an unacknowledged write failed.
    if (identityError && !new Set(["22023", "23505", "42501"]).has(identityError.code ?? "")) {
      return NextResponse.json(await recordProvisioningFailure(admin, { cycleId, requestedBy: user.id, email, clerkUserId: created.id, appUserId, phase: "IDENTITY_LINK", clerkCleanupFailed: false, profileCleanupFailed: false }), { status: 500 });
    }
    if (identityError) {
      const rollbackError = await withClerkTimeout(() => clerk.users.deleteUser(created.id)).then(() => null, (deleteError: unknown) => deleteError);
      if (rollbackError) {
        return NextResponse.json(await recordProvisioningFailure(admin, { cycleId, requestedBy: user.id, email, clerkUserId: created.id, appUserId: null, phase: "IDENTITY_LINK", clerkCleanupFailed: true, profileCleanupFailed: false }), { status: 500 });
      }
      return NextResponse.json({ error: "Could not provision user" }, { status: 500 });
    }
    if (!appUserId) {
      return NextResponse.json(await recordProvisioningFailure(admin, { cycleId, requestedBy: user.id, email, clerkUserId: created.id, appUserId: null, phase: "IDENTITY_LINK", clerkCleanupFailed: false, profileCleanupFailed: false }), { status: 500 });
    }
    const membership = await supabase.rpc("grant_membership", { target_user_id: appUserId, target_cycle_id: cycleId, target_role: role })
      .then((result) => result, () => ({ data: null, error: { code: "", message: "transport unavailable" } }));
    if (membership.error || typeof membership.data !== "string" || !membership.data.trim()) {
      // Identity reconciliation can claim existing allowlisted memberships. A later
      // grant failure does not establish ownership of every profile side effect;
      // deleting the account/profile could remove legitimate access. Preserve the
      // partial state and route it to its owner instead of destructive compensation.
      return NextResponse.json(await recordProvisioningFailure(admin, { cycleId, requestedBy: user.id, email, clerkUserId: created.id, appUserId, phase: "MEMBERSHIP_GRANT", clerkCleanupFailed: false, profileCleanupFailed: false }), { status: 500 });
    }
    data = membership.data;
  } else if (action === "ADD_EXISTING_USER") {
    const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
    if (!email || !memberRole) return NextResponse.json({ error: "Valid email and role are required" }, { status: 400 });
    const admin = createAdminClient();
    const clerk = createClerkClient({ secretKey: requireEnv("CLERK_SECRET_KEY") });
    let existingUser: Awaited<ReturnType<typeof clerk.users.getUserList>>["data"][number] | undefined;
    try {
      existingUser = (await withClerkTimeout(() => clerk.users.getUserList({ emailAddress: [email], limit: 2 }))).data
        .find((candidate) => candidate.emailAddresses.some((address) => address.emailAddress.toLowerCase() === email));
    } catch {
      operationalLog("error", { event: "provisioning.lookup_failed", code: "PROVIDER_UNAVAILABLE" });
      return NextResponse.json({ error: "Could not look up the account" }, { status: 500 });
    }
    if (!existingUser) return NextResponse.json({ error: "No authentication account uses that email" }, { status: 404 });
    const existingName = [existingUser.firstName, existingUser.lastName].filter(Boolean).join(" ") || existingUser.username || email.split("@")[0];
    const externalId = typeof existingUser.externalId === "string" && /^[0-9a-f-]{36}$/i.test(existingUser.externalId)
      ? existingUser.externalId
      : undefined;
    const identity = await admin.rpc("ensure_external_identity", {
      identity_issuer: requireClerkIssuer(), identity_subject: existingUser.id,
      identity_email: email, identity_display_name: existingName,
      existing_app_user_id: externalId,
    }).then((result) => result, () => ({ data: null, error: { code: "", message: "transport unavailable" } }));
    const appUserId = identity.data;
    if (identity.error || !appUserId) {
      return NextResponse.json(await recordProvisioningFailure(admin, { cycleId, requestedBy: user.id, email, clerkUserId: existingUser.id, appUserId: appUserId || null, phase: "IDENTITY_LINK", clerkCleanupFailed: false, profileCleanupFailed: false }), { status: 500 });
    }
    const membership = await supabase.rpc("grant_membership", { target_user_id: appUserId, target_cycle_id: cycleId, target_role: memberRole })
      .then((result) => result, () => ({ data: null, error: { code: "", message: "transport unavailable" } }));
    if (membership.error || typeof membership.data !== "string" || !membership.data.trim()) {
      return NextResponse.json(await recordProvisioningFailure(admin, { cycleId, requestedBy: user.id, email, clerkUserId: existingUser.id, appUserId, phase: "MEMBERSHIP_GRANT", clerkCleanupFailed: false, profileCleanupFailed: false }), { status: 500 });
    }
    data = membership.data;
  } else if (action === "SET_MEMBER_ROLE") {
    if (!memberRole) return NextResponse.json({ error: "Invalid member role" }, { status: 400 });
    ({ data, error } = await supabase.rpc("set_membership_role", { target_user_id: String(body.userId), target_cycle_id: cycleId, target_role: memberRole }));
  } else if (action === "DEACTIVATE_MEMBERSHIP") {
    const userId = typeof body.userId === "string" ? body.userId : "";
    const reason = typeof body.reason === "string" ? body.reason.trim() : "";
    if (!userId || !reason) return NextResponse.json({ error: "A user and reason are required" }, { status: 400 });
    ({ data, error } = await supabase.rpc("deactivate_cycle_membership", { target_user_id: userId, target_cycle_id: cycleId, revocation_reason: reason }));
  } else if (action === "RESTORE_MEMBERSHIP") {
    const userId = typeof body.userId === "string" ? body.userId : "";
    if (!userId) return NextResponse.json({ error: "A user is required" }, { status: 400 });
    ({ data, error } = await supabase.rpc("restore_cycle_membership", { target_user_id: userId, target_cycle_id: cycleId }));
  } else if (action === "ADD_APPLICANT") {
    ({ data, error } = await supabase.rpc("add_applicant", { target_cycle_id: cycleId, applicant_name: String(body.name ?? ""), applicant_contact: String(body.contact ?? "") }));
  } else if (action === "ASSIGN") {
    ({ data, error } = await supabase.rpc("assign_evaluator", { target_cycle_id: cycleId, target_round_id: String(body.roundId ?? ""), target_application_id: String(body.applicationId ?? ""), target_evaluator_id: String(body.evaluatorId ?? "") }));
  } else if (action === "UNASSIGN") {
    const assignmentId = typeof body.assignmentId === "string" ? body.assignmentId : "";
    if (!assignmentId) return NextResponse.json({ error: "An assignment is required" }, { status: 400 });
    ({ data, error } = await supabase.rpc("unassign_evaluator", { target_assignment_id: assignmentId }));
  } else if (action === "REASSIGN") {
    const assignmentId = typeof body.assignmentId === "string" ? body.assignmentId : "";
    const evaluatorId = typeof body.evaluatorId === "string" ? body.evaluatorId : "";
    if (!assignmentId || !evaluatorId) return NextResponse.json({ error: "An assignment and evaluator are required" }, { status: 400 });
    ({ data, error } = await supabase.rpc("reassign_evaluator", { target_assignment_id: assignmentId, replacement_evaluator_id: evaluatorId }));
  } else if (action === "SET_ROUND_STATUS") {
    const { roundId, expectedStatus } = body;
    const review = parseRoundCloseSummary(body.review);
    if (typeof roundId !== "string" || !roundId || roundId.length > 200 || roundId.trim() !== roundId
      || typeof expectedStatus !== "string" || !ROUND_STATUSES.has(expectedStatus as RoundStatus)
      || expectedStatus === status || !canTransitionRound(expectedStatus, status)
      || (status === "FROZEN" ? !review || review.roundId !== roundId || review.roundStatus !== expectedStatus : body.review !== undefined)) {
      return NextResponse.json({ error: "Review the current round before changing its status." }, { status: 400 });
    }
    ({ data, error } = await supabase.rpc("set_reviewed_round_status", {
      target_cycle_id: cycleId, target_round_id: roundId, expected_status: expectedStatus as RoundStatus,
      next_status: status as RoundStatus, ...(review && { reviewed_coverage: review }),
    }));
    if (error?.code === "55000") {
      return NextResponse.json({ error: "Round status or coverage changed. Review the latest counts before continuing." }, { status: 409 });
    }
    if (!error) {
      if (!data || typeof data !== "object" || Array.isArray(data) || !("cycleId" in data) || data.cycleId !== cycleId
        || !("roundId" in data) || data.roundId !== roundId || !("previousStatus" in data) || data.previousStatus !== expectedStatus
        || !("status" in data) || data.status !== status) {
        return NextResponse.json({ error: "Couldn’t confirm this change. Reload the round before continuing." }, { status: 502 });
      }
      return NextResponse.json({ ok: true, action, cycleId, roundId, previousStatus: expectedStatus, status }, { status: 201 });
    }
  } else if (action === "SET_CYCLE_STATUS" || action === "SET_CYCLE_WINDOW" || action === "SET_APPLICATION_QUESTIONS") {
    if (!isCycleRevision(body.expectedRevision)) {
      return NextResponse.json({ error: "Reload the saved settings before making a change." }, { status: 400 });
    }
    let change: Json;
    if (action === "SET_CYCLE_WINDOW") {
      const opensAt = parseOffsetDateTime(body.opensAt);
      const closesAt = parseOffsetDateTime(body.closesAt);
      if (!opensAt || !closesAt || closesAt <= opensAt) {
        return NextResponse.json({ error: "Applications must have a valid opening and later closing time" }, { status: 400 });
      }
      change = { action, opensAt: opensAt.toISOString(), closesAt: closesAt.toISOString() };
    } else if (action === "SET_APPLICATION_QUESTIONS") {
      if (!Array.isArray(body.questions)) return NextResponse.json({ error: "Questions must be a list" }, { status: 400 });
      change = { action, questions: body.questions as Json };
    } else {
      change = { action, status };
    }
    ({ data, error } = await supabase.rpc("save_cycle_settings", {
      target_cycle_id: cycleId, expected_revision: body.expectedRevision, change,
    }));
    if (error?.code === "55000") {
      const reason = error.message === "cycle settings changed"
        ? "Someone changed these settings. Copy any unsaved edits, reload the saved version and review it before saving."
        : error.message === "applications already submitted" ? "Submissions have started. The questions are locked."
        : error.message === "rounds remain open" ? "Freeze or finalize every round before decision lock."
        : "This change isn’t available in the current phase. Reload the cycle to check its status.";
      return NextResponse.json({ error: reason }, { status: 409 });
    }
    if (!error) {
      // Before the receipt check: an unconfirmed change may still have been saved.
      if (action !== "SET_APPLICATION_QUESTIONS") refreshPublicPages();
      if (!isSettingsReceipt(data, cycleId, action, body.expectedRevision, action === "SET_CYCLE_STATUS" ? status : undefined)) {
        return NextResponse.json({ error: "Couldn’t confirm the change. Reload the saved settings." }, { status: 502 });
      }
      return NextResponse.json({ ok: true, action, cycleId, status: data.status,
        previousRevision: data.previousRevision, revision: data.revision }, { status: 201 });
    }
  } else if (action === "SET_HASH_STAGE") {
    // Only an explicit null closes the stage. A malformed start request
    // must never remove the room's current openings.
    const stage = body.stage;
    if (stage === null) {
      ({ data, error } = await supabase.rpc("close_hash_stage", { target_cycle_id: cycleId }));
    } else {
      const quorum = Number(body.quorum);
      if (typeof stage !== "string" || !HASH_STAGES.includes(stage as HashStage)) return NextResponse.json({ error: "Invalid hash stage" }, { status: 400 });
      if (!Number.isInteger(quorum) || quorum < 1 || quorum > 500) return NextResponse.json({ error: "Quorum must be between 1 and 500" }, { status: 400 });
      ({ data, error } = await supabase.rpc("open_hash_stage", { target_cycle_id: cycleId, stage, quorum }));
    }
  } else if (managesBallot) {
    const applicationId = typeof body.applicationId === "string" ? body.applicationId : "";
    const stage = typeof body.stage === "string" ? body.stage : "";
    if (!applicationId.trim() || (stage !== "FINAL" && !HASH_STAGES.includes(stage as HashStage))) {
      return NextResponse.json({ error: "An applicant and a valid Hash stage are required" }, { status: 400 });
    }
    const rpc = action === "OPEN_HASH_BALLOT" ? "open_hash_ballot"
      : action === "SEAL_HASH_BALLOT" ? "seal_hash_ballot" : "reveal_hash_ballot";
    ({ data, error } = await supabase.rpc(rpc, { target_cycle_id: cycleId, target_application_id: applicationId, expected_stage: stage }));
    if (!error) {
      const headers = { "Cache-Control": "no-store" };
      if (action === "OPEN_HASH_BALLOT" && data === true) return NextResponse.json({ id: true }, { status: 201, headers });
      const tally = readRoomTally(data);
      if (tally?.applicationId === applicationId && (
        (action === "SEAL_HASH_BALLOT" && tally.outcome === "SEALED")
        || (action === "REVEAL_HASH_BALLOT" && (tally.outcome === "OFFER" || tally.outcome === "REJECT"))
      )) return NextResponse.json({ tally }, { headers });
      // The write may have committed. A 5xx asks the deck to reload before retrying.
      return NextResponse.json({ error: "Reload the Hash room to check the ballot." }, { status: 502, headers });
    }
  } else if (action === "APPLY_STAGE_HASH") {
    const applicationId = body.applicationId;
    const stage = body.stage;
    if (typeof stage !== "string" || !HASH_STAGES.includes(stage as HashStage)) {
      return NextResponse.json({ error: "Invalid Hash stage" }, { status: 400 });
    }
    if (body.applyAll === true && applicationId === undefined) {
      ({ data, error } = await supabase.rpc("apply_stage_hash_results", { target_cycle_id: cycleId, expected_stage: stage }));
    } else if (body.applyAll === undefined && typeof applicationId === "string" && applicationId.trim()) {
      ({ data, error } = await supabase.rpc("apply_stage_hash_result", { target_application_id: applicationId, expected_cycle_id: cycleId, expected_stage: stage }));
    } else {
      return NextResponse.json({ error: "Select one applicant or explicitly apply all revealed results." }, { status: 400 });
    }
  } else if (action === "SET_HASH_PRESENTING") {
    // null clears the cursor; the RPC checks the applicant belongs to the cycle.
    ({ data, error } = await supabase.rpc("set_hash_presenting", { target_cycle_id: cycleId, target_application_id: body.applicationId === null ? null : String(body.applicationId ?? "") }));
  } else if (action === "SET_RUBRIC_CRITERIA") {
    // Shape only again. The RPC owns the round-status gate, the version bump
    // when a rubric has already been scored against, and every field rule.
    if (!Array.isArray(body.criteria)) return NextResponse.json({ error: "Criteria must be a list" }, { status: 400 });
    if (typeof body.roundId !== "string" || !body.roundId) return NextResponse.json({ error: "Round is required" }, { status: 400 });
    ({ data, error } = await supabase.rpc("set_rubric_criteria", { target_round_id: body.roundId, criteria: body.criteria as Json }));
  } else if (action === "CLONE_CYCLE") {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name || name.length > 120) return NextResponse.json({ error: "A cycle name is required" }, { status: 400 });
    ({ data, error } = await supabase.rpc("clone_cycle", { source_cycle_id: cycleId, cycle_name: name }));
  } else if (action === "SET_APPLICATION_STATUS") {
    const { applicationId, expectedStatus } = body;
    if (typeof applicationId !== "string" || !applicationId.trim() || applicationId.length > 100
      || typeof expectedStatus !== "string" || !isPipelineStatus(expectedStatus)
      || expectedStatus === status || !isPipelineStatus(status) || !canTransitionApplication(expectedStatus, status)
      || status === "INVITED") {
      return NextResponse.json({ error: "Refresh the roster and select a valid stage change." }, { status: 400 });
    }
    ({ data, error } = await supabase.rpc("move_application_stage", {
      target_cycle_id: cycleId, target_application_id: applicationId, expected_status: expectedStatus, next_status: status,
    }));
    if (error?.code === "55000") {
      return NextResponse.json({ error: "The stage or round setup changed. Refresh the roster and check the current stage." }, { status: 409 });
    }
    if (!error) {
      if (!data || typeof data !== "object" || !("cycleId" in data) || data.cycleId !== cycleId
        || !("applicationId" in data) || data.applicationId !== applicationId
        || !("previousStatus" in data) || data.previousStatus !== expectedStatus || !("status" in data) || data.status !== status) {
        return NextResponse.json({ error: "Couldn’t confirm the stage change. Reload the roster." }, { status: 502 });
      }
      return NextResponse.json({ ok: true, action, cycleId, applicationId, previousStatus: expectedStatus, status }, { status: 201 });
    }
  } else if (action === "ADVANCE_SPEED_DATING") {
    const applicationIds = body.applicationIds;
    if (!Array.isArray(applicationIds) || !applicationIds.length || applicationIds.length > 200
      || !applicationIds.every((value) => typeof value === "string" && value.length > 0 && value.length <= 100 && value.trim() === value)
      || new Set(applicationIds).size !== applicationIds.length) {
      return NextResponse.json({ error: "Select between 1 and 200 distinct applicants" }, { status: 400 });
    }
    ({ data, error } = await (supabase.rpc as unknown as (
      name: string,
      args: Record<string, unknown>,
    ) => PromiseLike<{ data: unknown; error: { code?: string; message: string } | null }>)("advance_to_speed_dating", {
      target_cycle_id: cycleId,
      target_application_ids: applicationIds,
    }));
  } else if (action === "CREATE_SLOT") {
    const startsAt = parseOffsetDateTime(body.startsAt);
    const endsAt = parseOffsetDateTime(body.endsAt);
    const capacity = Number(body.capacity ?? 8);
    if (!startsAt || !endsAt || endsAt <= startsAt || !Number.isInteger(capacity) || capacity < 1 || capacity > 80) {
      return NextResponse.json({ error: "Slot times or capacity are invalid" }, { status: 400 });
    }
    ({ data, error } = await supabase.rpc("create_event_slot", {
      target_event_id: String(body.eventId ?? ""),
      slot_starts_at: startsAt.toISOString(),
      slot_ends_at: endsAt.toISOString(),
      slot_capacity: capacity,
    }));
  } else if (action === "SET_EVENT_GRADING") {
    ({ data, error } = await supabase.rpc("set_event_grading", { target_event_id: String(body.eventId ?? ""), enabled: Boolean(body.enabled) }));
  } else if (action === "CREATE_GROUP") {
    ({ data, error } = await supabase.rpc("create_case_group", { target_cycle_id: cycleId, group_name: String(body.name ?? ""), group_prompt: String(body.prompt ?? "") }));
  } else if (action === "FORM_GROUPS") {
    ({ data, error } = await supabase.rpc("form_case_groups", { target_cycle_id: cycleId, group_size: Number(body.groupSize ?? 3) }));
  } else if (action === "ASSIGN_GROUP") {
    ({ data, error } = await supabase.rpc("assign_case_group", { target_group_id: String(body.groupId ?? ""), target_application_id: String(body.applicationId ?? "") }));
  } else if (action === "UNASSIGN_GROUP") {
    ({ data, error } = await supabase.rpc("unassign_case_group", { target_group_id: String(body.groupId ?? ""), target_application_id: String(body.applicationId ?? "") }));
  } else if (action === "DELETE_GROUP") {
    ({ data, error } = await supabase.rpc("delete_case_group", { target_group_id: String(body.groupId ?? "") }));
  }

  if (error) {
    operationalLog("error", { event: "admin.action_failed", code: action });
    const { body: errorBody, status } = managesBallot || action === "APPLY_STAGE_HASH"
      ? mapRpcErrorVerbose(error, "Could not update the Hash ballot")
      : mapRpcError(error);
    return NextResponse.json(errorBody, { status });
  }
  if (action === "CLONE_CYCLE") refreshPublicPages();
  if (action === "SET_RUBRIC_CRITERIA") {
    if (typeof data !== "string" || !data.trim()) return NextResponse.json({ error: "Scoring guide save could not be confirmed. It may already be saved; reload the current guide before another save." }, { status: 500 });
    return NextResponse.json({ id: data, roundId: body.roundId }, { status: 201 });
  }
  return NextResponse.json(data === undefined || data === null ? { ok: true } : { id: data }, { status: 201 });
}

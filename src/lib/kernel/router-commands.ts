import { parseOffsetDateTime } from "@/lib/date-time";
import { CLERK_PASSWORD_MAX_LENGTH, CLERK_PASSWORD_MIN_LENGTH, hasValidClerkPasswordLength } from "@/lib/clerk-password";
import { defineCommand, type CommandDefinition, type Validation, type Validator } from "@/lib/kernel/command";
import { provisionExistingAccount, provisionNewAccount, settleProvisioning } from "@/lib/kernel/member-provisioning";
import { HASH_STAGES, type HashStage } from "@/lib/hash-tally";
import { PIPELINE_STATUSES } from "@/lib/workflow";

// The commands that replaced the 30-action `/api/admin/rush` router. Each one parses
// exactly what its action parsed, and names the SQL function (`cmd_*`, migration
// 20261218170000) that does the whole job. Access is decided there from the resource
// the command names, never from the `cycleId` the browser sends: `cycleId` is checked
// against the resource's own cycle and refused when they differ.
//
// The router applied no rate limit, so these carry none.
//
// Old action -> command:
//   ADD_USER membership.provision        ADD_EXISTING_USER membership.add_existing
//   SET_MEMBER_ROLE membership.set_role  DEACTIVATE_MEMBERSHIP membership.deactivate
//   RESTORE_MEMBERSHIP membership.restore
//   ADD_APPLICANT applicant.add          SET_APPLICATION_STATUS application.set_status
//   ADVANCE_SPEED_DATING application.advance_speed_dating
//   ASSIGN assignment.assign             UNASSIGN assignment.unassign   REASSIGN assignment.reassign
//   CREATE_SLOT slot.create              SET_EVENT_GRADING event.set_grading
//   CREATE_GROUP group.create   FORM_GROUPS group.form   ASSIGN_GROUP group.assign
//   UNASSIGN_GROUP group.unassign   DELETE_GROUP group.delete
//   SET_HASH_STAGE hash.set_stage        OPEN/SEAL/REVEAL_HASH_BALLOT hash.open_ballot / hash.seal_ballot / hash.reveal_ballot
//   APPLY_STAGE_HASH hash.apply_stage    SET_HASH_PRESENTING hash.set_presenting
//   SET_CYCLE_WINDOW cycle.set_window    SET_APPLICATION_QUESTIONS cycle.set_questions
//   SET_RUBRIC_CRITERIA rubric.set_criteria   CLONE_CYCLE cycle.clone
//   SET_ROUND_STATUS round.transition    SET_CYCLE_STATUS cycle.transition (registry.ts)

export const ROUTER_MAX_BYTES = 64 * 1024;
const MAX_ID = 200;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MEMBER_ROLES = ["MEMBER", "BOARD", "PANEL", "OWNER", "RECRUITMENT_COMMITTEE"] as const;
type MemberRole = (typeof MEMBER_ROLES)[number];
const NEW_ACCOUNT_ROLES: readonly MemberRole[] = ["MEMBER", "BOARD", "PANEL", "RECRUITMENT_COMMITTEE"];

type Body = Record<string, unknown>;
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

function isMemberRole(value: unknown): value is MemberRole {
  return typeof value === "string" && MEMBER_ROLES.some((role) => role === value);
}
// A record id: present, bounded and free of stray whitespace.
function isId(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= MAX_ID && value.trim() === value;
}
function text(value: unknown): string {
  return typeof value === "string" ? value : "";
}

// Wraps a parser with the shared envelope: a JSON object that names a cycle.
function input<T extends { cycleId: string }>(parse: (body: Body) => Validation<Omit<T, "cycleId">>): Validator<T> {
  return (raw) => {
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return fail("Invalid payload.");
    const body = raw as Body;
    if (!isId(body.cycleId)) return fail("A cycle is required.");
    const parsed = parse(body);
    if (!parsed.ok) return parsed;
    return { ok: true, value: { cycleId: body.cycleId, ...parsed.value } as T };
  };
}

function command<T extends { cycleId: string }>(
  name: string,
  rpc: string,
  parse: (body: Body) => Validation<Omit<T, "cycleId">>,
  args: (value: T) => Record<string, unknown>,
  extra: Partial<CommandDefinition<T>> = {},
): CommandDefinition<T> {
  return defineCommand<T>({ name, rpc, input: input<T>(parse), args, maxBytes: ROUTER_MAX_BYTES, ...extra });
}

const ok = <T>(value: T): Validation<T> => ({ ok: true, value });

// ------------------------------------------------------------------ membership

export type NewAccountInput = { cycleId: string; email: string; name: string; password: string; role: MemberRole };
export type ExistingAccountInput = { cycleId: string; email: string; role: MemberRole };

export const membershipProvision = command<NewAccountInput>("membership.provision", "cmd_membership_grant", (body) => {
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const password = typeof body.password === "string" ? body.password : "";
  const role = typeof body.role === "string" && NEW_ACCOUNT_ROLES.some((allowed) => allowed === body.role) ? (body.role as MemberRole) : "MEMBER";
  if (!email || !name || !hasValidClerkPasswordLength(password)) {
    return fail(`Valid name, email, and a password between ${CLERK_PASSWORD_MIN_LENGTH} and ${CLERK_PASSWORD_MAX_LENGTH} characters are required`);
  }
  return ok({ email, name, password, role });
}, (value) => ({ p_cycle_id: value.cycleId, p_role: value.role }), { prepare: provisionNewAccount, settle: settleProvisioning });

export const membershipAddExisting = command<ExistingAccountInput>("membership.add_existing", "cmd_membership_grant", (body) => {
  const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
  if (!email || !isMemberRole(body.role)) return fail("Valid email and role are required");
  return ok({ email, role: body.role });
}, (value) => ({ p_cycle_id: value.cycleId, p_role: value.role }), { prepare: provisionExistingAccount, settle: settleProvisioning });

export const membershipSetRole = command<{ cycleId: string; userId: string; role: MemberRole }>("membership.set_role", "cmd_membership_set_role", (body) => {
  if (!isMemberRole(body.role) || typeof body.userId !== "string" || !UUID.test(body.userId)) return fail("Invalid member role");
  return ok({ userId: body.userId.toLowerCase(), role: body.role });
}, (value) => ({ p_cycle_id: value.cycleId, p_user_id: value.userId, p_role: value.role }));

export const membershipDeactivate = command<{ cycleId: string; userId: string; reason: string }>("membership.deactivate", "cmd_membership_deactivate", (body) => {
  const userId = typeof body.userId === "string" ? body.userId : "";
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";
  if (!UUID.test(userId) || !reason) return fail("A user and reason are required");
  return ok({ userId: userId.toLowerCase(), reason });
}, (value) => ({ p_cycle_id: value.cycleId, p_user_id: value.userId, p_reason: value.reason }));

export const membershipRestore = command<{ cycleId: string; userId: string }>("membership.restore", "cmd_membership_restore", (body) => {
  const userId = typeof body.userId === "string" ? body.userId : "";
  if (!UUID.test(userId)) return fail("A user is required");
  return ok({ userId: userId.toLowerCase() });
}, (value) => ({ p_cycle_id: value.cycleId, p_user_id: value.userId }));

// ------------------------------------------------------------------ applicants

export const applicantAdd = command<{ cycleId: string; name: string; contact: string }>("applicant.add", "cmd_applicant_add", (body) =>
  ok({ name: text(body.name), contact: text(body.contact) }),
(value) => ({ p_cycle_id: value.cycleId, p_name: value.name, p_contact: value.contact }));

export const applicationSetStatus = command<{ cycleId: string; applicationId: string; status: string }>("application.set_status", "cmd_application_set_status", (body) => {
  if (typeof body.status !== "string" || !PIPELINE_STATUSES.some((status) => status === body.status)) return fail("Invalid application status");
  if (!isId(body.applicationId)) return fail("An applicant is required");
  return ok({ applicationId: body.applicationId, status: body.status });
}, (value) => ({ p_cycle_id: value.cycleId, p_application_id: value.applicationId, p_status: value.status }));

export const applicationAdvanceSpeedDating = command<{ cycleId: string; applicationIds: string[] }>("application.advance_speed_dating", "cmd_application_advance_speed_dating", (body) => {
  const applicationIds = Array.isArray(body.applicationIds)
    ? body.applicationIds.filter((value): value is string => typeof value === "string" && value.length > 0)
    : [];
  if (applicationIds.length === 0 || applicationIds.length > 200 || new Set(applicationIds).size !== applicationIds.length) {
    return fail("Select between 1 and 200 distinct applicants");
  }
  return ok({ applicationIds });
}, (value) => ({ p_cycle_id: value.cycleId, p_application_ids: value.applicationIds }));

// ----------------------------------------------------------------- assignments

export const assignmentAssign = command<{ cycleId: string; roundId: string; applicationId: string; evaluatorId: string }>("assignment.assign", "cmd_assignment_assign", (body) => {
  if (!isId(body.roundId) || !isId(body.applicationId) || typeof body.evaluatorId !== "string" || !UUID.test(body.evaluatorId)) {
    return fail("A round, applicant and evaluator are required");
  }
  return ok({ roundId: body.roundId, applicationId: body.applicationId, evaluatorId: body.evaluatorId.toLowerCase() });
}, (value) => ({ p_cycle_id: value.cycleId, p_round_id: value.roundId, p_application_id: value.applicationId, p_evaluator_id: value.evaluatorId }));

export const assignmentUnassign = command<{ cycleId: string; assignmentId: string }>("assignment.unassign", "cmd_assignment_unassign", (body) => {
  if (!isId(body.assignmentId)) return fail("An assignment is required");
  return ok({ assignmentId: body.assignmentId });
}, (value) => ({ p_cycle_id: value.cycleId, p_assignment_id: value.assignmentId }));

export const assignmentReassign = command<{ cycleId: string; assignmentId: string; evaluatorId: string }>("assignment.reassign", "cmd_assignment_reassign", (body) => {
  if (!isId(body.assignmentId) || typeof body.evaluatorId !== "string" || !UUID.test(body.evaluatorId)) return fail("An assignment and evaluator are required");
  return ok({ assignmentId: body.assignmentId, evaluatorId: body.evaluatorId.toLowerCase() });
}, (value) => ({ p_cycle_id: value.cycleId, p_assignment_id: value.assignmentId, p_evaluator_id: value.evaluatorId }));

// --------------------------------------------------------------- events, slots

export const slotCreate = command<{ cycleId: string; eventId: string; startsAt: string; endsAt: string; capacity: number }>("slot.create", "cmd_slot_create", (body) => {
  const startsAt = parseOffsetDateTime(body.startsAt);
  const endsAt = parseOffsetDateTime(body.endsAt);
  const capacity = Number(body.capacity ?? 8);
  if (!isId(body.eventId) || !startsAt || !endsAt || endsAt <= startsAt || !Number.isInteger(capacity) || capacity < 1 || capacity > 80) {
    return fail("Slot times or capacity are invalid");
  }
  return ok({ eventId: body.eventId, startsAt: startsAt.toISOString(), endsAt: endsAt.toISOString(), capacity });
}, (value) => ({ p_cycle_id: value.cycleId, p_event_id: value.eventId, p_starts_at: value.startsAt, p_ends_at: value.endsAt, p_capacity: value.capacity }));

export const eventSetGrading = command<{ cycleId: string; eventId: string; enabled: boolean }>("event.set_grading", "cmd_event_set_grading", (body) => {
  if (!isId(body.eventId) || typeof body.enabled !== "boolean") return fail("An event and a setting are required");
  return ok({ eventId: body.eventId, enabled: body.enabled });
}, (value) => ({ p_cycle_id: value.cycleId, p_event_id: value.eventId, p_enabled: value.enabled }));

// ----------------------------------------------------------------- case groups

export const groupCreate = command<{ cycleId: string; name: string; prompt: string }>("group.create", "cmd_group_create", (body) =>
  ok({ name: text(body.name), prompt: text(body.prompt) }),
(value) => ({ p_cycle_id: value.cycleId, p_name: value.name, p_prompt: value.prompt }));

export const groupForm = command<{ cycleId: string; groupSize: number }>("group.form", "cmd_group_form", (body) => {
  const groupSize = Number(body.groupSize ?? 3);
  if (!Number.isInteger(groupSize)) return fail("Choose a whole number for the team size");
  return ok({ groupSize });
}, (value) => ({ p_cycle_id: value.cycleId, p_group_size: value.groupSize }));

export const groupAssign = command<{ cycleId: string; groupId: string; applicationId: string }>("group.assign", "cmd_group_assign", (body) => {
  if (!isId(body.groupId) || !isId(body.applicationId)) return fail("A team and an applicant are required");
  return ok({ groupId: body.groupId, applicationId: body.applicationId });
}, (value) => ({ p_cycle_id: value.cycleId, p_group_id: value.groupId, p_application_id: value.applicationId }));

export const groupUnassign = command<{ cycleId: string; groupId: string; applicationId: string }>("group.unassign", "cmd_group_unassign", (body) => {
  if (!isId(body.groupId) || !isId(body.applicationId)) return fail("A team and an applicant are required");
  return ok({ groupId: body.groupId, applicationId: body.applicationId });
}, (value) => ({ p_cycle_id: value.cycleId, p_group_id: value.groupId, p_application_id: value.applicationId }));

export const groupDelete = command<{ cycleId: string; groupId: string }>("group.delete", "cmd_group_delete", (body) => {
  if (!isId(body.groupId)) return fail("A team is required");
  return ok({ groupId: body.groupId });
}, (value) => ({ p_cycle_id: value.cycleId, p_group_id: value.groupId }));

// ------------------------------------------------------------------- Hash room

type StageInput = { cycleId: string; stage: HashStage | null; quorum: number | null };
// Only an explicit null closes the stage. A malformed start request must never
// remove the room's current openings.
export const hashSetStage = command<StageInput>("hash.set_stage", "cmd_hash_set_stage", (body) => {
  if (body.stage === null) return ok({ stage: null, quorum: null });
  const quorum = Number(body.quorum);
  if (typeof body.stage !== "string" || !HASH_STAGES.some((stage) => stage === body.stage)) return fail("Invalid hash stage");
  if (!Number.isInteger(quorum) || quorum < 1 || quorum > 500) return fail("Quorum must be between 1 and 500");
  return ok({ stage: body.stage as HashStage, quorum });
}, (value) => ({ p_cycle_id: value.cycleId, p_stage: value.stage, p_quorum: value.quorum }));

type BallotInput = { cycleId: string; applicationId: string; stage: HashStage | "FINAL" };
function ballot(operation: "open" | "seal" | "reveal") {
  return command<BallotInput>(`hash.${operation}_ballot`, "cmd_hash_ballot", (body) => {
    const applicationId = typeof body.applicationId === "string" ? body.applicationId : "";
    const stage = typeof body.stage === "string" ? body.stage : "";
    if (!applicationId.trim() || applicationId.length > MAX_ID || (stage !== "FINAL" && !HASH_STAGES.some((known) => known === stage))) {
      return fail("An applicant and a valid Hash stage are required");
    }
    return ok({ applicationId, stage: stage as BallotInput["stage"] });
  }, (value) => ({ p_operation: operation, p_cycle_id: value.cycleId, p_application_id: value.applicationId, p_stage: value.stage }));
}
export const hashOpenBallot = ballot("open");
export const hashSealBallot = ballot("seal");
export const hashRevealBallot = ballot("reveal");

type ApplyStageInput = { cycleId: string; stage: HashStage; applicationId: string | null };
// One applicant, or `applyAll: true` for every revealed result; never both, never neither.
export const hashApplyStage = command<ApplyStageInput>("hash.apply_stage", "cmd_hash_apply_stage", (body) => {
  if (typeof body.stage !== "string" || !HASH_STAGES.some((stage) => stage === body.stage)) return fail("Invalid Hash stage");
  const stage = body.stage as HashStage;
  if (body.applyAll === true && body.applicationId === undefined) return ok({ stage, applicationId: null });
  if (body.applyAll === undefined && typeof body.applicationId === "string" && body.applicationId.trim() && body.applicationId.length <= MAX_ID) {
    return ok({ stage, applicationId: body.applicationId });
  }
  return fail("Select one applicant or explicitly apply all revealed results.");
}, (value) => ({ p_cycle_id: value.cycleId, p_stage: value.stage, p_application_id: value.applicationId }));

// null clears the cursor; the database checks the applicant belongs to the cycle.
export const hashSetPresenting = command<{ cycleId: string; applicationId: string | null }>("hash.set_presenting", "cmd_hash_set_presenting", (body) => {
  if (body.applicationId === null) return ok({ applicationId: null });
  if (typeof body.applicationId !== "string" || body.applicationId.length > MAX_ID) return fail("An applicant is required");
  return ok({ applicationId: body.applicationId });
}, (value) => ({ p_cycle_id: value.cycleId, p_application_id: value.applicationId }));

// --------------------------------------------------------- cycle and rubric setup

export const cycleSetWindow = command<{ cycleId: string; opensAt: string; closesAt: string }>("cycle.set_window", "cmd_cycle_set_window", (body) => {
  const opensAt = parseOffsetDateTime(body.opensAt);
  const closesAt = parseOffsetDateTime(body.closesAt);
  if (!opensAt || !closesAt || closesAt <= opensAt) return fail("Applications must have a valid opening and later closing time");
  return ok({ opensAt: opensAt.toISOString(), closesAt: closesAt.toISOString() });
}, (value) => ({ p_cycle_id: value.cycleId, p_opens_at: value.opensAt, p_closes_at: value.closesAt }));

// Shape only. The RPC re-validates every field and owns the real rules (key format,
// prompt length, input type, duplicate keys, and the refusal to edit once a cohort
// has started submitting).
export const cycleSetQuestions = command<{ cycleId: string; questions: unknown[] }>("cycle.set_questions", "cmd_cycle_set_questions", (body) => {
  if (!Array.isArray(body.questions)) return fail("Questions must be a list");
  return ok({ questions: body.questions });
}, (value) => ({ p_cycle_id: value.cycleId, p_questions: value.questions }));

// Shape only again. The RPC owns the round-status gate, the version bump when a rubric
// has already been scored against, and every field rule.
export const rubricSetCriteria = command<{ cycleId: string; roundId: string; criteria: unknown[] }>("rubric.set_criteria", "cmd_rubric_set_criteria", (body) => {
  if (!Array.isArray(body.criteria)) return fail("Criteria must be a list");
  if (!isId(body.roundId)) return fail("Round is required");
  return ok({ roundId: body.roundId, criteria: body.criteria });
}, (value) => ({ p_cycle_id: value.cycleId, p_round_id: value.roundId, p_criteria: value.criteria }));

export const cycleClone = command<{ cycleId: string; name: string }>("cycle.clone", "cmd_cycle_clone", (body) => {
  const name = typeof body.name === "string" ? body.name.trim() : "";
  if (!name || name.length > 120) return fail("A cycle name is required");
  return ok({ name });
}, (value) => ({ p_cycle_id: value.cycleId, p_name: value.name }));

export const routerCommands = [
  membershipProvision, membershipAddExisting, membershipSetRole, membershipDeactivate, membershipRestore,
  applicantAdd, applicationSetStatus, applicationAdvanceSpeedDating,
  assignmentAssign, assignmentUnassign, assignmentReassign,
  slotCreate, eventSetGrading,
  groupCreate, groupForm, groupAssign, groupUnassign, groupDelete,
  hashSetStage, hashOpenBallot, hashSealBallot, hashRevealBallot, hashApplyStage, hashSetPresenting,
  cycleSetWindow, cycleSetQuestions, rubricSetCriteria, cycleClone,
];

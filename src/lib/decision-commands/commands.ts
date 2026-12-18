import { defineCommand, type Validation } from "@/lib/kernel/command";
import { parseReleaseSnapshot } from "@/lib/decision-release";

// The recruitment decision commands behind POST /api/cmd/[name]:
//   decision.record, decision.approve, decision.release, decision.release_batch, offer.respond.
// Validation here only refuses malformed input early. Postgres decides who may do
// what (cmd_decision_* / cmd_offer_respond); there is deliberately no role check.
// The cycle is never taken from the request except for the batch, where the
// database authorizes it against the cycle it names.

export const DECISION_OUTCOMES = ["OFFER", "WAITLIST", "REJECT", "PROCEDURAL_REVIEW"] as const;
export type DecisionOutcome = (typeof DECISION_OUTCOMES)[number];
export const APPROVABLE_STATUSES = ["PENDING", "APPROVED"] as const;
export type OfferResponse = "ACCEPTED" | "DECLINED";

export type DecisionRecordInput = { applicationId: string; outcome: DecisionOutcome; reason: string };
export type DecisionApproveInput = { decisionId: string; expectedStatus: (typeof APPROVABLE_STATUSES)[number] };
export type DecisionReleaseInput = { decisionId: string };
export type DecisionReleaseBatchInput = { cycleId: string; items: NonNullable<ReturnType<typeof parseReleaseSnapshot>> };
export type OfferRespondInput = { applicationId: string; accept: boolean; expectedResponse: OfferResponse | null };

const MAX_ID = 200;
const MAX_REASON = 4000;
const MAX_ITEMS = 2000;
const bad = (error: string) => ({ ok: false as const, error });
const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const onlyKeys = (value: Record<string, unknown>, keys: readonly string[]) =>
  Object.keys(value).length === keys.length && keys.every((key) => key in value);
const id = (value: unknown): value is string => typeof value === "string" && value.length > 0 && value.length <= MAX_ID && value.trim() === value;

export const decisionRecord = defineCommand<DecisionRecordInput>({
  name: "decision.record",
  rpc: "cmd_decision_record",
  maxBytes: 12 * 1024,
  input(input): Validation<DecisionRecordInput> {
    if (!isObject(input) || !onlyKeys(input, ["applicationId", "outcome", "reason"])) return bad("Invalid form.");
    if (!id(input.applicationId)) return bad("An applicant is required.");
    if (typeof input.outcome !== "string" || !(DECISION_OUTCOMES as readonly string[]).includes(input.outcome)) return bad("Choose a valid outcome.");
    const reason = typeof input.reason === "string" ? input.reason.trim() : "";
    if (!reason || reason.length > MAX_REASON) return bad(`Give an evidence-based reason of 1 to ${MAX_REASON} characters.`);
    return { ok: true, value: { applicationId: input.applicationId, outcome: input.outcome as DecisionOutcome, reason } };
  },
  args: (input) => ({ p_application_id: input.applicationId, p_outcome: input.outcome, p_reason: input.reason }),
  rateLimit: { bucket: "cmd-decision" },
});

export const decisionApprove = defineCommand<DecisionApproveInput>({
  name: "decision.approve",
  rpc: "cmd_decision_approve",
  maxBytes: 2 * 1024,
  input(input): Validation<DecisionApproveInput> {
    if (!isObject(input) || !onlyKeys(input, ["decisionId", "expectedStatus"])) return bad("Invalid form.");
    if (!id(input.decisionId)) return bad("A decision is required.");
    if (typeof input.expectedStatus !== "string" || !(APPROVABLE_STATUSES as readonly string[]).includes(input.expectedStatus)) {
      return bad("The current status is required.");
    }
    return { ok: true, value: { decisionId: input.decisionId, expectedStatus: input.expectedStatus as DecisionApproveInput["expectedStatus"] } };
  },
  args: (input) => ({ p_decision_id: input.decisionId, p_expected_status: input.expectedStatus }),
  rateLimit: { bucket: "cmd-decision" },
});

export const decisionRelease = defineCommand<DecisionReleaseInput>({
  name: "decision.release",
  rpc: "cmd_decision_release",
  maxBytes: 2 * 1024,
  input(input): Validation<DecisionReleaseInput> {
    if (!isObject(input) || !onlyKeys(input, ["decisionId"])) return bad("Invalid form.");
    if (!id(input.decisionId)) return bad("A decision is required.");
    return { ok: true, value: { decisionId: input.decisionId } };
  },
  // Always expects LOCKED: a decision that moved on answers 409 with where it stands.
  args: (input) => ({ p_decision_id: input.decisionId, p_expected_status: "LOCKED" }),
  rateLimit: { bucket: "cmd-release" },
});

export const decisionReleaseBatch = defineCommand<DecisionReleaseBatchInput>({
  name: "decision.release_batch",
  rpc: "cmd_decision_release_batch",
  // A reviewed cohort names every locked decision; keep it bounded.
  maxBytes: 1024 * 1024,
  input(input): Validation<DecisionReleaseBatchInput> {
    if (!isObject(input) || !onlyKeys(input, ["cycleId", "items"])) return bad("Invalid form.");
    if (!id(input.cycleId)) return bad("A cycle is required.");
    if (!Array.isArray(input.items) || input.items.length > MAX_ITEMS) return bad("Invalid release snapshot. Review the cohort again.");
    const items = parseReleaseSnapshot(input.items);
    if (!items) return bad("Invalid release snapshot. Review the cohort again.");
    return { ok: true, value: { cycleId: input.cycleId, items } };
  },
  args: (input) => ({ p_cycle_id: input.cycleId, p_items: input.items }),
  rateLimit: { bucket: "cmd-release" },
});

export const offerRespond = defineCommand<OfferRespondInput>({
  name: "offer.respond",
  rpc: "cmd_offer_respond",
  maxBytes: 2 * 1024,
  input(input): Validation<OfferRespondInput> {
    if (!isObject(input) || !onlyKeys(input, ["applicationId", "accept", "expectedResponse"])) return bad("Invalid form.");
    if (!id(input.applicationId)) return bad("An application is required.");
    if (typeof input.accept !== "boolean") return bad("Choose accept or decline.");
    if (input.expectedResponse !== null && input.expectedResponse !== "ACCEPTED" && input.expectedResponse !== "DECLINED") return bad("Invalid current response.");
    return { ok: true, value: { applicationId: input.applicationId, accept: input.accept, expectedResponse: input.expectedResponse } };
  },
  args: (input) => ({ p_application_id: input.applicationId, p_accept: input.accept, p_expected_response: input.expectedResponse }),
  rateLimit: { bucket: "cmd-offer" },
});

export const decisionCommands = [decisionRecord, decisionApprove, decisionRelease, decisionReleaseBatch, offerRespond];

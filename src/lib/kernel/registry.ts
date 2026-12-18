import { budgetCommands } from "@/lib/budget/commands";
import { decisionCommands } from "@/lib/decision-commands/commands";
import { routerCommands } from "@/lib/kernel/router-commands";
import { createCommandRegistry, defineCommand, type Validation, type Validator } from "@/lib/kernel/command";
import { CYCLE_STATUSES, ROUND_STATUSES } from "@/lib/transitions";

// Every command reachable through POST /api/cmd/[name]. Add
// `defineCommand({ name, input, rpc })` entries here.

type TransitionInput = { id: string; to: string; expectedStatus: string; overrideReason: string | null };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function jobRetryInput(input: unknown): Validation<{ jobId: string }> {
  const jobId = input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>).jobId : undefined;
  return typeof jobId === "string" && UUID.test(jobId) ? { ok: true, value: { jobId: jobId.toLowerCase() } } : { ok: false, error: "A job id is required." };
}

// Put a DEAD job back in the queue. Authority is decided in SQL (cmd_job_retry):
// MANAGE_CYCLE in the job's cycle, or Owner for jobs that belong to no cycle.
export const jobRetry = defineCommand({
  name: "job.retry",
  input: jobRetryInput,
  rpc: "cmd_job_retry",
  args: (input) => ({ p_job_id: input.jobId }),
  rateLimit: { bucket: "cmd-job-retry" },
});

const MAX_ID = 200;
const REASON_MIN = 10;
const REASON_MAX = 500;

// The cycle is never taken from the request: the id names the resource and the
// database derives (and authorizes) the cycle from the row. `idField` is the body
// key for that resource, `statuses` the machine's states.
function transitionInput(idField: "cycleId" | "roundId", statuses: readonly string[]): Validator<TransitionInput> {
  return (input): Validation<TransitionInput> => {
    if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, error: "Invalid input." };
    const body = input as Record<string, unknown>;
    const id = body[idField];
    if (typeof id !== "string" || !id || id.length > MAX_ID || id.trim() !== id) return { ok: false, error: "A record is required." };
    if (typeof body.to !== "string" || !statuses.includes(body.to)) return { ok: false, error: "Choose a valid status." };
    if (typeof body.expectedStatus !== "string" || !statuses.includes(body.expectedStatus)) return { ok: false, error: "The current status is required." };
    let overrideReason: string | null = null;
    if (body.overrideReason !== undefined && body.overrideReason !== null) {
      if (typeof body.overrideReason !== "string") return { ok: false, error: "The reason must be text." };
      const reason = body.overrideReason.trim();
      if (reason && (reason.length < REASON_MIN || reason.length > REASON_MAX)) {
        return { ok: false, error: `Give a reason of ${REASON_MIN} to ${REASON_MAX} characters.` };
      }
      overrideReason = reason || null;
    }
    return { ok: true, value: { id, to: body.to, expectedStatus: body.expectedStatus, overrideReason } };
  };
}

export const cycleTransition = defineCommand<TransitionInput>({
  name: "cycle.transition",
  input: transitionInput("cycleId", CYCLE_STATUSES),
  rpc: "transition_cycle",
  args: (input) => ({ p_cycle_id: input.id, p_to: input.to, p_expected_status: input.expectedStatus, p_override_reason: input.overrideReason }),
  rateLimit: { bucket: "cmd-transition" },
});

export const roundTransition = defineCommand<TransitionInput>({
  name: "round.transition",
  input: transitionInput("roundId", ROUND_STATUSES),
  rpc: "transition_round",
  args: (input) => ({ p_round_id: input.id, p_to: input.to, p_expected_status: input.expectedStatus, p_override_reason: input.overrideReason }),
  rateLimit: { bucket: "cmd-transition" },
});

export const commands = createCommandRegistry([...budgetCommands, ...decisionCommands, ...routerCommands, cycleTransition, roundTransition, jobRetry]);

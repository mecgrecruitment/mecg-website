import { defineCommand, type Validation } from "@/lib/kernel/command";
import { actions, parseActionPayload, parseBudgetRequestInput, type ActionPayload, type BudgetAction, type BudgetRequestInput } from "./model";

// The two budget write commands behind POST /api/cmd/budget.submit and
// /api/cmd/budget.act. Validation reuses model.ts so a bad form is refused
// before a round trip; Postgres (rush.cmd_budget_submit / cmd_budget_act) is the
// only authority on who may do what. There is deliberately no role check here.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const bad = (error: string) => ({ ok: false as const, error });
const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
const onlyKeys = (value: Record<string, unknown>, keys: readonly string[]) => Object.keys(value).length === keys.length && keys.every((key) => key in value);

export type BudgetSubmitInput = { id: string | null; revision: number; request: BudgetRequestInput };
export type BudgetActInput = { id: string; revision: number; action: BudgetAction; payload: ActionPayload };

export const budgetSubmit = defineCommand({
  name: "budget.submit",
  rpc: "cmd_budget_submit",
  maxBytes: 16 * 1024,
  input(input): Validation<BudgetSubmitInput> {
    if (!isObject(input) || !onlyKeys(input, ["id", "revision", "request"])) return bad("Invalid form.");
    const { id, revision } = input;
    if (id !== null && (typeof id !== "string" || !UUID.test(id))) return bad("Invalid request.");
    // A new request starts from revision 0; an edit names the revision it was opened at.
    if (typeof revision !== "number" || !Number.isSafeInteger(revision) || (id === null ? revision !== 0 : revision < 1)) return bad("Invalid record revision.");
    const parsed = parseBudgetRequestInput(input.request);
    if (!parsed.ok) return bad(parsed.error);
    return { ok: true, value: { id, revision, request: parsed.value } };
  },
  args: (input) => ({ p_expected_revision: input.revision, p_request_id: input.id, p_payload: input.request }),
});

export const budgetAct = defineCommand({
  name: "budget.act",
  rpc: "cmd_budget_act",
  maxBytes: 8 * 1024,
  input(input): Validation<BudgetActInput> {
    if (!isObject(input) || !onlyKeys(input, ["id", "revision", "action", "payload"])) return bad("Invalid form.");
    const { id, revision, action } = input;
    if (!(actions as readonly unknown[]).includes(action)) return bad("Unknown action.");
    if (typeof id !== "string" || !UUID.test(id)) return bad("Invalid request.");
    if (typeof revision !== "number" || !Number.isSafeInteger(revision) || revision < 1) return bad("Invalid record revision.");
    const payload = parseActionPayload(action as BudgetAction, input.payload);
    if (!payload.ok) return bad(payload.error);
    return { ok: true, value: { id, revision, action: action as BudgetAction, payload: payload.value } };
  },
  args: (input) => ({ p_expected_revision: input.revision, p_request_id: input.id, p_action: input.action, p_payload: input.payload }),
});

export const budgetCommands = [budgetSubmit, budgetAct];

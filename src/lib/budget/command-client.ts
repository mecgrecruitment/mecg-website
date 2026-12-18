import { parseBudgetRequestSnapshot, statusLabels, type BudgetRequest } from "./model";

// Browser side of a budget command: one stable Idempotency-Key per user action,
// and an outcome the form can act on. The server stores the first result under
// the key, so resending after a lost response returns that result instead of
// doing the work twice.

export type CommandOutcome =
  | { kind: "ok" }
  // The request moved on since the form was opened. `current` is the state it is in now.
  | { kind: "conflict"; current: BudgetRequest | null }
  // The server refused it and saved nothing. The message is safe to show.
  | { kind: "rejected"; message: string }
  // No answer, or a server fault. It may or may not have been saved; sending the same key again is safe.
  | { kind: "unconfirmed" };

export const UNCONFIRMED_MESSAGE = "We couldn’t confirm that it went through. Press the button again; the same step is never done twice. Your entry is still here.";
export const CONFLICT_MESSAGE = "This request changed since you opened it.";

// Sends one request and reads its JSON body; rejects on a network fault or timeout.
export type Sender = (url: string, init: RequestInit) => Promise<{ response: Pick<Response, "ok" | "status">; body: unknown }>;

// What to tell someone whose write lost a race: where the request stands now.
export function conflictMessage(current: BudgetRequest | null): string {
  if (!current) return `${CONFLICT_MESSAGE} Show the current version to see where it stands.`;
  const by = current.decidedByName && current.decidedAt && current.status !== "SUBMITTED" ? ` by ${current.decidedByName}` : "";
  return `${CONFLICT_MESSAGE} It is now “${statusLabels[current.status]}”${by}.`;
}

// Hands out the key for a user action. The key stays the same while the user
// retries the same content, and changes when they change what they are sending,
// so a lost-but-saved first try can never swallow an edited second try.
export function createAttempt(newKey: () => string = () => crypto.randomUUID()) {
  let last: { fingerprint: string; key: string } | null = null;
  return {
    keyFor(name: string, payload: unknown): string {
      const fingerprint = JSON.stringify([name, payload]);
      if (!last || last.fingerprint !== fingerprint) last = { fingerprint, key: newKey() };
      return last.key;
    },
  };
}

export async function postBudgetCommand(
  name: "budget.submit" | "budget.act",
  payload: unknown,
  key: string,
  send: Sender,
): Promise<CommandOutcome> {
  let response: Pick<Response, "ok" | "status">;
  let body: unknown;
  try {
    ({ response, body } = await send(`/api/cmd/${name}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": key },
      body: JSON.stringify(payload),
    }));
  } catch {
    return { kind: "unconfirmed" };
  }
  const record = body && typeof body === "object" ? (body as Record<string, unknown>) : null;
  if (response.ok && record?.ok === true) return { kind: "ok" };
  if (response.status === 409 && record && "snapshot" in record) {
    return { kind: "conflict", current: parseBudgetRequestSnapshot(record.snapshot) };
  }
  if (response.status >= 500) return { kind: "unconfirmed" };
  const message = typeof record?.error === "string" && record.error ? record.error : "Could not save. Reload to check before retrying.";
  return { kind: "rejected", message };
}

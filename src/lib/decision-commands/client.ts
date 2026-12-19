import { authorizedFetch, fetchJsonWithTimeout } from "@/lib/client-fetch";
import { RELEASE_REASONS } from "@/lib/decision-release";
import { decisionOutcomeLabel, decisionStatusLabel } from "@/lib/labels";

// Browser side of the decision, release and offer commands: one stable
// Idempotency-Key per user action, and one outcome the UI can act on. The server
// stores the first result under the key, so pressing the button again after a
// lost answer returns that result instead of doing the work twice.

export type Blocker = { code: string; message: string };

export type CommandOutcome =
  | { kind: "ok"; result: Record<string, unknown> }
  // It moved on since the screen was loaded (HTTP 409). `snapshot` is where it stands now.
  | { kind: "conflict"; message: string; snapshot: Record<string, unknown> | null }
  // A rule stopped it (HTTP 422). Nothing was saved, and the key can be used again after the fix.
  | { kind: "blocked"; message: string; blockers: Blocker[] }
  // Not allowed or invalid (other 4xx). The message is safe to show.
  | { kind: "rejected"; message: string }
  // No answer or a server fault: it may or may not have been saved. Send the same key again.
  | { kind: "unconfirmed" };

export const UNCONFIRMED_MESSAGE = "We couldn’t confirm that it went through. Press the button again; the same step is never done twice.";

const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);

function parseBlockers(detail: unknown): Blocker[] {
  if (!isObject(detail) || !Array.isArray(detail.blockers)) return [];
  const blockers: Blocker[] = [];
  for (const entry of detail.blockers) {
    if (!isObject(entry) || typeof entry.code !== "string" || typeof entry.message !== "string") continue;
    // The client knows the fuller wording for release codes; anything else uses the server's line.
    blockers.push({ code: entry.code, message: Object.hasOwn(RELEASE_REASONS, entry.code) ? RELEASE_REASONS[entry.code as keyof typeof RELEASE_REASONS] : entry.message });
  }
  return blockers;
}

export function interpretCommandResponse(status: number, body: unknown): CommandOutcome {
  const record = isObject(body) ? body : null;
  if (status >= 200 && status < 300) {
    if (record?.ok === true) return { kind: "ok", result: isObject(record.result) ? record.result : {} };
    return { kind: "unconfirmed" };
  }
  const message = typeof record?.error === "string" && record.error ? record.error : "That was not allowed.";
  if (status === 409) return { kind: "conflict", message, snapshot: isObject(record?.snapshot) ? record.snapshot : null };
  if (status === 422) return { kind: "blocked", message, blockers: parseBlockers(record?.detail) };
  if (status >= 400 && status < 500 && status !== 408) return { kind: "rejected", message };
  // A timeout or server error can follow a committed transaction.
  return { kind: "unconfirmed" };
}

export async function sendCommand(
  name: string,
  payload: unknown,
  key: string,
  timeoutMs = 15_000,
  fetcher: typeof fetch = authorizedFetch,
): Promise<CommandOutcome> {
  try {
    const { response, body } = await fetchJsonWithTimeout(`/api/cmd/${name}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": key },
      body: JSON.stringify(payload),
    }, timeoutMs, fetcher);
    return interpretCommandResponse(response.status, body);
  } catch {
    return { kind: "unconfirmed" };
  }
}

// One key per user action. The key stays the same while the same content is
// sent again (a retry after a lost answer) and changes when the content does, or
// when the action ended with a definite answer, so a new attempt is a new action.
export function createActionKey(newKey: () => string = () => crypto.randomUUID()) {
  let last: { fingerprint: string; key: string } | null = null;
  return {
    keyFor(name: string, payload: unknown): string {
      const fingerprint = JSON.stringify([name, payload]);
      if (!last || last.fingerprint !== fingerprint) last = { fingerprint, key: newKey() };
      return last.key;
    },
    settled() {
      last = null;
    },
  };
}

function count(value: unknown): string {
  return typeof value === "number" && Number.isFinite(value) ? String(value) : "?";
}

// Where a recommendation stands, for someone whose screen was out of date.
export function decisionConflictMessage(snapshot: Record<string, unknown> | null): string {
  const status = typeof snapshot?.status === "string" ? decisionStatusLabel(snapshot.status) : null;
  if (!status) return "This recommendation changed since you opened it. Reload to see where it stands.";
  const outcome = typeof snapshot?.outcome === "string" ? ` (${decisionOutcomeLabel(snapshot.outcome)})` : "";
  return `This recommendation changed since you opened it. It is now ${status.toLowerCase()}${outcome}, with ${count(snapshot?.approvals)} of 2 approvals. Reload to continue.`;
}

export function offerConflictMessage(snapshot: Record<string, unknown> | null): string {
  if (snapshot?.response === "ACCEPTED") return "You already accepted this offer.";
  if (snapshot?.response === "DECLINED") return "You already declined this offer.";
  if (snapshot?.expired === true) return "This offer has expired.";
  return "This offer changed since you opened it. Reload to continue.";
}

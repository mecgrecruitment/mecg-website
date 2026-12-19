import { authorizedFetch, RequestTimeoutError } from "@/lib/client-fetch";
import { requestTransition } from "@/lib/transition-client";
import type { TransitionBlocker } from "@/lib/transitions";

export type RoundCloseOutcome =
  | { kind: "acknowledged" }
  | { kind: "rejected"; message: string; blockers?: TransitionBlocker[]; canOverride?: boolean }
  | { kind: "unknown" };

// One deadline covers authorization, response headers, and the complete body.
// Racing also bounds non-cooperating transports; abort alone may never settle.
export async function roundCloseJsonRequest(input: string, init: RequestInit, timeoutMs = 10_000, fetcher: typeof fetch = authorizedFetch) {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      (async () => {
        const response = await fetcher(input, { ...init, signal: controller.signal });
        const body: unknown = await response.json();
        return { response, body };
      })(),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          controller.abort();
          reject(new RequestTimeoutError());
        }, timeoutMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

// Closing grading is the round.transition command. The cycle is derived from the round
// in the database, so only the round, the status the user saw and a per-action key go
// over the wire. A reason is sent only for an explicit "close anyway".
export async function requestRoundClose(roundId: string, expectedStatus: string, key: string, overrideReason?: string): Promise<RoundCloseOutcome> {
  const outcome = await requestTransition({ machine: "round", id: roundId, to: "FROZEN", expectedStatus, key, overrideReason });
  // A timeout or server/proxy error can follow a committed transaction.
  // Only an explicit client rejection can later permit a fresh confirmation.
  if (outcome.kind === "done") return { kind: "acknowledged" };
  if (outcome.kind === "rejected") return { kind: "rejected", message: outcome.message, blockers: outcome.blockers, canOverride: outcome.canOverride };
  if (outcome.kind === "conflict") return { kind: "rejected", message: outcome.message };
  return { kind: "unknown" };
}

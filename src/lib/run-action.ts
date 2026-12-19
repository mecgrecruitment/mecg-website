// Pure fetch/parse logic shared by the `useAction` hook (see use-action.ts). Kept dependency-free
// (no React/Next imports) so it can run under plain `node --test` without a DOM.
import { authorizedFetch } from "./client-fetch";
import { postCommand } from "./command-client";

export type ActionResult = { ok: true; body: unknown } | { ok: false; body: unknown; error: string };

// Pass `timeoutMs` to give up on a request that never answers; it then fails like a network error.
export async function runAction(url: string, payload: unknown, fallbackError: string, { timeoutMs }: { timeoutMs?: number } = {}): Promise<ActionResult> {
  try {
    // A kernel command carries an Idempotency-Key and answers `{ ok, result }`; callers read the result.
    if (url.startsWith("/api/cmd/")) {
      const { response, body } = await postCommand(url.slice("/api/cmd/".length), payload, { timeoutMs });
      if (!response.ok) return { ok: false, body, error: (body as { error?: string } | null)?.error ?? fallbackError };
      return { ok: true, body };
    }
    const response = await authorizedFetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: timeoutMs === undefined ? undefined : AbortSignal.timeout(timeoutMs),
    });
    const body = await response.json().catch(() => null);
    if (!response.ok) return { ok: false, body, error: (body as { error?: string } | null)?.error ?? fallbackError };
    return { ok: true, body };
  } catch {
    return { ok: false, body: null, error: fallbackError };
  }
}

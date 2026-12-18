import { authorizedFetch, fetchJsonWithTimeout } from "./client-fetch";

// Browser side of `POST /api/cmd/<name>` for the operator controls that used to post to
// /api/admin/rush: one stable Idempotency-Key per user action, and the command's result
// handed back in the shape those controls already read (`{ id }`, `{ tally }`, `{}`).
//
// Key lifetime. A key is minted the first time an action (name + payload) is sent and
// reused while the outcome is unknown: a lost response, a timeout, a 5xx or a 408. The
// server stores the first result under the key, so the retry replays it instead of doing
// the work twice. Any definitive answer (success or a refusal) ends the action and drops
// the key, so doing the same thing again later is a new action.

const keys = new Map<string, string>();

export function newCommandKey(): string {
  return globalThis.crypto.randomUUID();
}

function fingerprint(name: string, payload: unknown): string {
  return JSON.stringify([name, payload]);
}

export function commandKeyFor(name: string, payload: unknown): string {
  const id = fingerprint(name, payload);
  let key = keys.get(id);
  if (!key) {
    key = newCommandKey();
    keys.set(id, key);
  }
  return key;
}

export function releaseCommandKey(name: string, payload: unknown): void {
  keys.delete(fingerprint(name, payload));
}

export function commandUrl(name: string): string {
  return `/api/cmd/${name}`;
}

/** True when the answer settles the action, so its key can be dropped. */
export function isDefinitive(status: number): boolean {
  return status < 500 && status !== 408;
}

/** The command's own result on success; the error body otherwise. */
export function unwrapCommandBody(status: number, body: unknown): unknown {
  const record = body && typeof body === "object" && !Array.isArray(body) ? (body as Record<string, unknown>) : null;
  if (status >= 200 && status < 300 && record?.ok === true) {
    const result = record.result;
    return result && typeof result === "object" && !Array.isArray(result) ? result : {};
  }
  return body;
}

/** What a control reads back: the command's result on success, the error body otherwise. */
export type CommandBody = { error?: string; id?: unknown; tally?: unknown; [field: string]: unknown } | null;

export type CommandOptions = {
  /** Gives up on a request that never answers; it then fails like a network error. */
  timeoutMs?: number;
  fetcher?: typeof fetch;
  /** Overrides the key, for a caller that holds its own per-action key. */
  key?: string;
};

export async function postCommand(
  name: string,
  payload: unknown,
  { timeoutMs, fetcher = authorizedFetch, key }: CommandOptions = {},
): Promise<{ response: Response; body: CommandBody }> {
  const init: RequestInit = {
    method: "POST",
    headers: { "Content-Type": "application/json", "Idempotency-Key": key ?? commandKeyFor(name, payload) },
    body: JSON.stringify(payload),
  };
  let response: Response;
  let body: unknown;
  if (timeoutMs === undefined) {
    response = await fetcher(commandUrl(name), init);
    body = await response.json().catch(() => null);
  } else {
    ({ response, body } = await fetchJsonWithTimeout(commandUrl(name), init, timeoutMs, fetcher));
  }
  if (key === undefined && isDefinitive(response.status)) releaseCommandKey(name, payload);
  const unwrapped = unwrapCommandBody(response.status, body);
  return { response, body: unwrapped && typeof unwrapped === "object" && !Array.isArray(unwrapped) ? (unwrapped as CommandBody) : null };
}

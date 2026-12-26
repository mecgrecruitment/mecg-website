import { randomUUID } from "node:crypto";
import { isRecord } from "@/lib/guards";
import { operationalLog } from "@/lib/operational-log";

export { isUuid } from "@/lib/officer-handoff/model";

export const badRequest = (error: string) => Response.json({ error }, { status: 400 });

type RpcError = { code?: string; message?: string };

export type JsonBodyResult =
  | { data: unknown; error?: never }
  | { data?: never; error: "invalid_json" | "too_large" };

export async function readJsonBody(
  request: Request,
  maxBytes: number,
): Promise<JsonBodyResult> {
  const declaredLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    return { error: "too_large" };
  }

  let reader: ReadableStreamDefaultReader<Uint8Array> | undefined;
  try {
    reader = request.body?.getReader();
  } catch {
    return { error: "invalid_json" };
  }
  if (!reader) return { error: "invalid_json" };

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return { error: "too_large" };
      }
      chunks.push(value);
    }
  } catch {
    // A disconnected or aborted upload is not a complete JSON document.
    return { error: "invalid_json" };
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    return { data: JSON.parse(new TextDecoder().decode(bytes)) };
  } catch {
    return { error: "invalid_json" };
  }
}

/**
 * The request's JSON object, or the 413/400 reply to send instead.
 * `messages` replaces the default wording: `unreadable` covers a body that is
 * too large or not JSON, `notObject` JSON that is not an object.
 */
export async function readJsonObject(
  request: Request,
  maxBytes: number,
  messages?: { unreadable: string; notObject: string },
): Promise<{ body: Record<string, unknown>; response?: never } | { body?: never; response: Response }> {
  const { data, error } = await readJsonBody(request, maxBytes);
  if (error === "too_large") {
    return { response: Response.json({ error: messages?.unreadable ?? "Payload is too large" }, { status: 413 }) };
  }
  if (error && messages) return { response: badRequest(messages.unreadable) };
  if (!isRecord(data)) return { response: badRequest(messages?.notObject ?? "Invalid payload") };
  return { body: data };
}

const RPC_ERROR_STATUSES: Record<string, number> = {
  "22023": 400,
  "22P02": 400,
  "42501": 403,
  P0002: 404,
  "55000": 409,
  "23505": 409,
  "23514": 400,
  // Raised by RPCs that enforce their own throttle because they are reachable
  // directly through PostgREST, bypassing the route handler's rate limit.
  "53400": 429,
};

export function mapRpcError(
  error: RpcError,
  fallback = "Request could not be completed",
): { body: { error: string }; status: number } {
  const status = error.code ? RPC_ERROR_STATUSES[error.code] : undefined;
  if (status) return { body: { error: fallback }, status };
  return { body: { error: "An unexpected error occurred" }, status: 500 };
}

// Codes whose message is written for the person acting (RAISE ... USING ERRCODE
// in a rush RPC), so a route may surface it instead of the generic fallback.
const VERBOSE_RPC_CODES = new Set(["22023", "55000", "42501"]);

export function mapRpcErrorVerbose(
  error: RpcError,
  fallback?: string,
): { body: { error: string }; status: number } {
  const mapped = mapRpcError(error, fallback);
  const message = error.message?.trim();
  if (error.code && VERBOSE_RPC_CODES.has(error.code) && message) return { ...mapped, body: { error: message } };
  return mapped;
}

export function rpcErrorResponse(error: RpcError, fallback?: string, { verbose = false } = {}): Response {
  const { body, status } = (verbose ? mapRpcErrorVerbose : mapRpcError)(error, fallback);
  return Response.json(body, { status });
}

export function requestReference(request: { headers: Headers }): string {
  const supplied = request.headers.get("x-request-id")?.trim();
  return supplied && /^[A-Za-z0-9._:-]{1,100}$/.test(supplied) ? supplied : randomUUID();
}

type RouteResponseOptions = {
  code?: string;
  retryAfterSeconds?: number;
  detail?: Record<string, string | number | boolean | null>;
};

export function routeJsonResponse(
  event: string,
  requestId: string,
  startedAt: number,
  body: Record<string, unknown>,
  status: number,
  options: RouteResponseOptions = {},
): Response {
  const durationMs = performance.now() - startedAt;
  const level = status >= 500 ? "error" : status >= 400 ? "warn" : "info";
  operationalLog(level, {
    event,
    requestId,
    code: options.code,
    durationMs,
    detail: { status, ...options.detail },
  });
  const headers = new Headers({ "x-request-id": requestId });
  if (options.retryAfterSeconds) headers.set("retry-after", String(options.retryAfterSeconds));
  return Response.json(
    options.code ? { ...body, code: options.code, reference: requestId } : body,
    { status, headers },
  );
}

export function rateLimitRouteResponse(
  event: string,
  requestId: string,
  startedAt: number,
  status: "limited" | "unavailable",
  limitedMessage?: string,
  retryAfterSeconds = 60,
) {
  const wait = retryAfterSeconds <= 60 ? "a minute" : retryAfterSeconds < 3600 ? "a few minutes" : "an hour";
  return status === "limited"
    ? routeJsonResponse(event, requestId, startedAt, { error: limitedMessage ?? `Too many requests. Wait ${wait} and try again.` }, 429, {
        code: "RATE_LIMITED",
        retryAfterSeconds,
      })
    : routeJsonResponse(event, requestId, startedAt, { error: "This service is temporarily unavailable. Try again shortly." }, 503, {
        code: "SERVICE_UNAVAILABLE",
        retryAfterSeconds: 30,
      });
}

export function authServiceUnavailableResponse() {
  return Response.json(
    {
      error: "Sign-in services are temporarily unavailable. Try again shortly.",
      code: "AUTH_SERVICE_UNAVAILABLE",
    },
    { status: 503, headers: { "retry-after": "30" } },
  );
}

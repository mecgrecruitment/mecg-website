import { timingSafeEqual } from "node:crypto";

export function hasValidCronAuthorization(headers: Headers, expected: string): boolean {
  const presented = headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
  if (!presented) return false;
  const presentedBuffer = Buffer.from(presented);
  const expectedBuffer = Buffer.from(expected);
  return presentedBuffer.length === expectedBuffer.length
    && timingSafeEqual(presentedBuffer, expectedBuffer);
}

/** The reply for a cron request that must not run, or null. Fails closed when the secret is unset. */
export function cronRejection(request: { headers: Headers }, job?: string): Response | null {
  const expected = process.env.CRON_SECRET?.trim();
  if (!expected) {
    if (job) console.error(`${job}: CRON_SECRET is unset, refusing to run`);
    return Response.json({ error: "Not configured" }, { status: 503 });
  }
  if (!hasValidCronAuthorization(request.headers, expected)) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }
  return null;
}

import { screeningRpc } from "@/lib/screening-rpc";

// `x-forwarded-for` is client-controlled at its leftmost entry, so keying a
// bucket on it hands an attacker a fresh bucket per request. Prefer the headers
// only the platform can set (`x-vercel-forwarded-for` is stripped from inbound
// requests and rewritten by Vercel's edge; `x-real-ip` is the single
// platform-observed peer), and fall back to the *rightmost* XFF entry, which is
// the hop appended by the nearest trusted proxy rather than whatever the client
// typed. Local dev sends none of these and collapses to "unknown", which is the
// safe direction: one shared bucket, not unlimited buckets.
export function clientIp(req: { headers: Headers }): string {
  const platform = req.headers.get("x-vercel-forwarded-for") ?? req.headers.get("x-real-ip");
  if (platform?.trim()) return platform.split(",")[0]!.trim();
  const forwarded = req.headers.get("x-forwarded-for")?.split(",") ?? [];
  return forwarded[forwarded.length - 1]?.trim() || "unknown";
}

// Uses the service-role admin client, not the caller's session client:
// check_rate_limit's max/window policy is enforced server-side inside the
// function and EXECUTE is restricted to service_role, so this helper is the
// only caller allowed to invoke it (see supabase/migrations/20260825000000_rate_limits.sql).
//
// The admin client import is dynamic (not a top-level static import) so
// merely importing this module never loads src/lib/supabase/admin.ts's
// `import "server-only"` — that package throws unconditionally outside a
// bundler, and Node's module-mock loader evaluates a mocked CJS-interop
// module's real body regardless of the mock, which would otherwise crash
// any plain-Node test (e.g. route.test.ts) that merely imports a route
// using checkRateLimit.
export type RateLimitStatus = "allowed" | "limited" | "unavailable";

export async function checkRateLimitStatus(bucket: string): Promise<RateLimitStatus> {
  try {
    const { createAdminClient } = await import("@/lib/supabase/admin");
    const { data, error } = await screeningRpc<boolean>(createAdminClient(), "check_rate_limit", {
      p_bucket: bucket,
    });
    if (!error && typeof data === "boolean") return data ? "allowed" : "limited";
  } catch {
    // Client setup, session transport, and RPC execution can reject instead
    // of returning an RPC error. Preserve the caller's outage policy for both.
  }
  console.error("check_rate_limit unavailable");
  return "unavailable";
}

// Fails closed: a limiter outage denies rather than silently disabling abuse
// protection. Applicant submission routes use checkRateLimitStatus so an outage
// is reported as a retryable 503 instead of a 429.
export async function checkRateLimit(bucket: string): Promise<boolean> {
  return (await checkRateLimitStatus(bucket)) === "allowed";
}

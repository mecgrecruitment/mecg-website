import test from "node:test";
import assert from "node:assert/strict";
import { NextRequest } from "next/server";

// The votes, ratings, autosave, final submission and resume routes check the
// signed session and leave the actor, active profile and role to the database
// function they call. Only the session and the database client are stubbed here,
// so if a route loads the user again, the lookup appears in `calls` as an extra
// database request.

type Handler = (req: NextRequest, ctx: { params: Promise<{ assignmentId: string; id: string }> }) => Promise<Response>;

const mutationId = "20000000-0000-4000-8000-000000000002";
const draft = { ratings: [{ criterionId: "analysis", score: "3", note: "Observed" }], evidence: "Synthetic evidence" };
const finalRatings = [{ criterionId: "analysis", score: 3, note: "Observed" }];

const ROUTES = [
  { path: "./hash-votes/route.ts", method: "POST", rpc: "cast_hash_vote", body: { applicationId: "app-1", cycleId: "cycle-1", stage: "FINAL", vote: "YES", note: "" } },
  { path: "./speed-dating/ratings/route.ts", method: "POST", rpc: "rate_speed_dating_applicant", body: { roundId: "round-1", applicationId: "app-1", score: 4 } },
  { path: "./group-case/ratings/route.ts", method: "POST", rpc: "rate_group_case_applicant_v2", body: { roundId: "round-1", applicationId: "app-1", scores: { "crit-1": 4 }, note: "", expectedRevision: null, mutationId } },
  { path: "./evaluations/[assignmentId]/draft/route.ts", method: "GET", rpc: "get_evaluation_draft_v2" },
  { path: "./evaluations/[assignmentId]/draft/route.ts", method: "PUT", rpc: "save_evaluation_draft_v2", body: { ...draft, expectedRevision: null, mutationId } },
  { path: "./screening/draft/route.ts", method: "GET", rpc: "get_screening_review_draft_v2" },
  { path: "./screening/draft/route.ts", method: "PUT", rpc: "save_screening_review_draft_v2", body: { ...draft, recommendation: "HOLD", expectedRevision: null, mutationId } },
  { path: "./evaluations/[assignmentId]/route.ts", method: "POST", rpc: "submit_evaluation_v2", body: { ratings: finalRatings, evidence: "Synthetic evidence", expectedDraftRevision: null } },
  { path: "./screening/route.ts", method: "POST", rpc: "submit_screening_review_v2", body: { assignmentId: "assignment-1", action: "SUBMIT", ratings: finalRatings, evidence: "Synthetic evidence for the final review.", recommendation: "HOLD", expectedDraftRevision: null } },
  { path: "./screening/route.ts", method: "POST", rpc: "recuse_screening_assignment_v2", body: { assignmentId: "assignment-1", action: "RECUSE", reason: "Synthetic recusal reason" } },
  { path: "./screening/[assignmentId]/resume/route.ts", method: "GET", rpc: "authorize_screening_resume" },
  { path: "../admin/applications/[id]/resume/route.ts", method: "GET", rpc: "authorize_resume_access" },
] as const;

// Shared, because the real auth module is loaded once and keeps the first stubs.
const calls: string[] = [];

for (const row of ROUTES) {
  test(`${row.path} ${row.method} ${row.rpc} makes one database call and returns 403 when it refuses the actor`, async (t) => {
    calls.length = 0;
    t.mock.module("server-only", { namedExports: {} });
    t.mock.module("next/navigation", { namedExports: { redirect: () => { throw new Error("REDIRECT"); } } });
    t.mock.module("@/lib/identity/clerk-server", { namedExports: {
      verifiedSession: async () => ({ issuer: "https://clerk.mecg.test", subject: "user_1" }),
      resolveCurrentIdentity: async () => { calls.push("resolveCurrentIdentity"); return null; },
    } });
    t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => ({
      from: (table: string) => { throw new Error(`unexpected read of ${table}`); },
      rpc: async (name: string) => {
        calls.push(name);
        return name === "current_user_context"
          ? { data: { id: "member-1", profile: { name: "Member", email: null, active: true }, memberships: [] }, error: null }
          : { data: null, error: { code: "42501", message: "forbidden" } };
      },
    }) } });
    t.mock.method(console, "error", () => undefined);
    const handler = (await import(`${row.path}?case=session-${row.rpc}`) as Record<string, Handler>)[row.method]!;
    const request = new NextRequest("http://localhost/api/member?assignmentId=assignment-1", {
      method: row.method,
      ...("body" in row ? { body: JSON.stringify(row.body), headers: { "content-type": "application/json" } } : {}),
    });
    const response = await handler(request, { params: Promise.resolve({ assignmentId: "assignment-1", id: "app-1" }) });
    assert.deepEqual(calls, [row.rpc]);
    assert.equal(response.status, 403);
  });
}

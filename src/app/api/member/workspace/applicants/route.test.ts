import assert from "node:assert/strict";
import test from "node:test";

type Role = "MEMBER" | "BOARD" | "PANEL" | "OWNER" | "RECRUITMENT_COMMITTEE";
const user = (role: Role) => ({
  id: "u", email: "u@umich.edu", name: "U", active: true,
  memberships: [{ id: "m", cycleId: "c1", role, active: true, cycle: { id: "c1", name: "Fall", status: "IN_PROCESS", hash_stage: null, createdAt: new Date() } }],
});
const ROWS = [{ id: "a1", status: "SUBMITTED", name: "Priya Raman", contact: "praman@umich.edu", major: "", submittedAt: "", hasResume: true, hasHeadshot: false, hasAccessibilityRequest: false }];

async function call(t: test.TestContext, role: Role | null, url = "http://localhost/api/member/workspace/applicants?cycleId=c1") {
  let rosterReads = 0;
  t.mock.module("server-only", { namedExports: {} });
  t.mock.module("@/lib/auth", { namedExports: { currentUser: async () => (role ? user(role) : null) } });
  t.mock.module("@/lib/supabase/server", { namedExports: { createClient: async () => ({}) } });
  t.mock.module("@/app/admin/recruitment-dashboard-data", { namedExports: { loadRecruitmentRoster: async () => { rosterReads += 1; return ROWS; } } });
  const { GET } = await import(`./route.ts?case=${Math.random()}`) as typeof import("./route.ts");
  const response = await GET(new Request(url));
  return { response, rosterReads };
}

test("an operator receives names and contact for the cohort", async (t) => {
  const { response } = await call(t, "BOARD");
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.blind, false);
  assert.equal(body.applicants[0].label, "Priya Raman");
  assert.equal(body.applicants[0].contact, "praman@umich.edu");
  assert.equal(response.headers.get("cache-control"), "private, no-store");
});

test("a Hash-panel-only viewer receives codes only, never a name or contact", async (t) => {
  const { response } = await call(t, "PANEL");
  const text = await response.text();
  assert.equal(JSON.parse(text).blind, true);
  for (const secret of ["Priya", "Raman", "praman", "umich"]) assert.ok(!text.includes(secret), secret);
});

test("a member without recruitment access gets no applicants and the roster is never read", async (t) => {
  const { response, rosterReads } = await call(t, "MEMBER");
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).applicants, []);
  assert.equal(rosterReads, 0);
});

test("an unknown cohort is not found", async (t) => {
  assert.equal((await call(t, "OWNER", "http://localhost/api/member/workspace/applicants?cycleId=other")).response.status, 404);
});

test("a missing cohort is a bad request", async (t) => {
  assert.equal((await call(t, "OWNER", "http://localhost/api/member/workspace/applicants")).response.status, 400);
});

test("no session is rejected before anything is read", async (t) => {
  const { response, rosterReads } = await call(t, null);
  assert.equal(response.status, 401);
  assert.equal(rosterReads, 0);
});
